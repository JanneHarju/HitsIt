export const MAX_TOKENS = 5;
export const MIN_YEAR = 1900;

/** Resolved card displayed in the game. */
export interface Card {
  key: string;
  title: string;
  artist: string;
  year: number;
  uri?: string;
  /** Spotify album year if it differed from the confirmed original year. */
  spotifyYear?: number;
}

/** Track in the deck that has not yet been resolved into a card (lookup / year check pending). */
export interface Candidate {
  key: string;
  title: string;
  artist: string;
  uri?: string;
  year?: number;
  /** Year is guaranteed to be the original release year, so the MusicBrainz check is skipped. */
  trusted?: boolean;
  isrc?: string;
}

export interface Player {
  id: number;
  name: string;
  tokens: number;
  pebbles: number;
  timeline: Card[];
}

export interface GameSettings {
  /** How many cards are needed on the timeline to win. */
  targetCards: number;
  startTokens: number;
  /** The game only ends at the end of the round so everyone plays the same number of turns. */
  finishRound: boolean;
  /** In multiplayer, challengers decide sequentially in turn order. */
  sequentialChallenge?: boolean;
  testMode?: boolean;
}
