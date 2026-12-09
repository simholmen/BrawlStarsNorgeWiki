// Addresses of player pages: /spiller/<TAG>/ for every player on the site (app/spiller/[tag]),
// which sends wiki people on to /personer/<slug>/ and minis to their main.

/** "#2GY22JUR" -> "/spiller/2GY22JUR/". */
export function playerPageHref(tag: string): string {
  return `/spiller/${tag.replace(/^#/, "")}/`;
}

/** A Topplister row's link: the wiki page when there is one, else the player page. */
export function entryHref(entry: { tag: string; href: string | null }): string {
  return entry.href ?? playerPageHref(entry.tag);
}

/** An in-game name or club name without Brawl Stars colour codes: "<c8>VOiD</c>" -> "VOiD". */
export function plainName(name: string): string {
  return name.replace(/<\/?c[0-9a-f]*>/gi, "").trim();
}

/** The Brawl Stars profile icon, as the ranked page shows it. */
export function profileIconUrl(iconId: number): string {
  return `https://cdn.brawlify.com/profile-icons/regular/${iconId}.png`;
}
