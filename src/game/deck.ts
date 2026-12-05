import type { Candidate, Card } from "./types";

export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ") // parentheticals: (Remastered), [Live], etc.
    .replace(/\s-\s.*$/, " ") // " - 2011 Remaster"
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function candidateKey(title: string, artist: string): string {
  const mainArtist = artist.split(/,|;|\sfeat\.?\s|\sft\.?\s/i)[0];
  return `${normalizeText(title)}|${normalizeText(mainArtist)}`;
}

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Deck size: well above players × cards, since wrong guesses and skipped tracks consume the deck. */
export function deckSizeFor(playerCount: number, targetCards: number): number {
  return Math.max(60, playerCount * targetCards * 3);
}

/**
 * Picks at most `size` tracks with as even a year distribution as possible. The deck is built in rounds
 * where each year appears once, so the top of the deck is also balanced across years.
 */
export function sampleDeck(
  candidates: readonly Candidate[],
  size: number,
  random: () => number = Math.random,
): Candidate[] {
  const byYear = new Map<number | undefined, Candidate[]>();
  for (const candidate of candidates) {
    const bucket = byYear.get(candidate.year);
    if (bucket) bucket.push(candidate);
    else byYear.set(candidate.year, [candidate]);
  }

  let buckets = [...byYear.values()].map((bucket) => shuffle(bucket, random));
  const result: Candidate[] = [];
  while (result.length < size && buckets.length > 0) {
    for (const bucket of shuffle(buckets, random)) {
      if (result.length === size) break;
      result.push(bucket.pop()!);
    }
    buckets = buckets.filter((bucket) => bucket.length > 0);
  }
  return result;
}

/** Merges sources and removes duplicate tracks. A trusted year and Spotify URI are combined onto the same track. */
export function mergeCandidates(lists: Candidate[][]): Candidate[] {
  const byKey = new Map<string, Candidate>();
  for (const candidate of lists.flat()) {
    const existing = byKey.get(candidate.key);
    if (!existing) {
      byKey.set(candidate.key, { ...candidate });
      continue;
    }
    if (candidate.trusted && !existing.trusted) {
      existing.year = candidate.year;
      existing.trusted = true;
    }
    existing.uri ??= candidate.uri;
    existing.isrc ??= candidate.isrc;
  }
  return [...byKey.values()];
}

/** Returns null if the track cannot be used (not found / no year). Network errors are rethrown. */
export type CardResolver = (candidate: Candidate) => Promise<Card | null>;

export interface Draw {
  card: Card;
  deck: Candidate[];
}

/** Takes the first usable track from the top of the deck, skipping any that cannot be resolved. */
export async function drawCard(
  deck: Candidate[],
  resolve: CardResolver,
  maxAttempts = 25,
): Promise<Draw | null> {
  const attempts = Math.min(deck.length, maxAttempts);
  for (let i = 0; i < attempts; i++) {
    const card = await resolve(deck[i]);
    if (card) return { card, deck: deck.slice(i + 1) };
  }
  return null;
}

export async function drawCards(
  deck: Candidate[],
  resolve: CardResolver,
  count: number,
): Promise<{ cards: Card[]; deck: Candidate[] } | null> {
  const cards: Card[] = [];
  let rest = deck;
  for (let i = 0; i < count; i++) {
    const draw = await drawCard(rest, resolve);
    if (!draw) return null;
    cards.push(draw.card);
    rest = draw.deck;
  }
  return { cards, deck: rest };
}
