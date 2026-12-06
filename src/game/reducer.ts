import { insertSorted, isSlotCorrect } from "./rules";
import {
  MAX_TOKENS,
  MIN_YEAR,
  type Candidate,
  type Card,
  type GameSettings,
  type Player,
} from "./types";

export type Phase =
  | "ready" // game created, waiting for the first turn to start
  | "loading" // fetching a card for the active player
  | "placing" // active player is choosing a slot
  | "challenge" // others can challenge with a token
  | "reveal" // answer revealed
  | "standings" // round standings
  | "finished";

export interface Challenge {
  playerId: number;
  slot: number;
}

export interface Turn {
  card: Card;
  slot: number | null;
  challenges: Challenge[];
  /** Remaining eligible challengers in turn order (used in sequential multiplayer mode). */
  challengeQueue: number[];
  titleOk: boolean;
  artistOk: boolean;
  yearOverride?: number;
}

export interface TurnResult {
  round: number;
  playerId: number;
  card: Card;
  activeCorrect: boolean;
  winnerId: number | null;
  tokenEarned: boolean;
  pebbleEarned: boolean;
}

export interface GameState {
  version: number;
  settings: GameSettings;
  players: Player[];
  deck: Candidate[];
  phase: Phase;
  round: number;
  turnIndex: number;
  turn: Turn | null;
  results: TurnResult[];
  winners: number[];
}

export const STATE_VERSION = 2;

export type Action =
  | {
      type: "START_GAME";
      names: string[];
      settings: GameSettings;
      deck: Candidate[];
      startCards: Card[];
    }
  | { type: "BEGIN_ROUND" }
  | { type: "CARD_DRAWN"; card: Card; deck: Candidate[] }
  | { type: "DECK_EMPTY" }
  | { type: "SELECT_SLOT"; slot: number }
  | { type: "LOCK_SLOT" }
  | { type: "UNLOCK_SLOT" }
  | { type: "SKIP_CARD" }
  | { type: "REDRAW" }
  | { type: "SET_CHALLENGE"; playerId: number; slot: number }
  | { type: "CLEAR_CHALLENGE"; playerId: number }
  | { type: "PASS_CHALLENGE"; playerId: number }
  | { type: "SKIP_CHALLENGER" }
  | { type: "REVEAL" }
  | { type: "TOGGLE_GUESS"; field: "title" | "artist" }
  | { type: "SET_YEAR"; year: number | undefined }
  | { type: "REMOVE_PLAYER"; playerId: number }
  | { type: "ADVANCE" };

export interface Outcome {
  year: number;
  activeCorrect: boolean;
  challengeResults: { playerId: number; slot: number; correct: boolean }[];
  winnerId: number | null;
  tokenEarned: boolean;
  pebbleEarned: boolean;
}

export interface GameStateLike {
  settings: GameSettings;
  players: Player[];
  phase: Phase;
  round: number;
  turnIndex: number;
  turn: {
    card: Card | null;
    slot: number | null;
    challenges: Challenge[];
    challengeQueue: number[];
    titleOk: boolean;
    artistOk: boolean;
    yearOverride?: number;
  } | null;
}

export function activePlayer(state: Pick<GameStateLike, "players" | "turnIndex">): Player {
  return state.players[state.turnIndex];
}

export function canChallenge(
  state: Pick<GameStateLike, "players" | "turnIndex">,
  playerId: number,
): boolean {
  const player = state.players.find((p) => p.id === playerId);
  return !!player && player.id !== activePlayer(state).id && player.tokens > 0;
}

export function currentChallengerId(state: GameStateLike): number | null {
  if (state.phase !== "challenge" || !state.turn || !state.settings.sequentialChallenge) {
    return null;
  }
  return state.turn.challengeQueue[0] ?? null;
}

function buildChallengeQueue(state: GameState): number[] {
  const n = state.players.length;
  const queue: number[] = [];
  for (let offset = 1; offset < n; offset++) {
    const candidate = state.players[(state.turnIndex + offset) % n];
    if (canChallenge(state, candidate.id)) {
      queue.push(candidate.id);
    }
  }
  return queue;
}

