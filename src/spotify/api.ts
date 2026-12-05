import { candidateKey, normalizeText } from "../game/deck";
import type { SearchHit } from "../game/resolver";
import type { Candidate } from "../game/types";
import i18n from "../i18n";
import { getAccessToken } from "./auth";

const API = "https://api.spotify.com/v1";

export class SpotifyApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function spotifyFetch<T = unknown>(
  path: string,
  init: RequestInit = {},
  attempt = 0,
  parseJson = true,
): Promise<T> {
  const token = await getAccessToken();
  const response = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });

  if (response.status === 429 && attempt < 3) {
    const wait = Number(response.headers.get("Retry-After") ?? 1);
    await sleep(Math.min(wait, 10) * 1000 + 200);
    return spotifyFetch<T>(path, init, attempt + 1, parseJson);
  }
  if (response.status === 401 && attempt < 1) {
    await getAccessToken(true);
    return spotifyFetch<T>(path, init, attempt + 1, parseJson);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new SpotifyApiError(
      body?.error?.message ?? i18n.t("errors.api.requestFailed", { status: response.status }),
      response.status,
    );
  }
  if (!parseJson || response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Sends a playback control request where Spotify may return 204 or a plain-text snapshot ID instead of JSON. */
export async function spotifyCommand(path: string, init: RequestInit = {}): Promise<void> {
  await spotifyFetch(path, init, 0, false);
}

// --- Playback devices ---

export interface SpotifyDevice {
  id: string | null;
  name: string;
  type: string;
  is_active: boolean;
  is_restricted: boolean;
}

/** Device IDs are not persistent, so the selected device is identified by name and type. */
export interface DevicePreference {
  name: string;
  type: string;
}

export interface PlaybackState {
  is_playing: boolean;
  device?: SpotifyDevice;
  progress_ms?: number | null;
  item?: { duration_ms: number } | null;
}

/** Without a saved preference, tracks continue on whichever device is playing. This preference forces playback to this page's own browser player. */
export const BROWSER_PREFERENCE: DevicePreference = { name: "Tämä selain", type: "Browser" };

export const isBrowserPreference = (p: DevicePreference): boolean =>
  p.type === BROWSER_PREFERENCE.type;

/** BROWSER_PREFERENCE.name is a stored identifier, so the display name is translated at render time. */
export const deviceLabel = (name: string): string =>
  name === BROWSER_PREFERENCE.name ? i18n.t("common.thisBrowser") : name;

export async function getDevices(): Promise<SpotifyDevice[]> {
  const response = await spotifyFetch<{ devices?: SpotifyDevice[] }>("/me/player/devices");
  return response?.devices ?? [];
}

/** Returns undefined if Spotify has no active player (204). */
export function getPlaybackState(): Promise<PlaybackState | undefined> {
  return spotifyFetch<PlaybackState | undefined>("/me/player");
}

export const isUsableDevice = (d: SpotifyDevice): boolean => Boolean(d.id) && !d.is_restricted;

export const isSameDevice = (d: SpotifyDevice, p: DevicePreference): boolean =>
  d.name === p.name && d.type === p.type;

/** Device explicitly chosen by the user. Spotify's "active device" is not suitable because it changes on pause and across other apps. */
export function findPreferredDevice(
  devices: SpotifyDevice[],
  preference: DevicePreference,
): SpotifyDevice | null {
  const usable = devices.filter(isUsableDevice);
  return (
    usable.find((d) => isSameDevice(d, preference)) ??
    usable.find((d) => d.name === preference.name) ??
    null
  );
}

// --- Playlists ---

export interface Profile {
  id: string;
  display_name?: string;
}

export interface PlaylistInfo {
  id: string;
  name: string;
  trackCount?: number;
}

interface Page<T> {
  items: T[];
  next: string | null;
  total: number;
}

interface RawPlaylist {
  id: string;
  name: string;
  owner?: { id: string };
  collaborative?: boolean;
  items?: { total: number };
  tracks?: { total: number };
}

export function getProfile(): Promise<Profile> {
  return spotifyFetch<Profile>("/me");
}

/** Spotify only returns tracks from owned or collaborative playlists, so others are filtered out. */
export async function getMyPlaylists(profileId: string): Promise<PlaylistInfo[]> {
  const result: PlaylistInfo[] = [];
  let next: string | null = "/me/playlists?limit=50";
  while (next) {
    const page: Page<RawPlaylist | null> = await spotifyFetch(next);
    for (const p of page.items) {
      if (p && (p.owner?.id === profileId || p.collaborative)) {
        result.push({ id: p.id, name: p.name, trackCount: p.items?.total ?? p.tracks?.total });
      }
    }
    next = page.next;
  }
  return result;
}

export function parsePlaylistId(input: string): string | null {
  const text = input.trim();
  const match =
    text.match(/playlist[/:]([A-Za-z0-9]{10,})/) ??
    (/^[A-Za-z0-9]{22}$/.test(text) ? [text, text] : null);
  return match ? match[1] : null;
}

export async function getPlaylistInfo(id: string): Promise<PlaylistInfo> {
  try {
    const raw = await spotifyFetch<RawPlaylist>(`/playlists/${id}?fields=id,name`);
    return { id: raw.id, name: raw.name };
  } catch (e) {
    throw playlistError(e);
  }
}

function playlistError(e: unknown): Error {
  if (e instanceof SpotifyApiError && (e.status === 403 || e.status === 404)) {
    return new Error(i18n.t("errors.api.playlistUnreadable"));
  }
  return e instanceof Error ? e : new Error(String(e));
}

// --- Tracks ---

export interface RawTrack {
  type?: string;
  uri?: string;
  name?: string;
  is_playable?: boolean;
  is_local?: boolean;
  artists?: { name: string }[];
  album?: { release_date?: string };
  external_ids?: { isrc?: string };
}

export function yearFromReleaseDate(date: string | undefined): number | undefined {
  const year = Number(date?.slice(0, 4));
  return Number.isInteger(year) && year >= 1000 ? year : undefined;
}

export function trackToCandidate(track: RawTrack | null | undefined): Candidate | null {
  if (
    !track ||
    (track.type && track.type !== "track") ||
    track.is_local ||
    track.is_playable === false
  )
    return null;
  if (!track.uri?.startsWith("spotify:track:") || !track.name) return null;
  const artist = track.artists?.map((a) => a.name).join(", ") ?? "";
  const year = yearFromReleaseDate(track.album?.release_date);
  if (!artist || year === undefined) return null;
  return {
    key: candidateKey(track.name, artist),
    title: track.name,
    artist,
    uri: track.uri,
    year,
    isrc: track.external_ids?.isrc,
  };
}

interface RawPlaylistItem {
  item?: RawTrack | null;
  track?: RawTrack | null;
  is_local?: boolean;
}

export async function getPlaylistCandidates(
  id: string,
  onProgress?: (loaded: number, total: number) => void,
): Promise<Candidate[]> {
  const result: Candidate[] = [];
  let next: string | null = `/playlists/${id}/items?limit=50`;
  let loaded = 0;
  try {
    while (next) {
      const page: Page<RawPlaylistItem> = await spotifyFetch(next);
      for (const entry of page.items) {
        const candidate = trackToCandidate({
          ...(entry.item ?? entry.track),
          is_local: entry.is_local,
        });
        if (candidate) result.push(candidate);
      }
      loaded += page.items.length;
      onProgress?.(loaded, page.total);
      next = page.next;
    }
  } catch (e) {
    throw playlistError(e);
  }
  return result;
}

// --- Search (built-in hit list) ---

const UNWANTED = [
  "live",
  "karaoke",
  "tribute",
  "instrumental",
  "cover",
  "made famous",
  "originally performed",
  "remix",
];

function hasUnwantedWord(name: string, wanted: string): boolean {
  const n = name.toLowerCase();
  const w = wanted.toLowerCase();
  return UNWANTED.some((word) => new RegExp(`\\b${word}\\b`).test(n) && !w.includes(word));
}

/** Picks the original version from search results: title and artist match, excluding live/karaoke versions. */
export function pickBestMatch(results: RawTrack[], title: string, artist: string): RawTrack | null {
  const wantedTitle = normalizeText(title);
  const wantedArtist = normalizeText(artist.split(/,|\sfeat\.?\s/i)[0]);

  const usable = results.filter((t) => {
    if (!t.uri || !t.name || t.is_playable === false) return false;
    if (hasUnwantedWord(t.name, title)) return false;
    return (t.artists ?? []).some((a) => {
      const name = normalizeText(a.name);
      return name === wantedArtist || name.includes(wantedArtist) || wantedArtist.includes(name);
    });
  });
  const exact = usable.find((t) => normalizeText(t.name!) === wantedTitle);
  return exact ?? usable.find((t) => normalizeText(t.name!).includes(wantedTitle)) ?? null;
}

function searchableTitle(title: string): string {
  return title
    .replace(/\([^)]*\)/g, " ")
    .replace(/["]/g, "")
    .replace(/^\.+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function searchTrack(title: string, artist: string): Promise<SearchHit | null> {
  const cleanTitle = searchableTitle(title);
  const queries = [`track:${cleanTitle} artist:${artist}`, `${cleanTitle} ${artist}`];
  for (const q of queries) {
    const params = new URLSearchParams({ q, type: "track", limit: "10", market: "from_token" });
    const response = await spotifyFetch<{ tracks?: { items: RawTrack[] } }>(`/search?${params}`);
    const match = pickBestMatch(response.tracks?.items ?? [], title, artist);
    if (match) {
      return {
        uri: match.uri!,
        year: yearFromReleaseDate(match.album?.release_date),
        isrc: match.external_ids?.isrc,
      };
    }
  }
  return null;
}
