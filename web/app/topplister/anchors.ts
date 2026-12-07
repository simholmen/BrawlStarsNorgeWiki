import type { Toplist } from "@/lib/toplistsBuild";

// Each list's address on /topplister/ (#trofeer opens Trofeer) and its Brawl Stars icon
// (docs/images/topplister/; Totalt has the wiki's logo).

export const ANCHOR: Record<Toplist["key"], string> = {
  total: "totalt",
  wins3v3: "3v3-seire",
  showdown: "showdown-seire",
  trophies: "trofeer",
  prestige3: "prestige-3",
  winStreak: "win-streak",
  fame: "fame",
  ranked: "ranked-elo",
  experience: "xp-niva",
  maxed: "maxet-konto",
};

const ICON: Record<Exclude<Toplist["key"], "total">, string> = {
  wins3v3: "3v3.png",
  showdown: "showdown.png",
  ranked: "ranked.png",
  trophies: "trophy.png",
  prestige3: "prestige_3.png",
  winStreak: "win_streak.png",
  fame: "fame.png",
  maxed: "power_point.png",
  experience: "xp_level.png",
};

export function listIcon(key: Toplist["key"]): string {
  return key === "total" ? "/images/bsnorge.svg" : `/images/topplister/${ICON[key]}`;
}

/** Opens a list at a player's row. ToplistsView.tsx reads `spiller`. */
export function listHref(key: Toplist["key"], tag: string): string {
  return `/topplister/?spiller=${tag.replace("#", "")}#${ANCHOR[key]}`;
}
