import { unzipSync } from "fflate";
import { Decompress as ZstdDecompress } from "fzstd";
import initSqlJs from "sql.js";

const ZIP_LIMITS = Object.freeze({ maxArchiveBytes: 250 * 1024 * 1024, maxEntries: 10_000, maxEntryBytes: 100 * 1024 * 1024, maxTotalBytes: 300 * 1024 * 1024 });
const SQLITE_MAGIC = "SQLite format 3\0";
const ZSTD_MAGIC = [0x28, 0xb5, 0x2f, 0xfd];
const UTF8 = new TextDecoder("utf-8", { fatal: false });
let sqlPromise;
let sqlJsConfig = null;

export function configureAnkiSqlJs(config) {
  sqlJsConfig = config && typeof config === "object" ? config : null;
  sqlPromise = null;
}

function isZstd(bytes) {
  return bytes?.length >= 4 && ZSTD_MAGIC.every((value, index) => bytes[index] === value);
}

function decodeZstd(bytes, label, maxOutputBytes = 128 * 1024 * 1024) {
  const chunks = [];
  let total = 0;
  try {
    const stream = new ZstdDecompress((chunk) => {
      total += chunk.length;
      if (total > maxOutputBytes) throw new Error(`The decompressed ${label} exceeds the supported size limit.`);
      chunks.push(chunk);
    });
    const chunkSize = 32 * 1024;
    if (!bytes.length) stream.push(new Uint8Array(0), true);
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const end = Math.min(bytes.length, offset + chunkSize);
      stream.push(bytes.subarray(offset, end), end === bytes.length);
    }
    const output = new Uint8Array(total);
    let position = 0;
    for (const chunk of chunks) { output.set(chunk, position); position += chunk.length; }
    return output;
  } catch (error) {
    throw new Error(`The ${label} is Zstandard-compressed but could not be safely decoded: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function inspectZipDirectory(bytes, limits = ZIP_LIMITS) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 22) throw new Error("The selected file is not a valid .apkg ZIP archive.");
  if (bytes.length > limits.maxArchiveBytes) throw new Error("This Anki package is larger than the supported 250 MB import limit.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const min = Math.max(0, bytes.length - 22 - 65_535);
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= min; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error("The .apkg archive is incomplete or has no ZIP directory.");
  const disk = view.getUint16(eocd + 4, true);
  const centralDisk = view.getUint16(eocd + 6, true);
  const diskEntries = view.getUint16(eocd + 8, true);
  const entryCount = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  if (disk !== 0 || centralDisk !== 0 || diskEntries !== entryCount) throw new Error("Multi-volume Anki packages are not supported.");
  if (entryCount === 0xffff || centralOffset === 0xffffffff || centralSize === 0xffffffff) throw new Error("ZIP64 Anki packages are not supported yet.");
  if (entryCount > limits.maxEntries) throw new Error("This Anki package contains too many files.");
  if (centralOffset + centralSize > eocd || centralOffset < 0) throw new Error("The .apkg ZIP directory is malformed.");

  const names = new Set();
  const entries = [];
  let offset = centralOffset;
  let totalSize = 0;
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) throw new Error("The .apkg ZIP directory contains an invalid entry.");
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const end = offset + 46 + nameLength + extraLength + commentLength;
    if (end > bytes.length) throw new Error("The .apkg ZIP directory is truncated.");
    const name = UTF8.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    offset = end;
    if (!name || name.endsWith("/")) continue;
    if (name.startsWith("/") || name.includes("\\") || name.split("/").some((part) => part === ".." || part === "." || part === "")) {
      throw new Error("The Anki package contains an unsafe file path.");
    }
    if (name.includes("/")) throw new Error("Anki media entries must be at the archive root.");
    if (names.has(name)) throw new Error("The Anki package contains duplicate archive entries.");
    names.add(name);
    if (flags & 1) throw new Error("Password-protected Anki packages are not supported.");
    if (method !== 0 && method !== 8) throw new Error("The Anki package uses an unsupported ZIP compression method.");
    if (uncompressedSize > limits.maxEntryBytes) throw new Error(`The archive entry "${name}" exceeds the 100 MB per-file limit.`);
    totalSize += uncompressedSize;
    if (totalSize > limits.maxTotalBytes) throw new Error("The expanded Anki package exceeds the 300 MB safety limit.");
    entries.push({ name, compressedSize, uncompressedSize, method });
  }
  return entries;
}

function parseProtoVarint(bytes, offset) {
  let value = 0n;
  let shift = 0n;
  let cursor = offset;
  while (cursor < bytes.length && shift < 70n) {
    const byte = bytes[cursor++];
    value |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value: Number(value), next: cursor };
    shift += 7n;
  }
  throw new Error("Malformed Protocol Buffers data in Anki package.");
}

function parseProtoFields(bytes) {
  const fields = [];
  let offset = 0;
  while (offset < bytes.length) {
    const tag = parseProtoVarint(bytes, offset);
    offset = tag.next;
    const fieldNumber = Math.floor(tag.value / 8);
    const wireType = tag.value & 7;
    if (!fieldNumber) throw new Error("Protocol Buffers field number 0 is invalid.");
    if (wireType === 0) {
      const decoded = parseProtoVarint(bytes, offset);
      fields.push({ fieldNumber, wireType, value: decoded.value });
      offset = decoded.next;
    } else if (wireType === 1) {
      if (offset + 8 > bytes.length) throw new Error("Truncated Protocol Buffers fixed64 field.");
      fields.push({ fieldNumber, wireType, value: bytes.slice(offset, offset + 8) });
      offset += 8;
    } else if (wireType === 2) {
      const length = parseProtoVarint(bytes, offset);
      offset = length.next;
      if (!Number.isSafeInteger(length.value) || length.value < 0 || offset + length.value > bytes.length) throw new Error("Truncated Protocol Buffers message.");
      fields.push({ fieldNumber, wireType, value: bytes.slice(offset, offset + length.value) });
      offset += length.value;
    } else if (wireType === 5) {
      if (offset + 4 > bytes.length) throw new Error("Truncated Protocol Buffers fixed32 field.");
      fields.push({ fieldNumber, wireType, value: bytes.slice(offset, offset + 4) });
      offset += 4;
    } else {
      throw new Error("Unsupported Protocol Buffers wire type in Anki package.");
    }
  }
  return fields;
}

function protoString(bytes, fieldNumber) {
  const value = parseProtoFields(bytes).find((field) => field.fieldNumber === fieldNumber && field.wireType === 2)?.value;
  return value ? UTF8.decode(value) : "";
}

function protoVarint(bytes, fieldNumber) {
  return parseProtoFields(bytes).find((field) => field.fieldNumber === fieldNumber && field.wireType === 0)?.value ?? 0;
}

function parseMediaIndex(bytes) {
  const mediaBytes = isZstd(bytes) ? decodeZstd(bytes, "media index", 10 * 1024 * 1024) : bytes;
  const first = UTF8.decode(mediaBytes.subarray(0, Math.min(mediaBytes.length, 128))).trimStart()[0];
  if (first === "{") {
    let parsed;
    try { parsed = JSON.parse(UTF8.decode(mediaBytes)); }
    catch { throw new Error("The Anki media index contains invalid JSON."); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("The Anki media index has an unexpected structure.");
    return Object.entries(parsed).map(([index, name]) => ({ index, name: String(name) }));
  }
  const results = [];
  for (const field of parseProtoFields(mediaBytes)) {
    if (field.fieldNumber !== 1 || field.wireType !== 2) continue;
    const name = protoString(field.value, 1);
    if (name) results.push({ index: String(results.length), name });
  }
  return results;
}

function safeMediaName(value) {
  const name = String(value ?? "").normalize("NFC");
  if (!name || name.length > 240 || name.includes("\\") || name.includes("/") || name.includes("\0") || name === "." || name === "..") return null;
  if (/^[a-zA-Z]:/.test(name)) return null;
  return name;
}

function mimeFromName(filename) {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const map = {
    mp3: "audio/mpeg", mp2: "audio/mpeg", mp4: "video/mp4", m4a: "audio/mp4",
    aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg",
    flac: "audio/flac", webm: "video/webm", mov: "video/quicktime", m4v: "video/mp4",
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
    webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp", avif: "image/avif",
    pdf: "application/pdf", txt: "text/plain", css: "text/css", woff: "font/woff",
    woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf"
  };
  return map[ext] ?? "application/octet-stream";
}

function parseLegacyModels(database) {
  const result = database.exec("SELECT models, decks FROM col LIMIT 1");
  if (!result.length || !result[0].values.length) throw new Error("The Anki collection is missing its legacy model/deck metadata.");
  const [modelsRaw, decksRaw] = result[0].values[0];
  let models, decks;
  try { models = JSON.parse(String(modelsRaw ?? "{}")); decks = JSON.parse(String(decksRaw ?? "{}")); }
  catch { throw new Error("The Anki collection has malformed model or deck JSON."); }
  const noteTypes = Object.values(models).map((model) => normalizeLegacyNoteType(model));
  const deckRows = Object.entries(decks).map(([id, deck]) => ({
    id: String(id), name: normalizeDeckName(deck?.name), description: String(deck?.desc ?? "")
  }));
  return { noteTypes, deckRows };
}

function normalizeDeckName(value) {
  return String(value ?? "Default").replace(/\u001f/g, "::").trim() || "Default";
}

function normalizeLegacyNoteType(model) {
  const fields = Array.isArray(model?.flds) ? [...model.flds] : [];
  fields.sort((a, b) => (Number(a?.ord) || 0) - (Number(b?.ord) || 0));
  const templates = Array.isArray(model?.tmpls) ? [...model.tmpls] : [];
  templates.sort((a, b) => (Number(a?.ord) || 0) - (Number(b?.ord) || 0));
  return {
    id: String(model?.id ?? ""),
    name: String(model?.name ?? "Unknown note type"),
    fields: fields.map((field) => String(field?.name ?? "")),
    css: String(model?.css ?? ""),
    templates: templates.map((template) => ({
      name: String(template?.name ?? "Card"),
      ord: Number(template?.ord) || 0,
      front: String(template?.qfmt ?? ""),
      back: String(template?.afmt ?? "")
    })),
    kind: Number(model?.type) === 1 ? "cloze" : "standard"
  };
}

function parseModernModels(database) {
  const noteTypeRows = readRows(database, "SELECT id, name, config FROM notetypes ORDER BY id");
  const fieldRows = readRows(database, "SELECT ntid, ord, name FROM fields ORDER BY ntid, ord");
  const templateRows = readRows(database, "SELECT ntid, ord, name, config FROM templates ORDER BY ntid, ord");
  const deckRows = readRows(database, "SELECT id, name FROM decks ORDER BY id").map((row) => ({
    id: String(row.id), name: normalizeDeckName(row.name), description: ""
  }));
  const noteTypes = noteTypeRows.map((row) => {
    const id = String(row.id);
    const config = row.config instanceof Uint8Array ? row.config : new Uint8Array(row.config ?? []);
    const fields = fieldRows.filter((field) => String(field.ntid) === id)
      .sort((a, b) => Number(a.ord) - Number(b.ord))
      .map((field) => String(field.name ?? ""));
    const templates = templateRows.filter((template) => String(template.ntid) === id)
      .sort((a, b) => Number(a.ord) - Number(b.ord))
      .map((template) => {
        const templateConfig = template.config instanceof Uint8Array ? template.config : new Uint8Array(template.config ?? []);
        return {
          name: String(template.name ?? "Card"),
          ord: Number(template.ord) || 0,
          front: protoString(templateConfig, 1),
          back: protoString(templateConfig, 2)
        };
      });
    return {
      id,
      name: String(row.name ?? "Unknown note type"),
      fields,
      css: protoString(config, 3),
      templates,
      kind: protoVarint(config, 1) === 1 ? "cloze" : protoVarint(config, 9) === 6 ? "image-occlusion" : "standard"
    };
  });
  return { noteTypes, deckRows };
}

function readRows(database, sql) {
  const result = database.exec(sql);
  if (!result.length) return [];
  const { columns, values } = result[0];
  return values.map((valuesRow) => Object.fromEntries(columns.map((column, index) => [column, valuesRow[index]])));
}

function tableNames(database) {
  const rows = readRows(database, "SELECT name FROM sqlite_master WHERE type='table'");
  return new Set(rows.map((row) => String(row.name)));
}

function patchUnknownCollations(database) {
  // Schema-18 exports declare Anki's custom UNICASE collation on metadata tables.
  // The importer reads by numeric ord/id and never relies on that collation's ordering.
  try {
    database.run("PRAGMA writable_schema=ON");
    database.run("UPDATE sqlite_master SET sql=replace(sql, 'unicase', 'nocase') WHERE sql LIKE '%unicase%'");
    database.run("PRAGMA writable_schema=OFF");
    database.run("PRAGMA schema_version=12345");
  } catch {
    try { database.run("PRAGMA writable_schema=OFF"); } catch {}
  }
}

function splitTags(value) {
  return String(value ?? "").trim().split(/\s+/).filter(Boolean);
}

function sourceTimestamp(value) {
  const numeric = Number(value) || 0;
  return numeric > 10_000_000_000 ? numeric : numeric * 1000;
}

function normalizeFields(fieldNames, fieldValues) {
  const values = String(fieldValues ?? "").split("\x1f");
  const fields = {};
  fieldNames.forEach((name, index) => { fields[name] = values[index] ?? ""; });
  return fields;
}

function isSqlite(bytes) {
  return bytes?.length >= SQLITE_MAGIC.length && UTF8.decode(bytes.subarray(0, SQLITE_MAGIC.length)) === SQLITE_MAGIC;
}

/**
 * Reads a legacy or modern Anki .apkg file into a renderer-independent model.
 * The parser does not execute deck HTML, scripts, CSS, or remote resources.
 */
export async function readAnkiApkgData(bytes, filename = "shared-deck.apkg") {
  const archiveEntries = inspectZipDirectory(bytes);
  let archive;
  try { archive = unzipSync(bytes); }
  catch (error) { throw new Error(`The Anki ZIP archive could not be extracted: ${error instanceof Error ? error.message : String(error)}`); }
  for (const entry of archiveEntries) {
    const actual = archive[entry.name];
    if (!actual || actual.length !== entry.uncompressedSize) throw new Error(`The Anki archive entry "${entry.name}" failed its size check.`);
  }

  const collectionName = ["collection.anki21b", "collection.anki21", "collection.anki2"].find((name) => archive[name]);
  if (!collectionName) throw new Error("This file does not contain an Anki collection database.");
  const metadataVersion = archive.meta ? protoVarint(archive.meta, 1) : 0;
  if (archive.meta && metadataVersion === 0) throw new Error("The Anki package contains an invalid or unknown format version.");
  if (metadataVersion > 3) throw new Error("This Anki package was created with a newer, unsupported package format.");
  const packageFormat = metadataVersion || (collectionName === "collection.anki2" ? 1 : collectionName === "collection.anki21" ? 2 : 3);
  if ((packageFormat === 1 && collectionName !== "collection.anki2")
    || (packageFormat === 2 && collectionName !== "collection.anki21")
    || (packageFormat === 3 && collectionName !== "collection.anki21b")) {
    throw new Error("The Anki package metadata does not match its collection database.");
  }
  let collectionBytes = archive[collectionName];
  if (isZstd(collectionBytes)) collectionBytes = decodeZstd(collectionBytes, "Anki collection database");
  if (!isSqlite(collectionBytes)) throw new Error("The Anki collection entry is not a valid SQLite database.");
  if (collectionBytes.length > 128 * 1024 * 1024) throw new Error("The Anki collection database exceeds the 128 MB safety limit.");

  const SQL = await (sqlPromise ??= initSqlJs(sqlJsConfig ?? undefined));
  let database;
  try {
    database = new SQL.Database(collectionBytes);
    const tables = tableNames(database);
    const modern = ["notetypes", "fields", "templates", "decks"].every((name) => tables.has(name));
    if (modern) patchUnknownCollations(database);
    const metadata = modern ? parseModernModels(database) : parseLegacyModels(database);
    const noteTypesById = new Map(metadata.noteTypes.map((type) => [String(type.id), type]));
    const decksById = new Map(metadata.deckRows.map((deck) => [String(deck.id), deck]));
    const notes = readRows(database, "SELECT id, guid, mid, mod, tags, flds FROM notes");
    const notesById = new Map(notes.map((note) => [String(note.id), note]));
    const cardRows = readRows(database, "SELECT id, nid, did, ord, flags FROM cards ORDER BY id");
    const cards = [];
    for (const row of cardRows) {
      const note = notesById.get(String(row.nid));
      if (!note) continue;
      const noteType = noteTypesById.get(String(note.mid));
      const template = noteType?.templates?.find((candidate) => candidate.ord === Number(row.ord))
        ?? noteType?.templates?.[0]
        ?? { name: "Card", ord: Number(row.ord) || 0, front: "{{Front}}", back: "{{Back}}" };
      const deck = decksById.get(String(row.did)) ?? { id: String(row.did), name: "Imported deck", description: "" };
      const fieldNames = noteType?.fields?.length ? noteType.fields : ["Front", "Back"];
      cards.push({
        sourceNoteId: Number(note.id),
        sourceCardId: Number(row.id),
        sourceNoteGuid: String(note.guid ?? note.id),
        sourceModifiedAt: sourceTimestamp(note.mod),
        noteTypeId: String(note.mid),
        noteTypeName: noteType?.name ?? "Unknown note type",
        noteTypeKind: noteType?.kind ?? "unknown",
        cardOrdinal: Number(row.ord) || 0,
        templateName: template.name,
        cardFlag: Number(row.flags) || 0,
        frontTemplate: template.front,
        backTemplate: template.back,
        css: noteType?.css ?? "",
        fields: normalizeFields(fieldNames, note.flds),
        tags: splitTags(note.tags),
        deckId: String(deck.id),
        deckName: deck.name
      });
    }
    if (!cards.length) throw new Error("The Anki package contains no importable cards.");
    const mediaIndex = archive.media ? parseMediaIndex(archive.media) : [];
    const media = [];
    for (const item of mediaIndex) {
      const originalName = safeMediaName(item.name);
      if (!originalName) continue;
      const raw = archive[item.index];
      if (!raw) continue;
      let data = raw;
      if (isZstd(raw)) data = decodeZstd(raw, `media file ${originalName}`, ZIP_LIMITS.maxEntryBytes);
      if (data.length > ZIP_LIMITS.maxEntryBytes) throw new Error(`The Anki media file "${originalName}" exceeds the per-file import limit.`);
      media.push({ originalName, mimeType: mimeFromName(originalName), data, sizeBytes: data.length });
    }
    const deckNames = [...new Set(cards.map((card) => card.deckName))].sort((a, b) => a.localeCompare(b));
    const noteCount = new Set(cards.map((card) => card.sourceNoteId)).size;
    const rootName = deckNames.slice().sort((a, b) => a.split("::").length - b.split("::").length || a.localeCompare(b))[0] ?? filename.replace(/\.apkg$/i, "");
    return {
      packageName: filename,
      packageFormat,
      rootDeckName: rootName,
      decks: metadata.deckRows,
      noteTypes: metadata.noteTypes,
      cards,
      media,
      noteCount
    };
  } catch (error) {
    if (error instanceof Error && /Anki|collection|package|media|Protocol Buffers|ZIP/i.test(error.message)) throw error;
    throw new Error(`The Anki collection could not be read: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    database?.close();
  }
}

export async function readAnkiApkgFile(file) {
  if (!file || typeof file.arrayBuffer !== "function") throw new TypeError("Choose an .apkg file to import.");
  const name = String(file.name ?? "shared-deck.apkg");
  if (Number.isFinite(file.size) && file.size > ZIP_LIMITS.maxArchiveBytes) {
    throw new Error("This Anki package is larger than the supported 250 MB import limit.");
  }
  if (!/\\.apkg$/i.test(name)) throw new Error("Only Anki .apkg deck packages are supported.");
  return readAnkiApkgData(new Uint8Array(await file.arrayBuffer()), name);
}
