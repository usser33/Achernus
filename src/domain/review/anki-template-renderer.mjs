import { unzipSync } from "fflate";
import { decompress as decompressZstd } from "fzstd";
import initSqlJs from "sql.js/dist/sql-wasm-inline.js";

export function escapeAnkiHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
}

export function stripAnkiHtml(value) {
  return String(value ?? "")
    .replace(/<\s*br\s*\/?>/gi, " ")
    .replace(/<\/(?:div|p|li|tr|h[1-6])\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ").trim();
}

function renderSections(source, fields, tags) {
  const input = String(source ?? "");
  const token = /\{\{([#^])([^{}]+)\}\}/g;
  let output = "";
  let cursor = 0;
  let match;
  while ((match = token.exec(input))) {
    const name = match[2].trim();
    const closeMarker = "{{/" + name + "}}";
    const closeIndex = input.indexOf(closeMarker, token.lastIndex);
    if (closeIndex < 0) continue;
    output += input.slice(cursor, match.index);
    const raw = name === "Tags" ? tags : fields[name];
    const hasValue = Boolean(String(raw ?? "").trim());
    if ((match[1] === "#" && hasValue) || (match[1] === "^" && !hasValue)) {
      output += renderSections(input.slice(token.lastIndex, closeIndex), fields, tags);
    }
    cursor = closeIndex + closeMarker.length;
    token.lastIndex = cursor;
  }
  return output + input.slice(cursor);
}

function parseClozes(source) {
  const text = String(source ?? "");
  const matches = [];
  let offset = 0;
  while (offset < text.length) {
    const open = text.indexOf("{{c", offset);
    if (open < 0) break;
    const headerEnd = text.indexOf("::", open + 3);
    if (headerEnd < 0) break;
    const header = text.slice(open + 3, headerEnd);
    if (!/^\d+(?:,\d+)*$/.test(header)) { offset = open + 3; continue; }
    let depth = 1, cursor = headerEnd + 2, hintStart = -1, bodyEnd = -1;
    while (cursor < text.length) {
      if (text.startsWith("{{c", cursor)) {
        const nestedEnd = text.indexOf("::", cursor + 3);
        if (nestedEnd > 0 && /^\d+(?:,\d+)*$/.test(text.slice(cursor + 3, nestedEnd))) {
          depth += 1;
          cursor = nestedEnd + 2;
          continue;
        }
      }
      if (text.startsWith("}}", cursor)) {
        depth -= 1;
        if (depth === 0) { bodyEnd = cursor; break; }
        cursor += 2;
        continue;
      }
      if (depth === 1 && hintStart < 0 && text.startsWith("::", cursor)) {
        hintStart = cursor;
        cursor += 2;
        continue;
      }
      cursor += 1;
    }
    if (bodyEnd < 0) { offset = headerEnd + 2; continue; }
    const ids = header.split(",").map(Number);
    matches.push({
      start: open,
      end: bodyEnd + 2,
      ordinals: ids,
      hidden: text.slice(headerEnd + 2, hintStart < 0 ? bodyEnd : hintStart),
      hint: hintStart < 0 ? "" : text.slice(hintStart + 2, bodyEnd)
    });
    offset = bodyEnd + 2;
  }
  return matches;
}

export function renderClozeField(value, cardOrdinal = 0, reveal = false) {
  const source = String(value ?? "");
  const active = Math.max(1, Math.floor(Number(cardOrdinal) || 0) + 1);
  const matches = parseClozes(source);
  if (!matches.length) return source;
  let output = "", cursor = 0;
  for (const item of matches) {
    output += source.slice(cursor, item.start);
    const isActive = item.ordinals.includes(active);
    if (!isActive) output += item.hidden;
    else if (reveal) output += '<span class="cloze" data-cloze-ordinal="' + active + '" data-cloze-text="' + escapeAnkiHtml(stripAnkiHtml(item.hidden)) + '">' + item.hidden + "</span>";
    else output += '<span class="cloze cloze-hidden" data-cloze-ordinal="' + active + '" data-cloze-text="' + escapeAnkiHtml(stripAnkiHtml(item.hidden)) + '">[' + (item.hint || "...") + "]</span>";
    cursor = item.end;
  }
  return output + source.slice(cursor);
}

function furigana(value, mode) {
  const text = String(value ?? "");
  if (mode === "furigana") return text.replace(/([^\s<>\[\]]+)\[([^\]]+)\]/g, "<ruby>$1<rt>$2</rt></ruby>");
  if (mode === "kana") return text.replace(/([^\s<>\[\]]+)\[([^\]]+)\]/g, "$2");
  if (mode === "kanji") return text.replace(/([^\s<>\[\]]+)\[([^\]]+)\]/g, "$1");
  return text;
}

function makeTtsButton(text, language, mode = "", voices = "", speed = 1) {
  const speechSource = mode === "cloze-only" ? String(text ?? "").match(/data-cloze-text="([^"]*)"/gi) ?? [] : [];
  const clozeText = speechSource.map((item) => item.match(/data-cloze-text="([^"]*)"/i)?.[1] ?? "")
    .map((item) => item.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"))
    .join(", ");
  const plain = mode === "cloze-only" ? stripAnkiHtml(clozeText) : stripAnkiHtml(text);
  if (!plain) return "";
  const label = mode === "cloze-only" ? "Speak cloze" : "Speak";
  return '<button type="button" class="anki-tts-button" data-anki-tts-text="' +
    escapeAnkiHtml(plain) + '" data-anki-tts-lang="' + escapeAnkiHtml(language || "") +
    '" data-anki-tts-voices="' + escapeAnkiHtml(voices) + '" data-anki-tts-speed="' +
    String(Math.max(0.5, Math.min(2, Number(speed) || 1))) + '">' + label + "</button>";
}

function renderTtsBlocks(source) {
  return String(source ?? "").replace(/\[anki:tts\s+([^\]]*)\]([\s\S]*?)\[\/anki:tts\]/gi, (_all, attributes, body) => {
    const language = String(attributes).match(/\blang\s*=\s*["']?([^\s"']+)/i)?.[1] ?? "";
    const mode = /\bcloze-only\b/i.test(attributes) ? "cloze-only" : "";
    return makeTtsButton(body, language, mode);
  });
}

function renderSoundTags(source) {
  return String(source ?? "").replace(/\[sound:([^\]]+)\]/gi, (_all, filename) => {
    const safe = String(filename).replace(/[\u0000-\u001f]/g, "").trim();
    if (!safe || safe.includes("/") || safe.includes("\\")) return "";
    return '<audio class="anki-audio" controls preload="none" data-anki-media="' +
      escapeAnkiHtml(safe) + '" aria-label="Anki audio"></audio>';
  });
}

function getClozeAnswers(value, cardOrdinal) {
  const active = Math.max(1, Math.floor(Number(cardOrdinal) || 0) + 1);
  return parseClozes(String(value ?? ""))
    .filter((item) => item.ordinals.includes(active))
    .map((item) => stripAnkiHtml(item.hidden))
    .filter(Boolean)
    .join(", ");
}

function fieldToken(token, context) {
  const parts = String(token ?? "").split(":");
  const fieldName = parts.pop()?.trim() ?? "";
  const filters = parts.map((part) => part.trim().toLowerCase()).filter(Boolean);
  if (!fieldName) return "";
  const value = context.fields[fieldName] ?? "";
  if (filters.includes("type")) {
    const expected = filters.includes("cloze")
      ? getClozeAnswers(value, context.cardOrdinal)
      : stripAnkiHtml(value);
    const ignoreCase = filters.includes("ci");
    const ignoreDiacritics = filters.includes("nc");
    return '<span class="anki-type-answer"><input type="text" class="anki-type-input" data-expected-answer="' +
      escapeAnkiHtml(expected) + '" data-case-insensitive="' + String(ignoreCase) +
      '" data-ignore-diacritics="' + String(ignoreDiacritics) +
      '" aria-label="Type your answer" autocomplete="off" />' +
      '<span class="anki-type-status" aria-live="polite"></span></span>';
  }
  if (filters.includes("cloze")) return renderClozeField(value, context.cardOrdinal, context.reveal);
  if (filters.includes("text")) return escapeAnkiHtml(stripAnkiHtml(value));
  if (filters.includes("hint")) {
    const hint = stripAnkiHtml(value);
    return hint ? '<details class="anki-hint"><summary>Show hint</summary><span>' + escapeAnkiHtml(hint) + "</span></details>" : "";
  }
  if (filters.includes("furigana")) return furigana(value, "furigana");
  if (filters.includes("kana")) return furigana(value, "kana");
  if (filters.includes("kanji")) return furigana(value, "kanji");
  return value;
}

export function renderAnkiTemplate(template, options = {}) {
  const context = {
    fields: options.fields ?? {},
    cardOrdinal: Math.max(0, Number(options.cardOrdinal) || 0),
    reveal: options.reveal === true,
    tags: Array.isArray(options.tags) ? options.tags.join(" ") : String(options.tags ?? ""),
    deckName: String(options.deckName ?? ""),
    cardName: String(options.cardName ?? ""),
    frontSide: String(options.frontSide ?? "")
  };
  let html = renderSections(String(template ?? ""), context.fields, context.tags);
  const deckParts = context.deckName.split("::");
  html = html.replace(/\{\{Deck\}\}/gi, context.deckName);
  html = html.replace(/\{\{Subdeck\}\}/gi, deckParts[deckParts.length - 1] ?? context.deckName);
  html = html.replace(/\{\{Tags\}\}/gi, escapeAnkiHtml(context.tags));
  html = html.replace(/\{\{Card\}\}/gi, escapeAnkiHtml(context.cardName));
  html = html.replace(/\{\{Type\}\}/gi, escapeAnkiHtml(String(options.noteTypeName ?? "")));
  const flag = Math.max(0, Math.min(7, Math.floor(Number(options.cardFlag) || 0)));
  const flagNames = ["none", "red", "orange", "green", "blue", "pink", "turquoise", "purple"];
  html = html.replace(/\{\{CardFlag\}\}/gi, flag
    ? '<span class="anki-card-flag anki-card-flag-' + flagNames[flag] + '" role="img" aria-label="' + flagNames[flag] + ' flag"></span>'
    : "");
  html = html.replace(/\{\{FrontSide\}\}/gi, context.frontSide);
  html = html.replace(/\{\{tts-voices:\s*\}\}/gi,
    '<span class="anki-tts-voices" data-anki-tts-voices-list="true">Available voices will appear here.</span>');
  html = html.replace(/\{\{tts\s+([^:}]+):([^}]+)\}\}/gi, (_all, settings, field) => {
    const parts = String(settings).trim().split(/\s+/);
    const language = parts.shift() ?? "";
    const voices = parts.find((part) => /^voices=/i.test(part))?.slice(7) ?? "";
    const speed = parts.find((part) => /^speed=/i.test(part))?.slice(6) ?? "1";
    const fieldParts = String(field).split(":");
    const mode = fieldParts[0]?.trim().toLowerCase() === "cloze-only" ? "cloze-only" : "";
    const fieldName = fieldParts[fieldParts.length - 1]?.trim() ?? "";
    const speechText = mode === "cloze-only"
      ? renderClozeField(context.fields[fieldName] ?? "", context.cardOrdinal, false)
      : context.fields[fieldName] ?? "";
    return makeTtsButton(speechText, language, mode, voices, Number(speed));
  });
  html = html.replace(/\{\{([^{}]+)\}\}/g, (_all, token) => fieldToken(token, context));
  html = renderTtsBlocks(html);
  return renderSoundTags(html);
}

