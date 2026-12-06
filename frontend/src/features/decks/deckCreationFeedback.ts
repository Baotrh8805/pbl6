import type { Deck } from "../../types/api.types.ts";

export function deckCreationDestination(decks: Pick<Deck, "id" | "folderId">[]) {
  const folderId = decks[0]?.folderId;
  return { pathname: folderId ? `/folders?folderId=${encodeURIComponent(folderId)}` : "/decks",
    state: { createdDeckIds: decks.map(deck => deck.id) } };
}

export function parseCreatedDeckIds(state: unknown): string[] {
  if (!state || typeof state !== "object" || !("createdDeckIds" in state) || !Array.isArray(state.createdDeckIds)) return [];
  return [...new Set(state.createdDeckIds.filter((id): id is string => typeof id === "string" && id.length > 0))];
}

export function prioritizeCreatedDecks<T extends { id: string }>(decks: T[], ids: ReadonlySet<string>): T[] {
  return [...decks.filter(deck => ids.has(deck.id)), ...decks.filter(deck => !ids.has(deck.id))];
}
