import { toPublicGameView, type PublicGameView } from "../game/publicView";
import type { Action } from "../game/reducer";
import type { Candidate, Card, GameSettings } from "../game/types";

/** Alphabet without ambiguous characters (0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const ROOM_CODE_LENGTH = 6;
export const MAX_ROOM_PLAYERS = 10;

export function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "");
}

export function isValidRoomCode(code: string): boolean {
  return /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/.test(code);
}

export function generateRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

export function generateToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export type RoomRole = "host" | "player" | "tv";

export interface LobbyPlayer {
  id: number;
  name: string;
  isHost: boolean;
}

export interface PlaybackProgressSnapshot {
  positionMs: number;
  durationMs: number;
  playing: boolean;
  at: number;
}

export interface PlaybackSnapshot {
  status: "off" | "connecting" | "ready" | "error";
  playing: boolean;
  outputName: string | null;
  progress: PlaybackProgressSnapshot | null;
}

export const INITIAL_PLAYBACK: PlaybackSnapshot = {
  status: "off",
  playing: false,
  outputName: null,
  progress: null,
};

export interface HostControlData {
  drawBatch?: Candidate[];
  prefetchCandidate?: Candidate | null;
  playUri?: string | null;
}

export interface RoomSnapshot {
  roomCode: string;
  status: "lobby" | "playing";
  mode: "spotify" | "demo";
  checkOriginalYear: boolean;
  settings: GameSettings;
  lobbyPlayers: (LobbyPlayer & { connected: boolean })[];
  hostParticipates: boolean;
  hostPlayerId: number | null;
  hostConnected: boolean;
  connectedPlayerIds: number[];
  game: PublicGameView | null;
  playback: PlaybackSnapshot;
  viewer: {
    role: RoomRole;
    playerId: number | null;
  };
  /** Only populated for the authenticated host connection. */
  hostControl?: HostControlData;
}

export interface CreateRoomRequest {
  hostName: string;
  hostParticipates: boolean;
  mode: "spotify" | "demo";
  checkOriginalYear: boolean;
  settings: GameSettings;
}

export interface CreateRoomResponse {
  roomCode: string;
  hostToken: string;
  playerId: number | null;
}

export interface RoomInfoResponse {
  roomCode: string;
  status: "lobby" | "playing";
  mode: "spotify" | "demo";
  playerCount: number;
}

export interface JoinRoomRequest {
  name: string;
}

export interface JoinRoomResponse {
  roomCode: string;
  role: "player";
  playerId: number;
  token: string;
}

export type ClientMessage =
  | { type: "SET_HOST_PARTICIPATION"; participates: boolean; name?: string }
  | { type: "REMOVE_LOBBY_PLAYER"; playerId: number }
  | { type: "START_GAME"; deck: Candidate[]; startCards: Card[]; settings?: GameSettings }
  | { type: "RETURN_TO_LOBBY" }
  | { type: "CLOSE_ROOM" }
  | { type: "CARD_DRAWN"; card: Card; consumed: number }
  | { type: "DECK_EMPTY" }
  | { type: "PLAYBACK_STATE"; playback: PlaybackSnapshot }
  | { type: "GAME_ACTION"; action: Action }
  | { type: "PING" };

export type ServerMessage =
  | { type: "STATE"; snapshot: RoomSnapshot }
  | { type: "ERROR"; code: string; message: string }
  | { type: "ROOM_CLOSED"; reason: string }
  | { type: "PONG" };

export { toPublicGameView, type PublicGameView };
