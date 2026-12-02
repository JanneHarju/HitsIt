import { builtinCandidates } from '../builtinTracks';
import { candidateKey, mergeCandidates } from '../deck';
import type { Candidate } from '../types';
import enDanceText from './en-dance.txt?raw';
import enHiphopText from './en-hiphop.txt?raw';
import enPopText from './en-pop.txt?raw';
import enRockText from './en-rock.txt?raw';
import fiHiphopText from './fi-hiphop.txt?raw';
import fiIskelmaText from './fi-iskelma.txt?raw';
import fiPopText from './fi-pop.txt?raw';
import fiRockText from './fi-rock.txt?raw';
import otherText from './other.txt?raw';

/** Rivi "Kappale | Esittäjä | Alkuperäinen julkaisuvuosi". Tyhjät rivit ja #-rivit ohitetaan. */
export function parseTracks(text: string): Candidate[] {
  const tracks: Candidate[] = [];
  text.split('\n').forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const [title, artist, yearText, ...rest] = line.split(' | ');
    if (!title || !artist || !/^\d{4}$/.test(yearText ?? '') || rest.length > 0) {
      throw new Error(`Virheellinen kappalerivi ${index + 1}: "${line}"`);
    }
    tracks.push({ key: candidateKey(title, artist), title, artist, year: Number(yearText) });
  });
  return tracks;
}

export interface BaseList {
  id: string;
  name: string;
  tracks: Candidate[];
}

// Vuodet ovat muistinvaraisia, joten niitä ei merkitä luotetuiksi: MusicBrainz-tarkistus voi vielä korjata niitä.
const fiRock = parseTracks(fiRockText);
const fiPop = parseTracks(fiPopText);
const fiIskelma = parseTracks(fiIskelmaText);
const fiHiphop = parseTracks(fiHiphopText);
const enRock = parseTracks(enRockText);
const enPop = parseTracks(enPopText);
const enDance = parseTracks(enDanceText);
const enHiphop = parseTracks(enHiphopText);
const other = parseTracks(otherText);

const finnish = [fiRock, fiPop, fiIskelma, fiHiphop];
const english = [enRock, enPop, enDance, enHiphop];

/** Pohjalistat voivat sisältää samoja kappaleita; päällekkäisyydet poistetaan, kun listoja yhdistetään. */
export const BASE_LISTS: readonly BaseList[] = [
  { id: 'mixed', name: 'Sekalainen (suomi, englanti ja muut kielet)', tracks: mergeCandidates([...finnish, ...english, other, builtinCandidates()]) },
  { id: 'fi', name: 'Suomalainen musiikki', tracks: mergeCandidates(finnish) },
  { id: 'en', name: 'Englanninkielinen musiikki', tracks: mergeCandidates(english) },
  { id: 'other', name: 'Muut kielet (ruotsi, saksa, espanja, ranska, italia…)', tracks: other },
  { id: 'rock', name: 'Rock ja metalli', tracks: mergeCandidates([fiRock, enRock]) },
  { id: 'pop', name: 'Pop, soul ja kantri', tracks: mergeCandidates([fiPop, enPop]) },
  { id: 'dance', name: 'Disco, tanssi ja elektroninen', tracks: enDance },
  { id: 'hiphop', name: 'Hip hop ja R&B', tracks: mergeCandidates([fiHiphop, enHiphop]) },
  { id: 'iskelma', name: 'Iskelmä ja tango', tracks: fiIskelma },
  { id: 'classic', name: 'Klassikot (alkuperäinen hittilista, vuodet tarkistettu)', tracks: builtinCandidates() },
];

/** Valittujen pohjalistojen kappaleet ilman päällekkäisyyksiä. Tuntemattomat tunnisteet ohitetaan. */
export function catalogCandidates(ids: readonly string[]): Candidate[] {
  return mergeCandidates(BASE_LISTS.filter((list) => ids.includes(list.id)).map((list) => list.tracks));
}
