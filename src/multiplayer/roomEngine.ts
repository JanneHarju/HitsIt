import { toPublicGameView } from "../game/publicView";
import {
  activePlayer,
  canChallenge,
  createGame,
  currentChallengerId,
  gameReducer,
  type Action,
  type GameState,
} from "../game/reducer";
import type { GameSettings } from "../game/types";
import {
  generateToken,
  INITIAL_PLAYBACK,
  MAX_ROOM_PLAYERS,
  type ClientMessage,
  type CreateRoomRequest,
  type HostControlData,
  type LobbyPlayer,
  type PlaybackSnapshot,
  type RoomInfoResponse,
  type RoomRole,
  type RoomSnapshot,
} from "./protocol";

export interface StoredRoomState {
  roomCode: string;
  createdAt: number;
  status: "lobby" | "playing";
  mode: "spotify" | "demo";
  checkOriginalYear: boolean;
  settings: GameSettings;
  hostToken: string;
  hostName: string;
  hostParticipates: boolean;
  hostPlayerId: number | null;
  nextPlayerId: number;
  lobbyPlayers: LobbyPlayer[];
  /** Maps playerToken -> playerId */
  playerTokens: Record<string, number>;
  game: GameState | null;
  playback: PlaybackSnapshot;
}

export interface ViewerAuth {
  role: RoomRole;
  playerId: number | null;
}

export interface RoomPresence {
  hostConnected: boolean;
  connectedPlayerIds: Set<number>;
}

export interface HandleResult {
  state: StoredRoomState;
  broadcast: boolean;
  error?: { code: string; message: string };
  closedReason?: string;
}

export function createRoomState(
  roomCode: string,
  req: CreateRoomRequest,
): { state: StoredRoomState; hostToken: string; playerId: number | null } {
  const hostToken = generateToken();
  const hostName = req.hostName.trim() || "Host";
  const hostPlayerId = req.hostParticipates ? 1 : null;
  const lobbyPlayers: LobbyPlayer[] = req.hostParticipates
    ? [{ id: 1, name: hostName, isHost: true }]
    : [];

  return {
    hostToken,
    playerId: hostPlayerId,
    state: {
      roomCode,
      createdAt: Date.now(),
      status: "lobby",
      mode: req.mode,
      checkOriginalYear: req.checkOriginalYear,
      settings: { ...req.settings, sequentialChallenge: true, testMode: false },
      hostToken,
      hostName,
      hostParticipates: req.hostParticipates,
      hostPlayerId,
      nextPlayerId: req.hostParticipates ? 2 : 1,
      lobbyPlayers,
      playerTokens: {},
      game: null,
      playback: INITIAL_PLAYBACK,
    },
  };
}

export function getRoomInfo(state: StoredRoomState): RoomInfoResponse {
  return {
    roomCode: state.roomCode,
    status: state.status,
    mode: state.mode,
    playerCount:
      state.status === "playing" && state.game
        ? state.game.players.length
        : state.lobbyPlayers.length,
  };
}

export function authenticateViewer(
  state: StoredRoomState,
  role: RoomRole,
  token: string | null,
): ViewerAuth | null {
  if (role === "tv") {
    return { role: "tv", playerId: null };
  }
  if (role === "host") {
    if (!token || token !== state.hostToken) return null;
    return { role: "host", playerId: state.hostPlayerId };
  }
  if (role === "player") {
    if (!token) return null;
    const playerId = state.playerTokens[token];
    if (playerId === undefined) return null;
    const exists =
      state.status === "playing" && state.game
        ? state.game.players.some((p) => p.id === playerId)
        : state.lobbyPlayers.some((p) => p.id === playerId);
    if (!exists) return null;
    return { role: "player", playerId };
  }
  return null;
}

export function joinRoom(
  state: StoredRoomState,
  rawName: string,
):
  | { ok: true; state: StoredRoomState; playerId: number; token: string }
  | { ok: false; status: number; code: string; message: string } {
  if (state.status !== "lobby") {
    return {
      ok: false,
      status: 409,
      code: "GAME_ALREADY_STARTED",
      message: "Game has already started.",
    };
  }
  const name = rawName.trim();
  if (!name || name.length > 24) {
    return { ok: false, status: 400, code: "INVALID_NAME", message: "Invalid player name." };
  }
  if (state.lobbyPlayers.length >= MAX_ROOM_PLAYERS) {
    return { ok: false, status: 409, code: "ROOM_FULL", message: "Room is full." };
  }
  const taken = state.lobbyPlayers.some((p) => p.name.toLowerCase() === name.toLowerCase());
  if (taken) {
    return { ok: false, status: 409, code: "NAME_TAKEN", message: "Player name is already taken." };
  }

  const playerId = state.nextPlayerId;
  const token = generateToken();
  return {
    ok: true,
    playerId,
    token,
    state: {
      ...state,
      nextPlayerId: playerId + 1,
      lobbyPlayers: [...state.lobbyPlayers, { id: playerId, name, isHost: false }],
      playerTokens: { ...state.playerTokens, [token]: playerId },
    },
  };
}

