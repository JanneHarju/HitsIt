import { builtinCandidates } from "../builtinTracks";
import { candidateKey, mergeCandidates } from "../deck";
import type { Candidate } from "../types";
import christmasText from "./christmas.txt?raw";
import enDanceText from "./en-dance.txt?raw";
import enHiphopText from "./en-hiphop.txt?raw";
import enPopText from "./en-pop.txt?raw";
import enRockText from "./en-rock.txt?raw";
import fiHiphopText from "./fi-hiphop.txt?raw";
import fiIskelmaText from "./fi-iskelma.txt?raw";
import fiPopText from "./fi-pop.txt?raw";
import fiRockText from "./fi-rock.txt?raw";
import otherText from "./other.txt?raw";

/** Line "Title | Artist | Original release year". Empty lines and #-lines are ignored. */
export function parseTracks(text: string): Candidate[] {
  const tracks: Candidate[] = [];
  text.split("\n").forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const [title, artist, yearText, ...rest] = line.split(" | ");
    if (!title || !artist || !/^\d{4}$/.test(yearText ?? "") || rest.length > 0) {
      throw new Error(`Invalid track line ${index + 1}: "${line}"`);
    }
    tracks.push({ key: candidateKey(title, artist), title, artist, year: Number(yearText) });
  });
  return tracks;
}

export interface BaseList {
  /** List name is looked up from translations under catalog.lists.<id>. */
  id: string;
  tracks: Candidate[];
}

// Years are from memory and not marked trusted: the MusicBrainz check may still correct them.
const fiRock = parseTracks(fiRockText);
const fiPop = parseTracks(fiPopText);
const fiIskelma = parseTracks(fiIskelmaText);
const fiHiphop = parseTracks(fiHiphopText);
const enRock = parseTracks(enRockText);
const enPop = parseTracks(enPopText);
const enDance = parseTracks(enDanceText);
const enHiphop = parseTracks(enHiphopText);
const other = parseTracks(otherText);
const christmas = parseTracks(christmasText);

const finnish = [fiRock, fiPop, fiIskelma, fiHiphop];
const english = [enRock, enPop, enDance, enHiphop];

/** Base lists may share tracks; duplicates are removed when lists are combined. */
export const BASE_LISTS: readonly BaseList[] = [
  { id: "mixed", tracks: mergeCandidates([...finnish, ...english, other, builtinCandidates()]) },
  { id: "fi", tracks: mergeCandidates(finnish) },
  { id: "en", tracks: mergeCandidates(english) },
  { id: "other", tracks: other },
  { id: "rock", tracks: mergeCandidates([fiRock, enRock]) },
  { id: "pop", tracks: mergeCandidates([fiPop, enPop]) },
  { id: "dance", tracks: enDance },
  { id: "hiphop", tracks: mergeCandidates([fiHiphop, enHiphop]) },
  { id: "iskelma", tracks: fiIskelma },
  { id: "christmas", tracks: christmas },
  { id: "classic", tracks: builtinCandidates() },
];

/** Tracks from the selected base lists without duplicates. Unknown IDs are ignored. */
export function catalogCandidates(ids: readonly string[]): Candidate[] {
  return mergeCandidates(
    BASE_LISTS.filter((list) => ids.includes(list.id)).map((list) => list.tracks),
  );
}
