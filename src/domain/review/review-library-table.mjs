import { getMemoryStats } from "./spaced-repetition.mjs";

export function buildReviewLibraryDeckOptions(decks = []) {
  return decks.flatMap((deck) => {
    const names = deck.deckNames?.length ? deck.deckNames : [deck.name];
    return names.map((name) => {
      const childName = name.startsWith(deck.name + "::")
        ? name.slice(deck.name.length + 2)
        : name === deck.name ? "" : name;
      return {
        value: deck.id + "::" + name,
        deckId: deck.id,
        deckName: name,
        label: childName ? deck.name + " / " + childName.replace(/::/g, " / ") : deck.name
      };
    });
  });
}

function parseDeckSelection(selection) {
  const separator = selection.indexOf("::");
  if (separator < 0) return null;
  return {
    deckId: selection.slice(0, separator),
    deckName: selection.slice(separator + 2)
  };
}

export function projectReviewLibrary(cards = [], decks = [], selection = "all") {
  let visibleCards = cards;
  const selected = parseDeckSelection(selection);

  if (selection === "native") {
    visibleCards = cards.filter((card) => !card.anki && !card.sourceDeckId);
  } else if (selected) {
    visibleCards = cards.filter((card) =>
      (card.sourceDeckId ?? card.anki?.deckId) === selected.deckId &&
      (card.anki?.sourceDeckName ?? "") === selected.deckName
    );
  }

  const fieldNames = [];
  const seen = new Set();
  const addField = (name) => {
    if (typeof name !== "string" || !name.trim() || seen.has(name)) return;
    seen.add(name);
    fieldNames.push(name);
  };

  const relevantDecks = selected
    ? decks.filter((deck) => deck.id === selected.deckId)
    : selection === "native" ? [] : decks;

  for (const deck of relevantDecks) {
    const usedNoteTypeIds = new Set(
      visibleCards
        .filter((card) => (card.sourceDeckId ?? card.anki?.deckId) === deck.id)
        .map((card) => card.anki?.noteTypeId)
        .filter(Boolean)
    );
    for (const noteType of deck.noteTypes ?? []) {
      if (!usedNoteTypeIds.has(noteType.id)) continue;
      for (const field of noteType.fields ?? []) addField(field);
    }
  }

  for (const card of visibleCards) {
    for (const field of Object.keys(card.anki?.fields ?? {})) addField(field);
  }

  return {
    cards: visibleCards,
    fieldNames,
    hasNativeCards: visibleCards.some((card) => !card.anki && !card.sourceDeckId),
    selectedDeckId: selected?.deckId ?? null,
    selectedDeckName: selected?.deckName ?? null
  };
}


function tokenizeLibrarySearch(query) {
  const tokens = [];
  const matcher = /"([^"]+)"|(\S+)/g;
  let match;
  while ((match = matcher.exec(String(query ?? "")))) {
    const value = match[1] ?? match[2] ?? "";
    if (value) tokens.push(value);
  }
  return tokens;
}

function cardSearchText(card) {
  return [
    card.title,
    card.prompt,
    card.answer,
    card.anki?.sourceDeckName,
    card.anki?.templateName,
    card.anki?.noteTypeName,
    card.sourcePath,
    ...(card.tags ?? []),
    ...Object.values(card.anki?.fields ?? {})
  ].filter(Boolean).join(" ").toLocaleLowerCase();
}

/**
 * True Recall-inspired browser syntax:
 * is:new|learning|review|suspended|due, tag:name, deck:name,
 * field:Name=value, added:7d, reviewed:14d, prop:reps>10.
 * Plain terms search card text and all imported Anki fields.
 */
