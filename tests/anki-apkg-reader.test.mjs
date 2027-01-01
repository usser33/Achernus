import test from "node:test";
import assert from "node:assert/strict";
import initSqlJs from "sql.js/dist/sql-wasm-inline.js";
import { strToU8, zipSync } from "fflate";
import { readAnkiApkgData, readAnkiApkgFile } from "../src/domain/review/anki-apkg-reader.mjs";

const SQL = await initSqlJs();

function makeLegacyApkg({ media = true } = {}) {
  const db = new SQL.Database();
  db.run(`CREATE TABLE col (id INTEGER PRIMARY KEY, models TEXT NOT NULL, decks TEXT NOT NULL)`);
  db.run(`CREATE TABLE notes (
    id INTEGER PRIMARY KEY, guid TEXT NOT NULL, mid INTEGER NOT NULL, mod INTEGER NOT NULL,
    usn INTEGER NOT NULL, tags TEXT NOT NULL, flds TEXT NOT NULL, sfld INTEGER NOT NULL,
    csum INTEGER NOT NULL, flags INTEGER NOT NULL, data TEXT NOT NULL
  )`);
  db.run(`CREATE TABLE cards (
    id INTEGER PRIMARY KEY, nid INTEGER NOT NULL, did INTEGER NOT NULL, ord INTEGER NOT NULL,
    mod INTEGER NOT NULL, usn INTEGER NOT NULL, type INTEGER NOT NULL, queue INTEGER NOT NULL,
    due INTEGER NOT NULL, ivl INTEGER NOT NULL, factor INTEGER NOT NULL, reps INTEGER NOT NULL,
    lapses INTEGER NOT NULL, left INTEGER NOT NULL, odue INTEGER NOT NULL, odid INTEGER NOT NULL,
    flags INTEGER NOT NULL, data TEXT NOT NULL
  )`);
  const models = {
    "100": {
      id: 100, name: "Basic", type: 0, css: ".card { color: white; }",
      flds: [{ name: "Front", ord: 0 }, { name: "Back", ord: 1 }],
      tmpls: [{ name: "Forward", ord: 0, qfmt: "{{Front}} [sound:hello.mp3]", afmt: "{{FrontSide}}<hr>{{Back}}" }]
    },
    "200": {
      id: 200, name: "Cloze", type: 1, css: ".cloze { color: blue; }",
      flds: [{ name: "Text", ord: 0 }],
      tmpls: [{ name: "Cloze", ord: 0, qfmt: "{{cloze:Text}}", afmt: "{{cloze:Text}}<hr>{{Back Extra}}"}]
    }
  };
  const decks = {
    "1": { id: 1, name: "Shared::Science", desc: "A sample shared deck" },
    "2": { id: 2, name: "Shared::Science::Audio", desc: "" }
  };
  db.run("INSERT INTO col (id, models, decks) VALUES (?, ?, ?)", [1, JSON.stringify(models), JSON.stringify(decks)]);
  db.run("INSERT INTO notes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [
    1000, "guid-basic", 100, 1_700_000_000, -1, " biology audio ", "Question" + String.fromCharCode(31) + "Answer", 0, 0, 0, ""
  ]);
  db.run("INSERT INTO notes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [
    2000, "guid-cloze", 200, 1_700_000_000, -1, " anatomy ", "The {{c1::heart::organ}} pumps blood." + String.fromCharCode(31), 0, 0, 0, ""
  ]);
  const cardValues = (id, nid, did, ord, flags = 0) => [
    id, nid, did, ord, 1_700_000_000, -1, 0, 0, 0, 0, 2500, 0, 0, 0, 0, 0, flags, ""
  ];
  db.run("INSERT INTO cards VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", cardValues(10, 1000, 1, 0, 3));
  db.run("INSERT INTO cards VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", cardValues(20, 2000, 2, 0));
  const collection = db.export();
  db.close();
  const files = {
    "collection.anki2": collection,
    media: strToU8(JSON.stringify(media ? { "0": "hello.mp3" } : {}))
  };
  if (media) files["0"] = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00]);
  return zipSync(files);
}

test("reads a legacy shared deck, note types, tags, card ordinals, flags and media", async () => {
  const parsed = await readAnkiApkgData(makeLegacyApkg(), "shared-science.apkg");
  assert.equal(parsed.packageFormat, 1);
  assert.equal(parsed.rootDeckName, "Shared::Science");
  assert.equal(parsed.noteCount, 2);
  assert.equal(parsed.cards.length, 2);
  assert.equal(parsed.cards[0].sourceNoteGuid, "guid-basic");
  assert.equal(parsed.cards[0].fields.Front, "Question");
  assert.equal(parsed.cards[0].deckName, "Shared::Science");
  assert.equal(parsed.cards[0].cardFlag, 3);
  assert.deepEqual(parsed.cards[0].tags, ["biology", "audio"]);
  assert.equal(parsed.cards[1].noteTypeKind, "cloze");
  assert.equal(parsed.media.length, 1);
  assert.equal(parsed.media[0].originalName, "hello.mp3");
  assert.equal(parsed.media[0].mimeType, "audio/mpeg");
});

test("accepts valid .apkg filenames, including uppercase extensions", async () => {
  const bytes = makeLegacyApkg();
  const makeFile = (name) => ({
    name,
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.slice().buffer
  });

  const parsed = await readAnkiApkgFile(makeFile("shared-science.apkg"));
  assert.equal(parsed.cards.length, 2);

  const uppercase = await readAnkiApkgFile(makeFile("shared-science.APKG"));
  assert.equal(uppercase.cards.length, 2);

  await assert.rejects(
    () => readAnkiApkgFile(makeFile("shared-science.zip")),
    /Only Anki .apkg deck packages are supported/
  );
});

