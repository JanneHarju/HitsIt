import type { CardResolver } from "./game/deck";
import { STATE_VERSION, type GameState } from "./game/reducer";
import { createCardResolver } from "./game/resolver";
import i18n from "./i18n";
import { firstReleaseYear } from "./spotify/musicbrainz";
import { searchTrack, type DevicePreference } from "./spotify/api";

/** spotify = real game with Spotify playback, demo = silent test mode (built-in base lists only). */
export type Mode = "spotify" | "demo";

export interface Session {
  mode: Mode;
  checkOriginalYear: boolean;
  state: GameState;
}

/**
 * displayOnly: starter cards are not played, so there is no need to look up a Spotify URI for them.
 */
export function createSessionResolver(
  mode: Mode,
  checkOriginalYear: boolean,
  displayOnly = false,
): CardResolver {
  if (mode === "demo") return createCardResolver({});
  return createCardResolver({
    search: displayOnly ? undefined : searchTrack,
    firstYear: checkOriginalYear ? firstReleaseYear : undefined,
  });
}

// --- Storage (localStorage) ---

export interface PlaylistRef {
  id: string;
  name: string;
  trackCount?: number;
}

export interface Settings {
  clientId: string;
  mode: Mode;
  playerNames: string[];
  targetCards: number;
  startTokens: number;
  finishRound: boolean;
  checkOriginalYear: boolean;
  /** Selected built-in base lists (see game/catalog). */
  baseListIds: string[];
  selectedPlaylistIds: string[];
  extraPlaylists: PlaylistRef[];
}

export const defaultPlayerNames = (): string[] =>
  [1, 2].map((n) => i18n.t("setup.players.defaultName", { n }));

export const DEFAULT_SETTINGS: Settings = {
  clientId: "",
  mode: "spotify",
  playerNames: defaultPlayerNames(),
  targetCards: 10,
  startTokens: 2,
  finishRound: true,
  checkOriginalYear: true,
  baseListIds: ["mixed"],
  selectedPlaylistIds: [],
  extraPlaylists: [],
};

const SETTINGS_KEY = "hitsIt.settings";
const GAME_KEY = "hitsIt.game";
const OUTPUT_KEY = "hitsIt.outputDevice";

export function loadSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
    // The previous "built-in list" option was replaced by selecting base lists.
    if (stored.baseListIds === undefined && stored.useBuiltin === false) stored.baseListIds = [];
    return { ...DEFAULT_SETTINGS, playerNames: defaultPlayerNames(), ...stored };
  } catch {
    return { ...DEFAULT_SETTINGS, playerNames: defaultPlayerNames() };
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

/** True when player/Spotify setup still needs attention before starting a game. */
export function needsInitialSettings(
  settings: Settings,
  loggedIn: boolean,
  authError?: string,
): boolean {
  if (authError) return true;
  if (settings.mode === "spotify") return !settings.clientId.trim() || !loggedIn;
  return false;
}

// Playback device is a machine-specific choice, so it is stored separately from game settings.
export function loadOutputDevice(): DevicePreference | null {
  try {
    const value = JSON.parse(localStorage.getItem(OUTPUT_KEY) ?? "null");
    return typeof value?.name === "string" && typeof value?.type === "string"
      ? { name: value.name, type: value.type }
      : null;
  } catch {
    return null;
  }
}

export function saveOutputDevice(preference: DevicePreference | null): void {
  try {
    if (preference) localStorage.setItem(OUTPUT_KEY, JSON.stringify(preference));
    else localStorage.removeItem(OUTPUT_KEY);
  } catch {
    // Selection only lasts for the current session.
  }
}

export function loadSession(): Session | null {
  try {
    const session: Session | null = JSON.parse(localStorage.getItem(GAME_KEY) ?? "null");
    if (!session || session.state?.version !== STATE_VERSION || session.state.phase === "finished")
      return null;
    return session;
  } catch {
    return null;
  }
}

/** True when a saved session can be resumed with the current Spotify login state. */
export function canResumeSession(session: Session | null, loggedIn: boolean): session is Session {
  if (!session) return false;
  return session.mode !== "spotify" || loggedIn;
}

export function saveSession(session: Session | null): void {
  try {
    if (session && session.state.phase !== "finished")
      localStorage.setItem(GAME_KEY, JSON.stringify(session));
    else localStorage.removeItem(GAME_KEY);
  } catch {
    // Saving is just a safety net; the game continues without it.
  }
}
