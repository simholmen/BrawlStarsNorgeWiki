import type { Toplist } from "@/lib/toplistsBuild";
import { ANCHOR } from "./anchors";

// The menu at the top of /topplister/: one tile per list with its Brawl Stars icon
// (docs/images/topplister/), linking to the list's heading.

const ICON: Record<Toplist["key"], string> = {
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

export default function ToplistMenu({ lists }: { lists: Toplist[] }) {
  return (
    <nav className="toplist-menu" aria-label="Velg toppliste">
      {lists.map(({ key, title }) => (
        <a key={key} href={`#${ANCHOR[key]}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy */}
          <img src={`/images/topplister/${ICON[key]}`} alt="" />
          <span>{title}</span>
        </a>
      ))}
    </nav>
  );
}
