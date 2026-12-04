import type { CardResolver } from './game/deck';
import { STATE_VERSION, type GameState } from './game/reducer';
import { createCardResolver } from './game/resolver';
import i18n from './i18n';
import { firstReleaseYear } from './spotify/musicbrainz';
import { searchTrack, type DevicePreference } from './spotify/api';

/** spotify = oikea peli Spotify-soitolla, demo = testitila ilman ääntä (vain pohjalistojen kappaleet). */
export type Mode = 'spotify' | 'demo';

export interface Session {
  mode: Mode;
  checkOriginalYear: boolean;
  state: GameState;
}

/**
 * displayOnly: aloituskortteja ei soiteta, joten niille ei tarvitse hakea Spotify-URI:a.
 */
export function createSessionResolver(mode: Mode, checkOriginalYear: boolean, displayOnly = false): CardResolver {
  if (mode === 'demo') return createCardResolver({});
  return createCardResolver({
    search: displayOnly ? undefined : searchTrack,
    firstYear: checkOriginalYear ? firstReleaseYear : undefined,
  });
}

// --- Tallennus (localStorage) ---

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
  /** Valitut sisäänrakennetut pohjalistat (katso game/catalog). */
  baseListIds: string[];
  selectedPlaylistIds: string[];
  extraPlaylists: PlaylistRef[];
}

export const defaultPlayerNames = (): string[] => [1, 2].map((n) => i18n.t('setup.players.defaultName', { n }));

export const DEFAULT_SETTINGS: Settings = {
  clientId: '',
  mode: 'spotify',
  playerNames: defaultPlayerNames(),
  targetCards: 10,
  startTokens: 2,
  finishRound: true,
  checkOriginalYear: true,
  baseListIds: ['mixed'],
  selectedPlaylistIds: [],
  extraPlaylists: [],
};

const SETTINGS_KEY = 'hitsIt.settings';
const GAME_KEY = 'hitsIt.game';
const OUTPUT_KEY = 'hitsIt.outputDevice';

export function loadSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
    // Aiempi "sisäänrakennettu lista" -valinta korvautui pohjalistojen valinnalla.
    if (stored.baseListIds === undefined && stored.useBuiltin === false) stored.baseListIds = [];
    return { ...DEFAULT_SETTINGS, playerNames: defaultPlayerNames(), ...stored };
  } catch {
    return { ...DEFAULT_SETTINGS, playerNames: defaultPlayerNames() };
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// Soittolaite on konekohtainen valinta, joten se tallennetaan erillään pelin asetuksista.
export function loadOutputDevice(): DevicePreference | null {
  try {
    const value = JSON.parse(localStorage.getItem(OUTPUT_KEY) ?? 'null');
    return typeof value?.name === 'string' && typeof value?.type === 'string' ? { name: value.name, type: value.type } : null;
  } catch {
    return null;
  }
}

export function saveOutputDevice(preference: DevicePreference | null): void {
  try {
    if (preference) localStorage.setItem(OUTPUT_KEY, JSON.stringify(preference));
    else localStorage.removeItem(OUTPUT_KEY);
  } catch {
    // Valinta jää vain tämän istunnon ajaksi.
  }
}

export function loadSession(): Session | null {
  try {
    const session: Session | null = JSON.parse(localStorage.getItem(GAME_KEY) ?? 'null');
    if (!session || session.state?.version !== STATE_VERSION || session.state.phase === 'finished') return null;
    return session;
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null): void {
  try {
    if (session && session.state.phase !== 'finished') localStorage.setItem(GAME_KEY, JSON.stringify(session));
    else localStorage.removeItem(GAME_KEY);
  } catch {
    // Tallennus on vain turvaverkko; peli jatkuu ilman sitä.
  }
}