export function collectAnkiMediaReferences(value) {
  const source = String(value ?? "");
  const names = new Set();
  for (const match of source.matchAll(/\[sound:([^\]]+)\]/gi)) {
    const name = String(match[1]).trim();
    if (name && !name.includes("/") && !name.includes("\\")) names.add(name);
  }
  for (const match of source.matchAll(/(?:src|poster)\s*=\s*["']([^"']+)["']/gi)) {
    const name = String(match[1]).trim();
    if (name && !/^(?:https?:|data:|blob:|javascript:)/i.test(name) && !name.includes("/") && !name.includes("\\")) names.add(name);
  }
  for (const match of source.matchAll(/url\(\s*["']?([^)'"]+)["']?\s*\)/gi)) {
    const name = String(match[1]).trim();
    if (name && !/^(?:https?:|data:|blob:|javascript:)/i.test(name) && !name.includes("/") && !name.includes("\\")) names.add(name);
  }
  return [...names];
}

export function extractAnkiPlainText(value) {
  return stripAnkiHtml(String(value ?? "")
    .replace(/\[sound:[^\]]+\]/gi, "")
    .replace(/\{\{c\d+(?:,\d+)*::([\s\S]*?)(?:::[\s\S]*?)?\}\}/gi, "$1"));
}

export function sanitizeAnkiCss(css) {
  return String(css ?? "")
    .replace(/@import\s+[^;]+;?/gi, "")
    .replace(/expression\s*\([^)]*\)/gi, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/url\(\s*(['"]?)(https?:|data:|file:|javascript:)[^)]*\)/gi, "none")
    .replace(/-moz-binding\s*:[^;]+;?/gi, "");
}
