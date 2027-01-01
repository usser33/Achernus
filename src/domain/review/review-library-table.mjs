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
      if (selection !== "all" && !usedNoteTypeIds.has(noteType.id)) continue;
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
