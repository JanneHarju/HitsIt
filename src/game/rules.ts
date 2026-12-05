import type { Card } from "./types";

/**
 * The timeline is always sorted by year. Slot i is the position between cards i-1 and i.
 * Placement is correct when the year fits between its neighbors – equal years are valid on either side.
 */
export function validSlotRange(timeline: Card[], year: number): [number, number] {
  let lo = 0;
  let hi = 0;
  for (const card of timeline) {
    if (card.year < year) lo++;
    if (card.year <= year) hi++;
  }
  return [lo, hi];
}

export function isSlotCorrect(timeline: Card[], slot: number, year: number): boolean {
  const [lo, hi] = validSlotRange(timeline, year);
  return slot >= lo && slot <= hi;
}

export function insertSorted(timeline: Card[], card: Card): Card[] {
  const [, hi] = validSlotRange(timeline, card.year);
  return [...timeline.slice(0, hi), card, ...timeline.slice(hi)];
}
