import "server-only";
import { getClubs, getPeople } from "./data";
import { getDiversePages } from "./diverse";
import { nicknamesOf } from "./nicknames";
import { playerPageHref } from "./playerPages";
import { getPlayerProfiles, getSitePlayers } from "./sitePlayers";

// Every page on the wiki, for the Sideoversikt and the search field in the page bar
// (components/PageNav.tsx, via /api/sider/). Built from the cached people/clubs/diverse lists, so
// it refreshes when those do.

export type PageEntry = {
  name: string;
  href: string;
  kind: "person" | "klubb" | "side" | "spiller";
  /** Other names the search finds it by: in-game name, tag without "#". */
  also?: string[];
};

// Pages with their own route, not found by listing docs/diverse/ (Ranked Stats and Ladder are static, from docs/).
const OTHER: PageEntry[] = [
  { name: "Wiki forside", href: "/wiki/", kind: "side" },
  { name: "Ranked Stats", href: "/rankedstats/stats.html", kind: "side" },
  { name: "Ladder", href: "/ladder/", kind: "side" },
  { name: "Brawler-trofeer", href: "/diverse/brawler-trofeer/", kind: "side" },
  { name: "MZ Turneringer", href: "/diverse/mz-turneringer/", kind: "side" },
  { name: "Hvem er med?", href: "/hvem-er-med/", kind: "side" },
  { name: "Topplister", href: "/topplister/", kind: "side" },
  { name: "Topplister-arkiv", href: "/topplister/arkiv/", kind: "side" },
];

const collator = new Intl.Collator("nb", { sensitivity: "base" });

export async function getPageIndex() {
  const [people, clubs, diversePages] = await Promise.all([getPeople(), getClubs(), getDiversePages()]);
  const clubNames = new Set(clubs.map((c) => c.name.toLowerCase()));
  // The Sideoversikt is in docs/diverse/ too, but doesn't list itself.
  const diverse: PageEntry[] = [
    ...diversePages
      .filter((p) => p.slug !== "oversikt")
      .map((p) => ({ name: p.name, href: p.href, kind: "side" as const })),
    ...OTHER.filter((o) => o.href !== "/wiki/"),
  ];

  const entries: PageEntry[] = [
    ...people.map((p) => ({
      // A person who shares a club's name gets a suffix, as on the old page.
      name: clubNames.has(p.name.toLowerCase()) ? `${p.name} (person)` : p.name,
      href: `/personer/${p.slug}/`,
      kind: "person" as const,
    })),
    ...clubs.map((c) => ({ name: c.name, href: `/klubber/${c.slug}/`, kind: "klubb" as const })),
    ...diverse,
  ].sort((a, b) => collator.compare(a.name, b.name));

  return { entries, people: people.length, clubs: clubs.length, diverse: diverse.length };
}

export type PlayerListEntry = {
  tag: string;
  name: string;
  href: string;
  inGameName: string | null;
  club: string | null;
  iconId: number | null;
  /** lib/nicknames.ts */
  nicknames: string[];
  hasWiki: boolean;
};

/** Every player on the site (lib/sitePlayers.ts), A-Å, linked to their wiki page or player page. */
export async function getPlayerIndex(): Promise<PlayerListEntry[]> {
  const [players, profiles] = await Promise.all([getSitePlayers(), getPlayerProfiles()]);
  return players.map((p) => ({
    tag: p.tag,
    name: p.name,
    href: p.wiki ? `/personer/${p.wiki.slug}/` : playerPageHref(p.tag),
    inGameName: profiles[p.tag]?.name ?? null,
    club: profiles[p.tag]?.club ?? null,
    iconId: profiles[p.tag]?.iconId ?? null,
    nicknames: nicknamesOf(p.tag),
    hasWiki: Boolean(p.wiki),
  }));
}

/**
 * What the search field can find: every listed page, the front page and the Sideoversikt, and every
 * player. Wiki people are found by their tag and in-game name too.
 */
export async function getSearchIndex(): Promise<PageEntry[]> {
  const [{ entries }, players] = await Promise.all([getPageIndex(), getPlayerIndex()]);
  const also = new Map(
    players.map((p) => [
      p.href,
      [p.inGameName, ...p.nicknames, p.tag.slice(1)].filter((n): n is string => Boolean(n && n !== p.name)),
    ]),
  );
  return [
    ...entries.map((e) => (e.kind === "person" && also.get(e.href)?.length ? { ...e, also: also.get(e.href) } : e)),
    ...players
      .filter((p) => !p.hasWiki)
      .map((p): PageEntry => ({ name: p.name, href: p.href, kind: "spiller", also: also.get(p.href) })),
    OTHER[0],
    { name: "Sideoversikt", href: "/diverse/oversikt/", kind: "side" },
  ];
}