function revokePlayerToken(
  playerTokens: Record<string, number>,
  playerId: number,
): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [tok, pid] of Object.entries(playerTokens)) {
    if (pid !== playerId) next[tok] = pid;
  }
  return next;
}

function fail(state: StoredRoomState, code: string, message: string): HandleResult {
  return { state, broadcast: false, error: { code, message } };
}

function handleGameAction(state: StoredRoomState, auth: ViewerAuth, action: Action): HandleResult {
  if (!state.game || state.status !== "playing") {
    return fail(state, "NOT_PLAYING", "Game is not running.");
  }
  if (auth.role === "tv") {
    return fail(state, "FORBIDDEN", "Spectators cannot perform game actions.");
  }

  const game = state.game;

  if (auth.role === "player") {
    const pid = auth.playerId;
    if (pid === null) return fail(state, "FORBIDDEN", "Unknown player.");

    switch (action.type) {
      case "SELECT_SLOT":
      case "LOCK_SLOT": {
        if (game.phase !== "placing" || activePlayer(game).id !== pid) {
          return fail(state, "NOT_YOUR_TURN", "It is not your turn.");
        }
        const nextGame = gameReducer(game, action);
        if (nextGame === game) return { state, broadcast: false };
        return { state: { ...state, game: nextGame }, broadcast: true };
      }
      case "SKIP_CARD": {
        if (game.phase !== "placing" || activePlayer(game).id !== pid) {
          return fail(state, "NOT_YOUR_TURN", "It is not your turn.");
        }
        const nextGame = gameReducer(game, action);
        if (nextGame === game) return { state, broadcast: false };
        return { state: { ...state, game: nextGame }, broadcast: true };
      }
      case "SET_CHALLENGE": {
        if (game.phase !== "challenge" || currentChallengerId(game) !== pid) {
          return fail(state, "NOT_YOUR_TURN", "It is not your turn to challenge.");
        }
        const nextGame = gameReducer(game, {
          type: "SET_CHALLENGE",
          playerId: pid,
          slot: action.slot,
        });
        if (nextGame === game) return { state, broadcast: false };
        return { state: { ...state, game: nextGame }, broadcast: true };
      }
      case "PASS_CHALLENGE": {
        if (game.phase !== "challenge" || currentChallengerId(game) !== pid) {
          return fail(state, "NOT_YOUR_TURN", "It is not your turn to challenge.");
        }
        const nextGame = gameReducer(game, { type: "PASS_CHALLENGE", playerId: pid });
        if (nextGame === game) return { state, broadcast: false };
        return { state: { ...state, game: nextGame }, broadcast: true };
      }
      default:
        return fail(state, "FORBIDDEN", "Only the host can perform this action.");
    }
  }

  // Host actions (host may also be an active/challenging player)
  const hostPid = state.hostPlayerId;
  switch (action.type) {
    case "SELECT_SLOT":
    case "LOCK_SLOT": {
      if (hostPid === null || game.phase !== "placing" || activePlayer(game).id !== hostPid) {
        return fail(state, "NOT_YOUR_TURN", "It is not the host player's turn.");
      }
      const nextGame = gameReducer(game, action);
      return nextGame === game
        ? { state, broadcast: false }
        : { state: { ...state, game: nextGame }, broadcast: true };
    }
    case "SET_CHALLENGE": {
      if (hostPid === null || game.phase !== "challenge" || currentChallengerId(game) !== hostPid) {
        return fail(state, "NOT_YOUR_TURN", "It is not the host player's turn to challenge.");
      }
      const nextGame = gameReducer(game, {
        type: "SET_CHALLENGE",
        playerId: hostPid,
        slot: action.slot,
      });
      return nextGame === game
        ? { state, broadcast: false }
        : { state: { ...state, game: nextGame }, broadcast: true };
    }
    case "PASS_CHALLENGE": {
      if (hostPid === null || game.phase !== "challenge" || currentChallengerId(game) !== hostPid) {
        return fail(state, "NOT_YOUR_TURN", "It is not the host player's turn to challenge.");
      }
      const nextGame = gameReducer(game, { type: "PASS_CHALLENGE", playerId: hostPid });
      return nextGame === game
        ? { state, broadcast: false }
        : { state: { ...state, game: nextGame }, broadcast: true };
    }
    case "SKIP_CARD": {
      if (game.phase !== "placing" || activePlayer(game).tokens < 1) {
        return { state, broadcast: false };
      }
      // Allowed by active player (if host) or host control
      const nextGame = gameReducer(game, action);
      return nextGame === game
        ? { state, broadcast: false }
        : { state: { ...state, game: nextGame }, broadcast: true };
    }
    case "BEGIN_ROUND":
    case "REDRAW":
    case "SKIP_CHALLENGER":
    case "REVEAL":
    case "TOGGLE_GUESS":
    case "SET_YEAR":
    case "ADVANCE": {
      const nextGame = gameReducer(game, action);
      return nextGame === game
        ? { state, broadcast: false }
        : { state: { ...state, game: nextGame }, broadcast: true };
    }
    case "REMOVE_PLAYER": {
      const nextGame = gameReducer(game, action);
      if (nextGame === game) return { state, broadcast: false };
      const isHostPlayer = action.playerId === state.hostPlayerId;
      return {
        state: {
          ...state,
          game: nextGame,
          lobbyPlayers: state.lobbyPlayers.filter((p) => p.id !== action.playerId),
          playerTokens: revokePlayerToken(state.playerTokens, action.playerId),
          hostPlayerId: isHostPlayer ? null : state.hostPlayerId,
          hostParticipates: isHostPlayer ? false : state.hostParticipates,
        },
        broadcast: true,
      };
    }
    default:
      return fail(state, "INVALID_ACTION", "Action is not allowed here.");
  }
}

