// The leaderboard history (/topplister/historie/): the players typed in from each screenshot
// (migration 052), linked to their pages, and what follows from them: who was #1 when, and who
// keeps showing up. No database or React here, so it's all testable.

export type ShotEntry = { rank: number; name: string; trophies?: number; club?: string; tag?: string };

/** A name or tag -> a page on the site. */
export type NameLinks = { byName: Map<string, string>; byTag: Map<string, string> };

// ---------------------------------------------------------------- typing a list in

/**
 * One player per line, as an editor types it from the screenshot:
 *   1 Zimma, 328, Alt for Norge
 *   2. Baan, 327
 *   MZ | Lobb, 62 474, Midnight Zephyr, #PQ8QYL2R0
 * Place first (optional: else the line's number), then name, trophies, club; a #TAG anywhere links
 * the player for sure. Empty lines are skipped.
 */
export function parseEntries(text: string): ShotEntry[] {
  const out: ShotEntry[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    let tag: string | undefined;
    line = line
      .replace(/#[0289PYLQGRJCUV]{3,12}\b/i, (t) => {
        tag = t.toUpperCase();
        return "";
      })
      .trim();
    const parts = line.split(",").map((p) => p.trim()).filter(Boolean);
    if (!parts.length) continue;
    const head = parts[0].match(/^(\d{1,3})[.)]?\s+(.+)$/);
    const rank = head ? Number(head[1]) : out.length + 1;
    const name = (head ? head[2] : parts[0]).trim();
    let trophies: number | undefined;
    let club: string | undefined;
    for (const p of parts.slice(1)) {
      const digits = p.replace(/[\s. ]/g, "");
      if (trophies === undefined && /^\d{1,7}$/.test(digits)) trophies = Number(digits);
      else if (club === undefined) club = p;
    }
    out.push({ rank, name, ...(trophies !== undefined && { trophies }), ...(club && { club }), ...(tag && { tag }) });
  }
  return out.sort((a, b) => a.rank - b.rank);
}

/** The other way: a list back to the text an editor can change. */
export function formatEntries(entries: ShotEntry[]): string {
  return entries
    .map((e) =>
      [`${e.rank} ${e.name}`, e.trophies !== undefined ? String(e.trophies) : "", e.club ?? ""]
        .filter((p, i) => p || i === 0)
        .join(", ")
        .concat(e.tag ? ` ${e.tag}` : ""),
    )
    .join("\n");
}

// ---------------------------------------------------------------- linking names

/** "MZ | Lobb ⚡" -> "mzlobb": how names are compared. */
export function nameKey(name: string): string {
  return name.toLocaleLowerCase("nb").replace(/[^a-z0-9æøå]/g, "");
}

/** The keys a leaderboard name may match: the whole name, and the part after a club prefix ("MZ | Lobb"). */
function keysOf(name: string): string[] {
  const keys = [nameKey(name)];
  const after = name.split("|").pop();
  if (after && after !== name) keys.push(nameKey(after));
  return keys.filter((k) => k.length >= 2);
}

/**
 * From the site's players and pages (name plus other names) to a lookup. A name that two different
 * pages share isn't linked: better no link than the wrong player.
 */
export function buildNameLinks(pages: Array<{ href: string; names: string[]; tag?: string | null }>): NameLinks {
  const seen = new Map<string, Set<string>>();
  const byTag = new Map<string, string>();
  for (const p of pages) {
    if (p.tag) byTag.set(p.tag.toUpperCase(), p.href);
    for (const n of p.names) {
      const k = nameKey(n);
      if (k.length < 2) continue;
      if (!seen.has(k)) seen.set(k, new Set());
      seen.get(k)!.add(p.href);
    }
  }
  const byName = new Map<string, string>();
  for (const [k, hrefs] of seen) if (hrefs.size === 1) byName.set(k, [...hrefs][0]);
  return { byName, byTag };
}

export function linkOf(entry: Pick<ShotEntry, "name" | "tag">, links: NameLinks): string | null {
  if (entry.tag) {
    const byTag = links.byTag.get(entry.tag.toUpperCase());
    if (byTag) return byTag;
  }
  for (const k of keysOf(entry.name)) {
    const href = links.byName.get(k);
    if (href) return href;
  }
  return null;
}

/** "MZ | Lobb" -> "Lobb": the name without a club prefix, for short labels. */
export function shortName(name: string): string {
  return (name.split("|").pop() ?? name).trim() || name;
}

// ---------------------------------------------------------------- what follows from the lists

export type DatedShot = { date: string; entries: ShotEntry[] };

export type Reign = {
  name: string;
  href: string | null;
  /** First and last screenshot showing them at #1. */
  from: string;
  until: string;
  /** Until the next screenshot with someone else at #1, or today: the band's length. */
  end: string;
  shots: number;
  trophies: number | null;
};

/** Who was #1 on each screenshot, with the same player on screenshots in a row as one reign. */
export function reigns(shots: DatedShot[], links: NameLinks, today: string): Reign[] {
  const out: Reign[] = [];
  for (const s of [...shots].sort((a, b) => a.date.localeCompare(b.date))) {
    const top = s.entries.find((e) => e.rank === 1);
    if (!top) continue;
    const href = linkOf(top, links);
    const last = out[out.length - 1];
    const same = last && (href ? last.href === href : nameKey(shortName(last.name)) === nameKey(shortName(top.name)));
    if (same) {
      last.until = s.date;
      last.shots++;
      last.trophies = top.trophies ?? last.trophies;
      continue;
    }
    if (last) last.end = s.date;
    out.push({ name: top.name, href, from: s.date, until: s.date, end: today, shots: 1, trophies: top.trophies ?? null });
  }
  return out;
}

export type Regular = { name: string; href: string | null; count: number; best: number; years: string[] };

/** Players on the most screenshots (2 or more), with their best place. */
export function regulars(shots: DatedShot[], links: NameLinks): Regular[] {
  const by = new Map<string, Regular>();
  for (const s of shots) {
    for (const e of s.entries) {
      const href = linkOf(e, links);
      const key = href ?? nameKey(shortName(e.name));
      const r = by.get(key) ?? { name: shortName(e.name), href, count: 0, best: e.rank, years: [] };
      r.count++;
      r.best = Math.min(r.best, e.rank);
      const year = s.date.slice(0, 4);
      if (!r.years.includes(year)) r.years.push(year);
      by.set(key, r);
    }
  }
  for (const r of by.values()) r.years.sort();
  return [...by.values()]
    .filter((r) => r.count >= 2)
    .sort((a, b) => b.count - a.count || a.best - b.best || a.name.localeCompare(b.name, "nb"));
}

/** "05.08.2023", or the label when the date isn't known exactly. */
export function shownDate(date: string, label?: string | null): string {
  if (label) return label;
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
}
