import type { ReactNode } from "react";
import { listHref, listIcon } from "@/app/topplister/anchors";
import type { PlayerStats } from "@/lib/playerStats";
import type { Placing } from "@/lib/toplistSearch";
import { formatNumber, type CategoryKey } from "@/lib/toplistsBuild";

// Live numbers on person pages, from the Brawl Stars account (lib/playerStats.ts).

function RankIcon({ tier }: { tier: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy
  return <img src={`/rankedstats/images/ranks/icon_rank_sticker_${tier.toLowerCase()}.png`} alt="" />;
}

function ListIcon({ list }: { list: CategoryKey }) {
  // eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy
  return <img src={listIcon(list)} alt="" />;
}

function shown(p: Placing): string {
  return `${p.entry.display ?? formatNumber(p.entry.value)}${p.key === "total" ? " poeng" : ""}`;
}

/** The strip under the person's name. */
export function PlayerHighlights({
  stats,
  highestRank,
  powerLeague,
}: {
  stats: PlayerStats;
  highestRank: { label: string; tier: string } | null;
  /** Highest rank in Power League, if known. */
  powerLeague: string | null;
}) {
  const { currentRank, placings } = stats;
  const trophies = placings.find((p) => p.key === "trophies");
  const total = placings.find((p) => p.key === "total");
  const items: Array<{ label: string; icon: ReactNode; value: string; sub?: string }> = [];
  if (trophies) items.push({ label: "Trofeer nå", icon: <ListIcon list="trophies" />, value: shown(trophies) });
  items.push(
    currentRank
      ? {
          label: "Ranked nå",
          icon: <RankIcon tier={currentRank.tier} />,
          value: currentRank.label,
          sub: currentRank.elo != null ? `${formatNumber(currentRank.elo)} elo` : undefined,
        }
      : { label: "Ranked nå", icon: <ListIcon list="ranked" />, value: "--" },
  );
  if (highestRank) {
    items.push({
      label: "Høyeste ranked",
      icon: <RankIcon tier={highestRank.tier} />,
      value: highestRank.label,
      sub: powerLeague ? `PL: ${powerLeague}` : undefined,
    });
  }
  if (total) {
    items.push({
      label: "Totalt",
      icon: <ListIcon list="total" />,
      value: `${total.place}. plass`,
      sub: `av ${total.of} spillere`,
    });
  }
  return (
    <ul className="ps-highlights">
      {items.map((item) => (
        <li key={item.label}>
          {item.icon}
          <span>
            <span className="ps-label">{item.label}</span>
            <b>{item.value}</b>
            {item.sub && <span className="ps-sub"> {item.sub}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The person's number and place in every toplist. Each one opens its list at their row. */
export function PlayerPlacings({ placings }: { placings: Placing[] }) {
  return (
    <ul className="ps-placings">
      {placings.map((p) => (
        <li key={p.key}>
          <a href={listHref(p.key, p.entry.tag)}>
            <ListIcon list={p.key} />
            <span className="ps-text">
              <span className="ps-label">{p.title}</span>
              <b>{shown(p)}</b>
              {p.entry.detail && <span className="ps-sub ps-detail">{p.entry.detail}</span>}
            </span>
            <span className={p.place <= 3 ? `ps-place ps-place-${p.place}` : "ps-place"} title={`${p.place}. plass av ${p.of}`}>
              #{p.place}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