export function handleRoomMessage(
  state: StoredRoomState,
  auth: ViewerAuth,
  msg: ClientMessage,
): HandleResult {
  if (msg.type === "PING") {
    return { state, broadcast: false };
  }
  if (msg.type === "GAME_ACTION") {
    return handleGameAction(state, auth, msg.action);
  }
  if (auth.role !== "host") {
    return fail(state, "FORBIDDEN", "Only the host can perform this action.");
  }

  switch (msg.type) {
    case "SET_HOST_PARTICIPATION": {
      if (state.status !== "lobby") {
        return fail(state, "ALREADY_STARTED", "Cannot change host participation during a game.");
      }
      const nextName = (msg.name ?? state.hostName).trim() || "Host";
      if (nextName.length > 24) {
        return fail(state, "INVALID_NAME", "Invalid host name.");
      }
      if (!msg.participates) {
        if (!state.hostParticipates && state.hostPlayerId === null) {
          return {
            state: { ...state, hostName: nextName },
            broadcast: state.hostName !== nextName,
          };
        }
        return {
          state: {
            ...state,
            hostName: nextName,
            hostParticipates: false,
            hostPlayerId: null,
            lobbyPlayers: state.lobbyPlayers.filter((p) => p.id !== state.hostPlayerId),
          },
          broadcast: true,
        };
      }

      // Host wants to participate
      const duplicate = state.lobbyPlayers.some(
        (p) => p.id !== state.hostPlayerId && p.name.toLowerCase() === nextName.toLowerCase(),
      );
      if (duplicate) {
        return fail(state, "NAME_TAKEN", "Player name is already taken.");
      }

      if (state.hostPlayerId !== null) {
        return {
          state: {
            ...state,
            hostName: nextName,
            lobbyPlayers: state.lobbyPlayers.map((p) =>
              p.id === state.hostPlayerId ? { ...p, name: nextName } : p,
            ),
          },
          broadcast: true,
        };
      }

      if (state.lobbyPlayers.length >= MAX_ROOM_PLAYERS) {
        return fail(state, "ROOM_FULL", "Room is full.");
      }
      const id = state.nextPlayerId;
      return {
        state: {
          ...state,
          hostName: nextName,
          hostParticipates: true,
          hostPlayerId: id,
          nextPlayerId: id + 1,
          lobbyPlayers: [{ id, name: nextName, isHost: true }, ...state.lobbyPlayers],
        },
        broadcast: true,
      };
    }

    case "REMOVE_LOBBY_PLAYER": {
      if (state.status !== "lobby") {
        return fail(state, "ALREADY_STARTED", "Use REMOVE_PLAYER during a game.");
      }
      if (msg.playerId === state.hostPlayerId) {
        return {
          state: {
            ...state,
            hostParticipates: false,
            hostPlayerId: null,
            lobbyPlayers: state.lobbyPlayers.filter((p) => p.id !== msg.playerId),
          },
          broadcast: true,
        };
      }
      const exists = state.lobbyPlayers.some((p) => p.id === msg.playerId);
      if (!exists) return { state, broadcast: false };
      return {
        state: {
          ...state,
          lobbyPlayers: state.lobbyPlayers.filter((p) => p.id !== msg.playerId),
          playerTokens: revokePlayerToken(state.playerTokens, msg.playerId),
        },
        broadcast: true,
      };
    }

    case "START_GAME": {
      if (state.status !== "lobby") {
        return fail(state, "ALREADY_STARTED", "Game already started.");
      }
      if (state.lobbyPlayers.length < 2) {
        return fail(state, "TOO_FEW_PLAYERS", "At least 2 players are required.");
      }
      if (msg.startCards.length < state.lobbyPlayers.length || msg.deck.length < 1) {
        return fail(state, "INVALID_DECK", "Deck or starting cards missing.");
      }

      const nextSettings: GameSettings = {
        ...(msg.settings ?? state.settings),
        sequentialChallenge: true,
        testMode: false,
      };
      const baseGame = createGame(
        state.lobbyPlayers.map((p) => p.name),
        nextSettings,
        msg.deck,
        msg.startCards,
      );
      // Preserve lobby player IDs so player tokens and hostPlayerId remain aligned.
      const game: GameState = {
        ...baseGame,
        players: baseGame.players.map((p, index) => ({
          ...p,
          id: state.lobbyPlayers[index].id,
        })),
      };
      return {
        state: {
          ...state,
          status: "playing",
          settings: nextSettings,
          game,
        },
        broadcast: true,
      };
    }

    case "CARD_DRAWN": {
      if (!state.game || state.game.phase !== "loading") {
        return { state, broadcast: false };
      }
      const consumed = Math.max(1, Math.min(state.game.deck.length, msg.consumed));
      const remainingDeck = state.game.deck.slice(consumed);
      const nextGame = gameReducer(state.game, {
        type: "CARD_DRAWN",
        card: msg.card,
        deck: remainingDeck,
      });
      return { state: { ...state, game: nextGame }, broadcast: true };
    }

    case "DECK_EMPTY": {
      if (!state.game) return { state, broadcast: false };
      const nextGame = gameReducer(state.game, { type: "DECK_EMPTY" });
      return { state: { ...state, game: nextGame }, broadcast: true };
    }

    case "PLAYBACK_STATE": {
      return {
        state: { ...state, playback: msg.playback },
        broadcast: true,
      };
    }

    case "RETURN_TO_LOBBY": {
      return {
        state: {
          ...state,
          status: "lobby",
          game: null,
          playback: { ...state.playback, playing: false, progress: null },
        },
        broadcast: true,
      };
    }

    case "CLOSE_ROOM": {
      return {
        state,
        broadcast: false,
        closedReason: "HOST_CLOSED",
      };
    }

    default:
      return fail(state, "UNKNOWN_MESSAGE", "Unknown message type.");
  }
}