/** Challengers are ordered by turn order after the active player; the first correct guess wins the card. */
export function computeOutcome(state: GameStateLike): Outcome | null {
  const turn = state.turn;
  if (!turn || turn.slot === null || !turn.card) return null;
  const active = activePlayer(state);
  const year = turn.yearOverride ?? turn.card.year;
  const n = state.players.length;
  const distance = (playerId: number) =>
    (state.players.findIndex((p) => p.id === playerId) - state.turnIndex + n) % n;

  const activeCorrect = isSlotCorrect(active.timeline, turn.slot, year);
  const challengeResults = [...turn.challenges]
    .sort((a, b) => distance(a.playerId) - distance(b.playerId))
    .map((c) => ({ ...c, correct: isSlotCorrect(active.timeline, c.slot, year) }));
  const winnerId = activeCorrect
    ? active.id
    : (challengeResults.find((c) => c.correct)?.playerId ?? null);

  return {
    year,
    activeCorrect,
    challengeResults,
    winnerId,
    tokenEarned: turn.titleOk && turn.artistOk,
    pebbleEarned: turn.titleOk !== turn.artistOk,
  };
}

export function leaders(players: Player[]): number[] {
  const bestCards = Math.max(...players.map((p) => p.timeline.length));
  const topCards = players.filter((p) => p.timeline.length === bestCards);
  if (topCards.length <= 1) return topCards.map((p) => p.id);

  const bestTokens = Math.max(...topCards.map((p) => p.tokens));
  const topTokens = topCards.filter((p) => p.tokens === bestTokens);
  if (topTokens.length <= 1) return topTokens.map((p) => p.id);

  const bestPebbles = Math.max(...topTokens.map((p) => p.pebbles ?? 0));
  return topTokens.filter((p) => (p.pebbles ?? 0) === bestPebbles).map((p) => p.id);
}

/** Reports whether a single winner emerged by breaking a card-count tie via stones or pebbles. */
export function tiebreakerReason(
  players: Player[],
  winners: number[],
): "tokens" | "pebbles" | null {
  if (winners.length !== 1) return null;
  const bestCards = Math.max(...players.map((p) => p.timeline.length));
  const topCards = players.filter((p) => p.timeline.length === bestCards);
  if (topCards.length <= 1) return null;
  const bestTokens = Math.max(...topCards.map((p) => p.tokens));
  const topTokens = topCards.filter((p) => p.tokens === bestTokens);
  return topTokens.length <= 1 ? "tokens" : "pebbles";
}

function toReveal(state: GameState): GameState {
  if (!state.turn) return state;
  const paying = new Set(state.turn.challenges.map((c) => c.playerId));
  return {
    ...state,
    phase: "reveal",
    turn: { ...state.turn, challengeQueue: [] },
    players: state.players.map((p) => (paying.has(p.id) ? { ...p, tokens: p.tokens - 1 } : p)),
  };
}

function advance(state: GameState): GameState {
  const outcome = computeOutcome(state);
  if (state.phase !== "reveal" || !state.turn || !outcome) return state;

  const active = activePlayer(state);
  const card: Card = { ...state.turn.card, year: outcome.year };
  const players = state.players.map((p) => {
    let { timeline, tokens, pebbles = 0 } = p;
    if (p.id === outcome.winnerId) timeline = insertSorted(timeline, card);
    if (p.id === active.id && outcome.tokenEarned) tokens = Math.min(MAX_TOKENS, tokens + 1);
    if (p.id === active.id && outcome.pebbleEarned) pebbles += 1;
    return { ...p, timeline, tokens, pebbles };
  });
  const results: TurnResult[] = [
    ...state.results,
    {
      round: state.round,
      playerId: active.id,
      card,
      activeCorrect: outcome.activeCorrect,
      winnerId: outcome.winnerId,
      tokenEarned: outcome.tokenEarned,
      pebbleEarned: outcome.pebbleEarned,
    },
  ];
  const next = { ...state, players, results, turn: null };

  const roundEnds = state.turnIndex === players.length - 1;
  const reached = players.some((p) => p.timeline.length >= state.settings.targetCards);
  if (reached && (!state.settings.finishRound || roundEnds)) {
    return { ...next, phase: "finished", winners: leaders(players) };
  }
  if (roundEnds) return { ...next, phase: "standings", turnIndex: 0 };
  return { ...next, phase: "loading", turnIndex: state.turnIndex + 1 };
}

