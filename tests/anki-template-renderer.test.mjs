import test from "node:test";
import assert from "node:assert/strict";
import {
  collectAnkiMediaReferences,
  extractAnkiPlainText,
  renderAnkiTemplate,
  renderClozeField,
  sanitizeAnkiCss
} from "../src/domain/review/anki-template-renderer.mjs";

test("renders front, back and Anki special fields", () => {
  const front = renderAnkiTemplate("{{Deck}} / {{Subdeck}} / {{Type}} / {{Card}} / {{Tags}}<br>{{Front}}", {
    fields: { Front: "Capital of France?" },
    deckName: "Geography::Europe",
    noteTypeName: "Basic",
    cardName: "Forward",
    tags: ["capital", "europe"]
  });
  assert.match(front, /Geography::Europe/);
  assert.match(front, /Europe/);
  assert.match(front, /Basic/);
  assert.match(front, /Forward/);
  assert.match(front, /capital europe/);
  assert.match(front, /Capital of France\\?/);
});

test("renders cloze deletion by card ordinal and reveals its answer on the back", () => {
  const source = "The {{c1::heart::organ}} and {{c2::lung::organ}}.";
  const first = renderClozeField(source, 0, false);
  const firstBack = renderClozeField(source, 0, true);
  const second = renderClozeField(source, 1, false);
  assert.match(first, /organ/);
  assert.match(first, /cloze-hidden/);
  assert.match(firstBack, /heart/);
  assert.match(second, /lung/);
  assert.match(second, /cloze-hidden/);
});

test("supports Anki audio, TTS voices, speech speed and cloze-only", () => {
  const html = renderAnkiTemplate(
    "{{tts en_US voices=Apple_Otoya speed=0.8:Front}} {{tts en_US:cloze-only:Text}} {{tts-voices:}} [sound:hello.mp3]",
    {
      fields: { Front: "Hello there", Text: "Learn {{c1::heart::organ}}" },
      cardOrdinal: 0
    }
  );
  assert.match(html, /data-anki-tts-lang="en_US"/);
  assert.match(html, /data-anki-tts-voices="Apple_Otoya"/);
  assert.match(html, /data-anki-tts-speed="0.8"/);
  assert.match(html, /Speak cloze/);
  assert.match(html, /data-anki-tts-voices-list/);
  assert.ok(html.includes('data-anki-media="hello.mp3"'));
});

test("supports typed answers, hints and furigana filters", () => {
  const html = renderAnkiTemplate(
    "{{type:Answer}} {{hint:Extra}} {{furigana:Word}}",
    { fields: { Answer: "Aorta", Extra: "A blood vessel", Word: "東京[とうきょう]" } }
  );
  assert.match(html, /anki-type-input/);
  assert.match(html, /A blood vessel/);
  assert.ok(html.includes('<ruby>東京<rt>とうきょう</rt></ruby>'));
});

test("extracts local media names and removes remote CSS imports", () => {
  assert.deepEqual(
    collectAnkiMediaReferences('<img src="photo.png"> [sound:voice.mp3] <video poster="cover.webp"></video>'),
    ["voice.mp3", "photo.png", "cover.webp"]
  );
  assert.ok(!sanitizeAnkiCss('@import url("https://example.test/a.css"); .card { color:red; }').includes("https://"));
  assert.equal(extractAnkiPlainText("The <b>answer</b> [sound:a.mp3] is {{c1::42::number}}."), "The answer is 42.");
});