export function buildRoomSnapshot(
  state: StoredRoomState,
  auth: ViewerAuth,
  presence: RoomPresence,
): RoomSnapshot {
  const lobbyPlayers = state.lobbyPlayers.map((p) => ({
    ...p,
    connected: p.isHost ? presence.hostConnected : presence.connectedPlayerIds.has(p.id),
  }));

  let hostControl: HostControlData | undefined;
  if (auth.role === "host" && state.status === "playing" && state.game) {
    hostControl = {};
    if (state.game.phase === "loading") {
      hostControl.drawBatch = state.game.deck;
    } else if (state.game.phase === "placing") {
      hostControl.prefetchCandidate = state.game.deck[0] ?? null;
      hostControl.playUri = state.game.turn?.card.uri ?? null;
    } else if (state.game.phase === "challenge") {
      hostControl.playUri = state.game.turn?.card.uri ?? null;
    }
  }

  return {
    roomCode: state.roomCode,
    status: state.status,
    mode: state.mode,
    checkOriginalYear: state.checkOriginalYear,
    settings: state.settings,
    lobbyPlayers,
    hostParticipates: state.hostParticipates,
    hostPlayerId: state.hostPlayerId,
    hostConnected: presence.hostConnected,
    connectedPlayerIds: Array.from(presence.connectedPlayerIds),
    game: state.game ? toPublicGameView(state.game) : null,
    playback: state.playback,
    viewer: {
      role: auth.role,
      playerId: auth.role === "host" ? state.hostPlayerId : auth.playerId,
    },
    ...(hostControl ? { hostControl } : {}),
  };
}

export { canChallenge };
