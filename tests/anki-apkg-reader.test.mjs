import test from "node:test";
import assert from "node:assert/strict";
import initSqlJs from "sql.js/dist/sql-wasm-inline.js";
import { strToU8, zipSync } from "fflate";
import { readAnkiApkgData } from "../src/domain/review/anki-apkg-reader.mjs";

const SQL = await initSqlJs();

function makeLegacyApkg({ media = true } = {}) {
  const db = new SQL.Database();
  db.run(\`CREATE TABLE col (id INTEGER PRIMARY KEY, models TEXT NOT NULL, decks TEXT NOT NULL)\`);
  db.run(\`CREATE TABLE notes (
    id INTEGER PRIMARY KEY, guid TEXT NOT NULL, mid INTEGER NOT NULL, mod INTEGER NOT NULL,
    usn INTEGER NOT NULL, tags TEXT NOT NULL, flds TEXT NOT NULL, sfld INTEGER NOT NULL,
    csum INTEGER NOT NULL, flags INTEGER NOT NULL, data TEXT NOT NULL
  )\`);
  db.run(\`CREATE TABLE cards (
    id INTEGER PRIMARY KEY, nid INTEGER NOT NULL, did INTEGER NOT NULL, ord INTEGER NOT NULL,
    mod INTEGER NOT NULL, usn INTEGER NOT NULL, type INTEGER NOT NULL, queue INTEGER NOT NULL,
    due INTEGER NOT NULL, ivl INTEGER NOT NULL, factor INTEGER NOT NULL, reps INTEGER NOT NULL,
    lapses INTEGER NOT NULL, left INTEGER NOT NULL, odue INTEGER NOT NULL, odid INTEGER NOT NULL,
    flags INTEGER NOT NULL, data TEXT NOT NULL
  )\`);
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
    1000, "guid-basic", 100, 1_700_000_000, -1, " biology audio ", "Question\\x1fAnswer", 0, 0, 0, ""
  ]);
  db.run("INSERT INTO notes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [
    2000, "guid-cloze", 200, 1_700_000_000, -1, " anatomy ", "The {{c1::heart::organ}} pumps blood.\\x1f", 0, 0, 0, ""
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

test("reads decks that deliberately omit media", async () => {
  const parsed = await readAnkiApkgData(makeLegacyApkg({ media: false }));
  assert.equal(parsed.cards.length, 2);
  assert.deepEqual(parsed.media, []);
});

test("rejects non-ZIP input and unsafe archive entry paths", async () => {
  await assert.rejects(() => readAnkiApkgData(new Uint8Array([1, 2, 3])), /valid \\.apkg ZIP/);
  const evil = zipSync({
    "collection.anki2": new Uint8Array(16),
    "../escape.txt": strToU8("bad")
  });
  await assert.rejects(() => readAnkiApkgData(evil), /unsafe file path/);
});
