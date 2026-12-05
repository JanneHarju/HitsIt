import {
  gameReducer,
  type Challenge,
  type GameState,
  type Phase,
  type TurnResult,
} from "./reducer";
import type { Card, GameSettings, Player } from "./types";

export interface PublicTurn {
  /** Only populated once phase === "reveal"; null before reveal so clients cannot inspect the year. */
  card: Card | null;
  slot: number | null;
  challenges: Challenge[];
  challengeQueue: number[];
  titleOk: boolean;
  artistOk: boolean;
  yearOverride?: number;
}

export interface PublicGameView {
  version: number;
  settings: GameSettings;
  players: Player[];
  phase: Phase;
  round: number;
  turnIndex: number;
  turn: PublicTurn | null;
  results: TurnResult[];
  winners: number[];
}

/**
 * Strips the remaining deck and hides the active turn's card details until `phase === "reveal"`.
 */
export function toPublicGameView(state: GameState): PublicGameView {
  return {
    version: state.version,
    settings: state.settings,
    players: state.players,
    phase: state.phase,
    round: state.round,
    turnIndex: state.turnIndex,
    turn: state.turn
      ? {
          card: state.phase === "reveal" ? state.turn.card : null,
          slot: state.turn.slot,
          challenges: state.turn.challenges,
          challengeQueue: state.turn.challengeQueue,
          titleOk: state.turn.titleOk,
          artistOk: state.turn.artistOk,
          yearOverride: state.turn.yearOverride,
        }
      : null,
    results: state.results,
    winners: state.winners,
  };
}

/** Previews the next phase/turn after ADVANCE without requiring the secret deck. */
export function previewNextAdvance(view: PublicGameView): GameState | null {
  if (view.phase !== "reveal" || !view.turn || !view.turn.card) return null;
  const full: GameState = {
    ...view,
    deck: [],
    turn: { ...view.turn, card: view.turn.card },
  };
  return gameReducer(full, { type: "ADVANCE" });
}
