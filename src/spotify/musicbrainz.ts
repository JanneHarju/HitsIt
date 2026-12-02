import { MIN_YEAR } from '../game/types';

const CACHE_KEY = 'hitser.musicbrainz';
const MIN_INTERVAL_MS = 1100; // MusicBrainz sallii keskimäärin yhden pyynnön sekunnissa

type YearCache = Record<string, number | null>;

interface IsrcResponse {
  recordings?: { 'first-release-date'?: string }[];
}

/** Varhaisin julkaisuvuosi kaikista samalla ISRC-koodilla olevista tallenteista. */
export function parseFirstYear(response: IsrcResponse): number | null {
  const years = (response.recordings ?? [])
    .map((r) => Number(r['first-release-date']?.slice(0, 4)))
    .filter((year) => Number.isInteger(year) && year >= MIN_YEAR);
  return years.length ? Math.min(...years) : null;
}

function loadCache(): YearCache {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

function saveCache(cache: YearCache): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Välimuisti on vain nopeutus.
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let cache: YearCache | null = null;
let queue: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

async function fetchYear(isrc: string): Promise<number | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();

    const response = await fetch(`https://musicbrainz.org/ws/2/isrc/${encodeURIComponent(isrc)}?fmt=json`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404) return null;
    if (response.status === 503 || response.status === 429) {
      await sleep(Number(response.headers.get('Retry-After') ?? 2) * 1000);
      continue;
    }
    if (!response.ok) throw new Error(`MusicBrainz ${response.status}`);
    return parseFirstYear(await response.json());
  }
  throw new Error('MusicBrainz on varattu');
}

/** Hakee alkuperäisen julkaisuvuoden MusicBrainzista. Pyynnöt jonotetaan ja tulokset muistetaan. */
export function firstReleaseYear(isrc: string): Promise<number | null> {
  cache ??= loadCache();
  if (isrc in cache) return Promise.resolve(cache[isrc]);

  const result = queue.then(async () => {
    const year = await fetchYear(isrc);
    cache![isrc] = year;
    saveCache(cache!);
    return year;
  });
  queue = result.catch(() => undefined);
  return result;
}
