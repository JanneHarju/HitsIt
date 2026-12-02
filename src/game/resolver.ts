import type { CardResolver } from './deck';
import { MIN_YEAR, type Candidate, type Card } from './types';

export interface SearchHit {
  uri: string;
  year?: number;
  isrc?: string;
}

export interface ResolverOptions {
  /** Hakee kappaleen Spotifysta. Ilman tätä (testitila) kortit jäävät ilman ääntä. */
  search?: (title: string, artist: string) => Promise<SearchHit | null>;
  /** Palauttaa varhaisimman tunnetun julkaisuvuoden ISRC-koodille (MusicBrainz). */
  firstYear?: (isrc: string) => Promise<number | null>;
}

async function resolveCandidate(candidate: Candidate, options: ResolverOptions): Promise<Card | null> {
  let { uri, year, isrc } = candidate;

  if (!uri && options.search) {
    const hit = await options.search(candidate.title, candidate.artist);
    if (!hit) return null;
    uri = hit.uri;
    isrc ??= hit.isrc;
    year ??= hit.year;
  }
  if (year === undefined) return null;

  let spotifyYear: number | undefined;
  if (!candidate.trusted && isrc && options.firstYear) {
    // Haku on parannus: jos se epäonnistuu, käytetään Spotifyn vuotta.
    const earliest = await options.firstYear(isrc).catch(() => null);
    if (earliest && earliest >= MIN_YEAR && earliest < year) {
      spotifyYear = year;
      year = earliest;
    }
  }

  return {
    key: candidate.key,
    title: candidate.title,
    artist: candidate.artist,
    year,
    uri,
    spotifyYear,
  };
}

/** Muistaa tulokset, jotta seuraavan kortin voi hakea valmiiksi taustalla. */
export function createCardResolver(options: ResolverOptions): CardResolver {
  const cache = new Map<string, Promise<Card | null>>();
  return (candidate) => {
    let pending = cache.get(candidate.key);
    if (!pending) {
      pending = resolveCandidate(candidate, options);
      cache.set(candidate.key, pending);
      pending.catch(() => cache.delete(candidate.key));
    }
    return pending;
  };
}