/** Removes a player mid-game; the last remaining player wins. */
function removePlayer(state: GameState, playerId: number): GameState {
  const index = state.players.findIndex((p) => p.id === playerId);
  if (index < 0 || state.players.length < 2 || state.phase === "finished") return state;

  const players = state.players.filter((p) => p.id !== playerId);
  if (players.length === 1) {
    return {
      ...state,
      players,
      phase: "finished",
      turn: null,
      turnIndex: 0,
      winners: [players[0].id],
    };
  }

  if (index !== state.turnIndex) {
    const challengeQueue = state.turn
      ? state.turn.challengeQueue.filter((id) => id !== playerId)
      : [];
    const turn = state.turn && {
      ...state.turn,
      challenges: state.turn.challenges.filter((c) => c.playerId !== playerId),
      challengeQueue,
    };
    const next: GameState = {
      ...state,
      players,
      turn,
      turnIndex: index < state.turnIndex ? state.turnIndex - 1 : state.turnIndex,
    };
    if (
      state.phase === "challenge" &&
      state.settings.sequentialChallenge &&
      challengeQueue.length === 0
    ) {
      return toReveal(next);
    }
    return next;
  }

  // Active player leaves: the in-progress turn is discarded and the turn moves to the next player.
  const refunded = new Set(
    state.phase === "reveal" ? state.turn?.challenges.map((c) => c.playerId) : [],
  );
  const next: GameState = {
    ...state,
    turn: null,
    players: players.map((p) =>
      refunded.has(p.id) ? { ...p, tokens: Math.min(MAX_TOKENS, p.tokens + 1) } : p,
    ),
  };

  // In waiting states the turn nominally belongs to the first player, and when they leave the next takes their place.
  if (state.phase === "ready" || state.phase === "standings") return next;
  if (state.turnIndex < players.length) return { ...next, phase: "loading" };

  const reached = players.some((p) => p.timeline.length >= state.settings.targetCards);
  if (reached && state.settings.finishRound) {
    return { ...next, phase: "finished", turnIndex: 0, winners: leaders(players) };
  }
  return { ...next, phase: "standings", turnIndex: 0 };
}

// TEMP: remove
const TEMP_TEST_CARDS = (
  [
    ["Yesterday", "The Beatles", 1965],
    ["Rocket Man", "Elton John", 1972],
    ["Bohemian Rhapsody", "Queen", 1975],
    ["Billie Jean", "Michael Jackson", 1983],
    ["Sweet Child O' Mine", "Guns N' Roses", 1987],
    ["Smells Like Teen Spirit", "Nirvana", 1991],
    ["Wannabe", "Spice Girls", 1996],
    ["In the End", "Linkin Park", 2001],
    ["Viva la Vida", "Coldplay", 2008],
    ["Hello", "Adele", 2015],
  ] as const
).map(([title, artist, year], i) => ({ key: `temp-${i}`, title, artist, year }));

export function createGame(
  names: string[],
  settings: GameSettings,
  deck: Candidate[],
  startCards: Card[],
): GameState {
  return {
    version: STATE_VERSION,
    settings,
    players: names.map((name, id) => ({
      id,
      name: name.trim(),
      tokens: settings.startTokens,
      pebbles: 0,
      timeline: id === 0 && settings.testMode ? TEMP_TEST_CARDS : [startCards[id]], // TEMP
    })),
    deck,
    phase: "ready",
    round: 1,
    turnIndex: 0,
    turn: null,
    results: [],
    winners: [],
  };
}