test("reads decks that deliberately omit media", async () => {
  const parsed = await readAnkiApkgData(makeLegacyApkg({ media: false }));
  assert.equal(parsed.cards.length, 2);
  assert.deepEqual(parsed.media, []);
});

test("rejects non-ZIP input and unsafe archive entry paths", async () => {
  await assert.rejects(() => readAnkiApkgData(new Uint8Array([1, 2, 3])), (error) => error instanceof Error && error.message.includes("valid .apkg ZIP"));
  const evil = zipSync({
    "collection.anki2": new Uint8Array(16),
    "../escape.txt": strToU8("bad")
  });
  await assert.rejects(() => readAnkiApkgData(evil), /unsafe file path/);
});

function concatBytes(...parts) {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { output.set(part, offset); offset += part.length; }
  return output;
}
function encodeVarint(value) {
  let current = BigInt(value);
  const bytes = [];
  while (current > 0x7fn) { bytes.push(Number(current & 0x7fn) | 0x80); current >>= 7n; }
  bytes.push(Number(current));
  return new Uint8Array(bytes);
}
function protoVarintField(number, value) {
  return concatBytes(encodeVarint((number << 3) | 0), encodeVarint(value));
}
function protoBytesField(number, bytes) {
  return concatBytes(encodeVarint((number << 3) | 2), encodeVarint(bytes.length), bytes);
}

function makeModernApkg() {
  const db = new SQL.Database();
  db.run(`CREATE TABLE col (id INTEGER PRIMARY KEY)`);
  db.run(`CREATE TABLE notes (
    id INTEGER PRIMARY KEY, guid TEXT NOT NULL, mid INTEGER NOT NULL, mod INTEGER NOT NULL,
    usn INTEGER NOT NULL, tags TEXT NOT NULL, flds TEXT NOT NULL, sfld INTEGER NOT NULL,
    csum INTEGER NOT NULL, flags INTEGER NOT NULL, data TEXT NOT NULL
  )`);
  db.run(`CREATE TABLE cards (
    id INTEGER PRIMARY KEY, nid INTEGER NOT NULL, did INTEGER NOT NULL, ord INTEGER NOT NULL,
    mod INTEGER NOT NULL, usn INTEGER NOT NULL, type INTEGER NOT NULL, queue INTEGER NOT NULL,
    due INTEGER NOT NULL, ivl INTEGER NOT NULL, factor INTEGER NOT NULL, reps INTEGER NOT NULL,
    lapses INTEGER NOT NULL, left INTEGER NOT NULL, odue INTEGER NOT NULL, odid INTEGER NOT NULL,
    flags INTEGER NOT NULL, data TEXT NOT NULL
  )`);
  db.run("CREATE TABLE notetypes (id INTEGER PRIMARY KEY, name TEXT, config BLOB)");
  db.run("CREATE TABLE fields (ntid INTEGER, ord INTEGER, name TEXT, config BLOB, PRIMARY KEY(ntid, ord))");
  db.run("CREATE TABLE templates (ntid INTEGER, ord INTEGER, name TEXT, config BLOB, PRIMARY KEY(ntid, ord))");
  db.run("CREATE TABLE decks (id INTEGER PRIMARY KEY, name TEXT, common BLOB, kind BLOB)");
  const config = concatBytes(protoVarintField(1, 0), protoBytesField(3, strToU8(".card { color: white; }")), protoVarintField(9, 6));
  const template = concatBytes(protoBytesField(1, strToU8("{{Image}}")), protoBytesField(2, strToU8("{{Image}}<hr>{{Back Extra}}")));
  db.run("INSERT INTO notetypes (id, name, config) VALUES (?, ?, ?)", [30, "Image Occlusion", config]);
  db.run("INSERT INTO fields (ntid, ord, name, config) VALUES (?, ?, ?, ?)", [30, 0, "Image", new Uint8Array()]);
  db.run("INSERT INTO fields (ntid, ord, name, config) VALUES (?, ?, ?, ?)", [30, 1, "Back Extra", new Uint8Array()]);
  db.run("INSERT INTO templates (ntid, ord, name, config) VALUES (?, ?, ?, ?)", [30, 0, "Occlusion", template]);
  db.run("INSERT INTO decks (id, name, common, kind) VALUES (?, ?, ?, ?)", [1, "Shared::Anatomy", new Uint8Array(), new Uint8Array()]);
  db.run("INSERT INTO notes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [
    3000, "guid-image", 30, 1_700_000_000, -1, " anatomy ", '<img src="atlas.png">', 0, 0, 0, ""
  ]);
  db.run("INSERT INTO cards VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [
    30, 3000, 1, 0, 1_700_000_000, -1, 0, 0, 0, 0, 2500, 0, 0, 0, 0, 0, 0, ""
  ]);
  const collection = db.export();
  db.close();
  return zipSync({
    meta: protoVarintField(1, 3),
    "collection.anki21b": collection
  });
}

test("reads schema-18-style Anki package layouts and detects Image Occlusion stock notetypes", async () => {
  const parsed = await readAnkiApkgData(makeModernApkg(), "modern.apkg");
  assert.equal(parsed.packageFormat, 3);
  assert.equal(parsed.cards.length, 1);
  assert.equal(parsed.cards[0].noteTypeKind, "image-occlusion");
  assert.equal(parsed.cards[0].fields.Image, '<img src="atlas.png">');
  assert.equal(parsed.cards[0].deckName, "Shared::Anatomy");
});
