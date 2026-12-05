const PLAYER_COLORS = [
  "#ff4fa3",
  "#29d3ff",
  "#ffd23f",
  "#7cf29a",
  "#b388ff",
  "#ff8a4c",
  "#4cc2ff",
  "#ff6b6b",
  "#5eead4",
  "#f0abfc",
];

export function playerColor(id: number): string {
  return PLAYER_COLORS[id % PLAYER_COLORS.length];
}

/** Card color indicates the decade, just like in Hitster cards. */
export function cardHue(year: number): number {
  const clamped = Math.min(2030, Math.max(1950, year));
  return Math.round(((clamped - 1950) / 80) * 300);
}