export function gameReducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case "START_GAME":
      return createGame(action.names, action.settings, action.deck, action.startCards);

    case "BEGIN_ROUND":
      if (state.phase === "ready") return { ...state, phase: "loading" };
      if (state.phase === "standings")
        return { ...state, phase: "loading", round: state.round + 1 };
      return state;

    case "CARD_DRAWN":
      if (state.phase !== "loading") return state;
      return {
        ...state,
        phase: "placing",
        deck: action.deck,
        turn: {
          card: action.card,
          slot: null,
          challenges: [],
          challengeQueue: [],
          titleOk: false,
          artistOk: false,
        },
      };

    case "DECK_EMPTY":
      if (state.phase === "finished") return state;
      return { ...state, phase: "finished", turn: null, winners: leaders(state.players) };

    case "SELECT_SLOT": {
      if (state.phase !== "placing" || !state.turn) return state;
      const max = activePlayer(state).timeline.length;
      if (action.slot < 0 || action.slot > max) return state;
      return { ...state, turn: { ...state.turn, slot: action.slot } };
    }

    case "LOCK_SLOT": {
      if (state.phase !== "placing" || !state.turn || state.turn.slot === null) return state;
      const challengeQueue = buildChallengeQueue(state);
      return challengeQueue.length > 0
        ? { ...state, phase: "challenge", turn: { ...state.turn, challengeQueue } }
        : toReveal(state);
    }

    case "UNLOCK_SLOT":
      if (state.phase !== "challenge" || !state.turn) return state;
      return {
        ...state,
        phase: "placing",
        turn: { ...state.turn, challenges: [], challengeQueue: [] },
      };

    case "SKIP_CARD": {
      if (state.phase !== "placing" || activePlayer(state).tokens < 1) return state;
      return {
        ...state,
        phase: "loading",
        turn: null,
        players: state.players.map((p, i) =>
          i === state.turnIndex ? { ...p, tokens: p.tokens - 1 } : p,
        ),
      };
    }

    case "REDRAW":
      if (state.phase !== "placing") return state;
      return { ...state, phase: "loading", turn: null };

    case "SET_CHALLENGE": {
      if (state.phase !== "challenge" || !state.turn) return state;
      if (!canChallenge(state, action.playerId)) return state;
      if (state.settings.sequentialChallenge && state.turn.challengeQueue[0] !== action.playerId) {
        return state;
      }
      const max = activePlayer(state).timeline.length;
      if (action.slot < 0 || action.slot > max) return state;
      const others = state.turn.challenges.filter((c) => c.playerId !== action.playerId);
      const taken = state.turn.slot === action.slot || others.some((c) => c.slot === action.slot);
      if (taken) return state;
      const challengeQueue = state.turn.challengeQueue.filter((id) => id !== action.playerId);
      const next: GameState = {
        ...state,
        turn: {
          ...state.turn,
          challenges: [...others, { playerId: action.playerId, slot: action.slot }],
          challengeQueue,
        },
      };
      if (state.settings.sequentialChallenge && challengeQueue.length === 0) {
        return toReveal(next);
      }
      return next;
    }

    case "CLEAR_CHALLENGE":
      if (state.phase !== "challenge" || !state.turn) return state;
      return {
        ...state,
        turn: {
          ...state.turn,
          challenges: state.turn.challenges.filter((c) => c.playerId !== action.playerId),
        },
      };

    case "PASS_CHALLENGE": {
      if (state.phase !== "challenge" || !state.turn) return state;
      if (state.settings.sequentialChallenge && state.turn.challengeQueue[0] !== action.playerId) {
        return state;
      }
      if (!state.turn.challengeQueue.includes(action.playerId)) return state;
      const challengeQueue = state.turn.challengeQueue.filter((id) => id !== action.playerId);
      const next: GameState = {
        ...state,
        turn: { ...state.turn, challengeQueue },
      };
      return challengeQueue.length === 0 ? toReveal(next) : next;
    }

    case "SKIP_CHALLENGER": {
      if (state.phase !== "challenge" || !state.turn || state.turn.challengeQueue.length === 0) {
        return state;
      }
      const challengeQueue = state.turn.challengeQueue.slice(1);
      const next: GameState = {
        ...state,
        turn: { ...state.turn, challengeQueue },
      };
      return challengeQueue.length === 0 ? toReveal(next) : next;
    }

    case "REVEAL":
      return state.phase === "challenge" ? toReveal(state) : state;

    case "TOGGLE_GUESS": {
      if (state.phase !== "reveal" || !state.turn) return state;
      const key = action.field === "title" ? "titleOk" : "artistOk";
      return { ...state, turn: { ...state.turn, [key]: !state.turn[key] } };
    }

    case "SET_YEAR": {
      if (state.phase !== "reveal" || !state.turn) return state;
      const year = action.year;
      if (year !== undefined && (!Number.isInteger(year) || year < MIN_YEAR || year > 2100))
        return state;
      return { ...state, turn: { ...state.turn, yearOverride: year } };
    }

    case "REMOVE_PLAYER":
      return removePlayer(state, action.playerId);

    case "ADVANCE":
      return advance(state);

    default:
      return state;
  }
}
