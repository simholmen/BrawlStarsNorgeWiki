/**
 * Elo where each rank from Diamond up starts (rank_tiers.value): Diamond and Mythic are 500 apart
 * from 3000, Legendary 750 apart from 6000, Masters and Pro 1000 apart from 8250. Below Diamond
 * the floors aren't known, so nothing is said there.
 */
export const RANK_FLOOR: Record<number, number> = {
  10: 3000, // Diamond I
  11: 3500, // Diamond II
  12: 4000, // Diamond III
  13: 4500, // Mythic I
  14: 5000, // Mythic II
  15: 5500, // Mythic III
  16: 6000, // Legendary I
  17: 6750, // Legendary II
  18: 7500, // Legendary III
  19: 8250, // Masters I
  20: 9250, // Masters II
  21: 10250, // Masters III
  22: 11250, // Pro
};

const TIERS = ["Diamond", "Mythic", "Legendary", "Masters"];

/** The rank an elo is in, from Diamond I up: 7400 -> { label: "Legendary II", icon: "legendary" }. */
export function rankForElo(elo: number): { label: string; icon: string } | null {
  let value: number | null = null;
  for (const [v, floor] of Object.entries(RANK_FLOOR)) {
    if (elo >= floor) value = Number(v);
  }
  if (value === null) return null;
  if (value === 22) return { label: "Pro", icon: "pro" };
  const tier = TIERS[Math.floor((value - 10) / 3)];
  return { label: `${tier} ${["I", "II", "III"][(value - 10) % 3]}`, icon: tier.toLowerCase() };
}
