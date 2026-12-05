import { BASE_LISTS, catalogCandidates } from "./catalog";
import { deckSizeFor, drawCards, mergeCandidates, sampleDeck } from "./deck";
import type { Candidate, Card } from "./types";
import i18n from "../i18n";
import { createSessionResolver, type Mode, type PlaylistRef } from "../session";
import { getPlaylistCandidates } from "../spotify/api";

export interface PrepareDeckOptions {
  mode: Mode;
  checkOriginalYear: boolean;
  baseListIds: string[];
  playlists: PlaylistRef[];
  playerCount: number;
  targetCards: number;
  onProgress?: (message: string) => void;
}

export async function prepareGameDeck(
  options: PrepareDeckOptions,
): Promise<{ deck: Candidate[]; startCards: Card[] }> {
  const { mode, checkOriginalYear, baseListIds, playlists, playerCount, targetCards, onProgress } =
    options;
  const spotify = mode === "spotify";
  const lists: Candidate[][] = [];

  if (spotify) {
    for (const playlist of playlists) {
      onProgress?.(i18n.t("setup.busy.fetchingPlaylist", { name: playlist.name }));
      lists.push(await getPlaylistCandidates(playlist.id));
    }
  }
  // Playlists first so their Spotify URIs are preserved and base lists refine the year.
  lists.push(catalogCandidates(baseListIds));

  const deck = sampleDeck(mergeCandidates(lists), deckSizeFor(playerCount, targetCards));
  if (deck.length < playerCount + 10) {
    throw new Error(i18n.t("setup.errors.deckTooSmall", { count: deck.length }));
  }

  onProgress?.(i18n.t("setup.busy.dealing"));
  const resolver = createSessionResolver(mode, checkOriginalYear, true);
  const dealt = await drawCards(deck, resolver, playerCount);
  if (!dealt) {
    throw new Error(i18n.t("setup.errors.dealFailed"));
  }

  return { deck: dealt.deck, startCards: dealt.cards };
}

export function estimateSourceTrackCount(
  mode: Mode,
  baseListIds: string[],
  playlists: PlaylistRef[],
): number {
  const baseCount = BASE_LISTS.filter((l) => baseListIds.includes(l.id)).reduce(
    (sum, l) => sum + l.tracks.length,
    0,
  );
  const playlistCount =
    mode === "spotify" ? playlists.reduce((sum, p) => sum + (p.trackCount ?? 50), 0) : 0;
  return baseCount + playlistCount;
}
