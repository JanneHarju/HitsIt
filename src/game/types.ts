export const MAX_TOKENS = 5;
export const MIN_YEAR = 1900;

/** Pelissä näytettävä, ratkaistu kortti. */
export interface Card {
  key: string;
  title: string;
  artist: string;
  year: number;
  uri?: string;
  /** Spotifyn albumin vuosi, jos se poikkesi alkuperäiseksi todetusta vuodesta. */
  spotifyYear?: number;
}

/** Pakan kappale, jota ei ole vielä ratkaistu kortiksi (haku / vuoden tarkistus puuttuu). */
export interface Candidate {
  key: string;
  title: string;
  artist: string;
  uri?: string;
  year?: number;
  /** Vuosi on varmasti alkuperäinen julkaisuvuosi, joten MusicBrainz-tarkistus ohitetaan. */
  trusted?: boolean;
  isrc?: string;
}

export interface Player {
  id: number;
  name: string;
  tokens: number;
  timeline: Card[];
}

export interface GameSettings {
  /** Montako korttia aikajanalla pitää olla voittoon. */
  targetCards: number;
  startTokens: number;
  /** Peli päättyy vasta kierroksen lopussa, jotta kaikki pelaavat yhtä monta vuoroa. */
  finishRound: boolean;
}