export function filterReviewLibraryCards(cards = [], query = "", now = Date.now()) {
  const tokens = tokenizeLibrarySearch(query);
  if (!tokens.length) return [...cards];

  return cards.filter((card) => {
    const searchText = cardSearchText(card);
    for (const rawToken of tokens) {
      const negated = rawToken.startsWith("-") && rawToken.length > 1;
      const token = negated ? rawToken.slice(1) : rawToken;
      const lower = token.toLocaleLowerCase();
      let matched = null;

      if (lower.startsWith("is:")) {
        const state = lower.slice(3);
        if (state === "due" || state === "overdue") {
          matched = ["learning", "review"].includes(card.state) && Number(card.dueAt) <= now;
        } else if (["new", "learning", "review", "suspended"].includes(state)) {
          matched = card.state === state;
        }
      } else if (lower.startsWith("tag:")) {
        const value = lower.slice(4);
        matched = (card.tags ?? []).some((tag) => tag.toLocaleLowerCase().includes(value));
      } else if (lower.startsWith("deck:")) {
        const value = lower.slice(5);
        const deckName = card.anki?.sourceDeckName ?? "Achernus";
        matched = deckName.toLocaleLowerCase().includes(value);
      } else if (lower.startsWith("field:")) {
        const expression = token.slice(6);
        const equals = expression.indexOf("=");
        if (equals > 0) {
          const fieldName = expression.slice(0, equals).trim().toLocaleLowerCase();
          const value = expression.slice(equals + 1).trim().toLocaleLowerCase();
          const entry = Object.entries(card.anki?.fields ?? {}).find(([name]) => name.toLocaleLowerCase() === fieldName);
          matched = Boolean(entry && String(entry[1]).toLocaleLowerCase().includes(value));
        }
      } else if (lower.startsWith("added:")) {
        const amount = Number.parseInt(lower.slice(6).replace(/d$/, ""), 10);
        if (Number.isFinite(amount) && amount >= 0) matched = Number(card.createdAt) >= now - amount * 86_400_000;
      } else if (lower.startsWith("reviewed:")) {
        const amount = Number.parseInt(lower.slice(9).replace(/d$/, ""), 10);
        if (Number.isFinite(amount) && amount >= 0) {
          matched = card.lastReviewedAt !== null && card.lastReviewedAt !== undefined &&
            Number(card.lastReviewedAt) >= now - amount * 86_400_000;
        }
      } else if (lower.startsWith("prop:")) {
        const expression = lower.slice(5);
        const property = expression.match(/^(reps|lapses|interval|ease)(>=|<=|>|<)(-?\d+(?:\.\d+)?)$/);
        if (property) {
          const [, name, operator, rawValue] = property;
          const actual = name === "reps" ? card.repetitions
            : name === "lapses" ? card.lapses
              : name === "interval" ? card.intervalDays : card.easeFactor;
          const expected = Number(rawValue);
          matched = operator === ">" ? actual > expected
            : operator === "<" ? actual < expected
              : operator === ">=" ? actual >= expected : actual <= expected;
        }
      }

      if (matched === null) matched = searchText.includes(lower);
      if (negated ? matched : !matched) return false;
    }
    return true;
  });
}

function compareLibraryValues(left, right) {
  if (left == null && right == null) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  if (typeof left === "number" && typeof right === "number") return left - right;
  return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" });
}

export function sortReviewLibraryCards(cards = [], sortKey = "due", direction = "asc", now = Date.now()) {
  const sign = direction === "desc" ? -1 : 1;
  return [...cards].sort((a, b) => {
    const getValue = (card) => {
      if (sortKey.startsWith("field:")) {
        return card.anki?.fields?.[sortKey.slice(6)] ?? "";
      }
      switch (sortKey) {
        case "card": return card.title || card.prompt;
        case "deck": return card.anki?.sourceDeckName ?? "Achernus";
        case "status": return card.state;
        case "tags": return (card.tags ?? []).join(" ");
        case "due": return card.dueAt;
        case "reps": return card.repetitions;
        case "lapses": return card.lapses;
        case "interval": return card.intervalDays;
        case "lastReview": return card.lastReviewedAt;
        case "created": return card.createdAt;
        case "stability": return getMemoryStats(card, now).stability;
        case "difficulty": return getMemoryStats(card, now).difficulty;
        case "retrievability": return getMemoryStats(card, now).retrievability;
        default: return card.title || card.prompt;
      }
    };
    return compareLibraryValues(getValue(a), getValue(b)) * sign;
  });
}
