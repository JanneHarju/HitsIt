import { normalizeRoomCode } from "./protocol";

export interface RoomCredentials {
  role: "host" | "player";
  playerId: number | null;
  token: string;
}

const ROOM_KEY_PREFIX = "hitsIt.room.";
const PLAYER_NAME_KEY = "hitsIt.playerName";
const MUTE_CHIME_KEY = "hitsIt.muteChime";
const LAST_ROOM_KEY = "hitsIt.lastRoom";

export function roomStorageKey(roomCode: string): string {
  return `${ROOM_KEY_PREFIX}${normalizeRoomCode(roomCode)}`;
}

export function loadRoomCredentials(roomCode: string): RoomCredentials | null {
  try {
    const raw = localStorage.getItem(roomStorageKey(roomCode));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RoomCredentials>;
    if (
      (parsed.role !== "host" && parsed.role !== "player") ||
      typeof parsed.token !== "string" ||
      !parsed.token
    ) {
      return null;
    }
    return {
      role: parsed.role,
      playerId: typeof parsed.playerId === "number" ? parsed.playerId : null,
      token: parsed.token,
    };
  } catch {
    return null;
  }
}

export function saveRoomCredentials(roomCode: string, creds: RoomCredentials | null): void {
  try {
    const key = roomStorageKey(roomCode);
    if (creds) {
      localStorage.setItem(key, JSON.stringify(creds));
      localStorage.setItem(LAST_ROOM_KEY, normalizeRoomCode(roomCode));
    } else {
      localStorage.removeItem(key);
      if (localStorage.getItem(LAST_ROOM_KEY) === normalizeRoomCode(roomCode)) {
        localStorage.removeItem(LAST_ROOM_KEY);
      }
    }
  } catch {
    // Ignore storage quota/privacy errors.
  }
}

export function loadLastRoom(): { code: string; creds: RoomCredentials } | null {
  try {
    const code = localStorage.getItem(LAST_ROOM_KEY);
    if (!code) return null;
    const creds = loadRoomCredentials(code);
    if (!creds) return null;
    return { code, creds };
  } catch {
    return null;
  }
}

export function loadSavedPlayerName(): string {
  try {
    return localStorage.getItem(PLAYER_NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function savePlayerName(name: string): void {
  try {
    localStorage.setItem(PLAYER_NAME_KEY, name.trim());
  } catch {
    // Ignore.
  }
}

export function loadChimeMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_CHIME_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveChimeMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_CHIME_KEY, muted ? "1" : "0");
  } catch {
    // Ignore.
  }
}
