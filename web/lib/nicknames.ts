// Other names players go by, for players without a wiki page (a wiki page has its own text for
// that). Shown as "Kallenavn" on the player page, and found by the search and the Sideoversikt
// filter. Keyed by tag ("#VRJ2R8G2"); add a line to give someone one.

export const NICKNAMES: Record<string, string[]> = {
  "#VRJ2R8G2": ["Alex 2"], // Al3x; "Alex2" on Brawler-trofeer
  "#8RRLPQJ88": ["Noahgod"], // LG | Nonium; Noahgod in the MZ tournaments
};

export function nicknamesOf(tag: string): string[] {
  return NICKNAMES[tag] ?? [];
}
