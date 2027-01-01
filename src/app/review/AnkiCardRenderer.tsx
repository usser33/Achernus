import React, { useEffect, useMemo, useRef } from "react";
import type { ReviewCard, ReviewDeck, ReviewMediaFile } from "../../core/models/entities";
import { renderAnkiTemplate, sanitizeAnkiCss } from "../../domain/review/anki-template-renderer.mjs";

interface Props {
  card: ReviewCard;
  deck: ReviewDeck;
  media: ReviewMediaFile[];
  revealed: boolean;
  getMediaUrl: (media: ReviewMediaFile) => string;
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function scopedDeckCss(css: string, mediaByName: Map<string, string>): string {
  const safe = sanitizeAnkiCss(css).replace(/url\(\s*["']?([^)"']+)["']?\s*\)/gi, (_all: string, raw: string) => {
    const filename = String(raw).trim().split(/[\\/]/).pop() ?? "";
    const local = mediaByName.get(filename.toLowerCase());
    return local ? 'url("' + local.replace(/"/g, "%22") + '")' : "none";
  });
  return safe.replace(/(^|})\s*([^{}]+)\{/g, (match: string, prefix: string, selector: string) => {
    const trimmed = selector.trim();
    if (!trimmed || trimmed.startsWith("@") || trimmed.startsWith("/*")) return match;
    const scoped = trimmed.split(",").map((item) => {
      const value = item.trim();
      if (!value) return value;
      if (/^(html|body|:root)$/i.test(value) || value === ".card") return ".tw-anki-card";
      if (value.startsWith(".card:") || value.startsWith(".card ")) return ".tw-anki-card" + value.slice(5);
      return ".tw-anki-card " + value;
    }).join(", ");
    return prefix + "\n" + scoped + " {";
  });
}

function sanitizeCardHtml(source: string, mediaByName: Map<string, string>): string {
  let html = String(source ?? "");
  html = html.replace(/<(script|style|iframe|object|embed|form|base|meta|link|applet)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  html = html.replace(/<(script|iframe|object|embed|form|base|meta|link|applet)\b[^>]*\/?>/gi, "");
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  html = html.replace(/\s+(?:srcdoc|formaction)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  html = html.replace(/\\s+style\\s*=\\s*(["'])([\\s\\S]*?)\\1/gi, (_all, quote, value) => {
    const safe = String(value)
      .replace(/expression\\s*\\([^)]*\\)|javascript\\s*:/gi, "")
      .replace(/url\\(\\s*["']?([^)"']+)["']?\\s*\\)/gi, (_url, raw) => {
        const filename = String(raw).trim().split(/[\\\\/]/).pop() ?? "";
        const local = mediaByName.get(filename.toLowerCase());
        return local ? 'url("' + escapeAttribute(local) + '")' : "none";
      });
    return " style=" + quote + safe + quote;
  });
  html = html.replace(/\s+(src|poster|data-anki-media)\s*=\s*(["'])(.*?)\2/gi, (all, attribute: string, quote: string, raw: string) => {
    const original = String(raw).trim();
    if (/^(?:https?:|data:|blob:|file:|javascript:|\/\/)/i.test(original)) return "";
    const name = original.split(/[\\/]/).pop() ?? original;
    const url = mediaByName.get(name.toLowerCase());
    if (!url) return "";
    return " " + (attribute.toLowerCase() === "data-anki-media" ? "src" : attribute) + "=" + quote + escapeAttribute(url) + quote;
  });
  html = html.replace(/\s+href\s*=\s*(["'])(.*?)\1/gi, (_all, quote, raw) => {
    const url = String(raw).trim();
    if (/^(?:javascript:|data:|file:|vbscript:)/i.test(url)) return ' href="#"';
    return ' href="' + escapeAttribute(url) + '" rel="noopener noreferrer"';
  });
  return html;
}

function normalizeAnswer(value: string, ignoreCase: boolean, ignoreDiacritics: boolean): string {
  let normalized = value.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (ignoreDiacritics) normalized = normalized.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");
  return ignoreCase ? normalized.toLocaleLowerCase() : normalized;
}

export function AnkiCardRenderer({ card, deck, media, revealed, getMediaUrl }: Props) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const source = card.anki;
  const noteType = deck.noteTypes.find((item) => item.id === source?.noteTypeId);
  const template = noteType?.templates.find((item) => item.ord === source?.cardOrdinal) ?? noteType?.templates[0];
  const mediaByName = useMemo(() => {
    const result = new Map<string, string>();
    for (const item of media) result.set(item.originalName.toLowerCase(), getMediaUrl(item));
    return result;
  }, [media, getMediaUrl]);
  const front = useMemo(() => {
    if (!source || !template) return "";
    return renderAnkiTemplate(template.front, {
      fields: source.fields,
      cardOrdinal: source.cardOrdinal,
      reveal: false,
      tags: card.tags,
      deckName: source.sourceDeckName,
      cardName: source.templateName,
      noteTypeName: noteType?.name ?? "",
      cardFlag: source.cardFlag ?? 0
    });
  }, [source, template, card.tags, noteType]);
  const rendered = useMemo(() => {
    if (!source || !template) return "";
    const raw = revealed
      ? renderAnkiTemplate(template.back, {
          fields: source.fields,
          cardOrdinal: source.cardOrdinal,
          reveal: true,
          tags: card.tags,
          deckName: source.sourceDeckName,
          cardName: source.templateName,
          noteTypeName: noteType?.name ?? "",
          cardFlag: source.cardFlag ?? 0,
          frontSide: front
        })
      : front;
    return sanitizeCardHtml(raw, mediaByName);
  }, [source, template, revealed, card.tags, noteType, front, mediaByName]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const updateVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      root.querySelectorAll<HTMLElement>("[data-anki-tts-voices-list]").forEach((element) => {
        element.textContent = voices.length
          ? voices.map((voice) => voice.name + " (" + voice.lang + ")").join(" · ")
          : "No system voices are available.";
      });
    };
    updateVoices();
    window.speechSynthesis.addEventListener("voiceschanged", updateVoices);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", updateVoices);
  }, [rendered]);

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>(".anki-tts-button");
    if (!button) return;
    const speech = window.speechSynthesis;
    if (!speech || typeof SpeechSynthesisUtterance === "undefined") return;
    const text = button.dataset.ankiTtsText ?? "";
    if (!text) return;
    const utterance = new SpeechSynthesisUtterance(text);
    const language = button.dataset.ankiTtsLang ?? "";
    utterance.lang = language.replace("_", "-");
    utterance.rate = Math.max(0.5, Math.min(2, Number(button.dataset.ankiTtsSpeed) || 1));
    const preferred = (button.dataset.ankiTtsVoices ?? "").split(",").map((item) => item.trim()).filter(Boolean);
    const voices = speech.getVoices();
    const voice = preferred.map((name) => voices.find((item) => item.name === name)).find(Boolean)
      ?? voices.find((item) => item.lang.toLowerCase() === utterance.lang.toLowerCase())
      ?? voices.find((item) => item.lang.toLowerCase().startsWith(utterance.lang.split("-")[0].toLowerCase()));
    if (voice) utterance.voice = voice;
    speech.cancel();
    speech.speak(utterance);
  };

  const handleInput = (event: React.FormEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || !target.classList.contains("anki-type-input")) return;
    const expected = target.dataset.expectedAnswer ?? "";
    const ignoreCase = target.dataset.caseInsensitive === "true";
    const ignoreDiacritics = target.dataset.ignoreDiacritics === "true";
    const status = target.parentElement?.querySelector<HTMLElement>(".anki-type-status");
    if (status) {
      if (!target.value) status.textContent = "";
      else if (normalizeAnswer(target.value, ignoreCase, ignoreDiacritics) === normalizeAnswer(expected, ignoreCase, ignoreDiacritics)) status.textContent = "Match";
      else status.textContent = "Keep trying";
    }
  };

  const css = noteType?.css ? scopedDeckCss(noteType.css, mediaByName) : "";
  return (
    <div className="tw-anki-card">
      {css && <style>{css}</style>}
      <div
        ref={rootRef}
        className="tw-anki-card-content"
        onClick={handleClick}
        onInput={handleInput}
        dangerouslySetInnerHTML={{ __html: rendered }}
      />
    </div>
  );
}
