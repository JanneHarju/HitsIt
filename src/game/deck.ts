import type { Candidate, Card } from './types';

export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ') // sulkulisät: (Remastered), [Live] jne.
    .replace(/\s-\s.*$/, ' ') // " - 2011 Remaster"
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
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

/** Pakan koko: reilusti yli pelaajat × kortit, koska väärät arvaukset ja ohitetut kappaleet kuluttavat pakkaa. */
export function deckSizeFor(playerCount: number, targetCards: number): number {
  return Math.max(60, playerCount * targetCards * 3);
}

/**
 * Poimii enintään `size` kappaletta mahdollisimman tasaisella vuosijakaumalla. Pakka muodostuu kierroksista,
 * joilla kukin vuosi esiintyy kerran, joten myös pakan alkuosa on vuosien suhteen tasapainoinen.
 */
export function sampleDeck(candidates: readonly Candidate[], size: number, random: () => number = Math.random): Candidate[] {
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

/** Yhdistää lähteet ja poistaa samat kappaleet. Luotettava vuosi ja Spotify-URI yhdistetään samaan kappaleeseen. */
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

/** Palauttaa null, jos kappaletta ei voi käyttää (ei löydy / ei vuotta). Verkkovirheet heitetään eteenpäin. */
export type CardResolver = (candidate: Candidate) => Promise<Card | null>;

export interface Draw {
  card: Card;
  deck: Candidate[];
}

/** Ottaa pakan päältä ensimmäisen käyttökelpoisen kappaleen ja ohittaa ne, joita ei voi ratkaista. */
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
