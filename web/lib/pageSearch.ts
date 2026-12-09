import type { PageEntry } from "./pageIndex";

// Matching for the search field in the page bar (components/PageNav.tsx).

const MAX_RESULTS = 8;

function norm(s: string): string {
  return s.toLocaleLowerCase("nb").trim();
}

/** Without spaces, so "alex2" finds "Alex 2". */
const squeeze = (s: string) => s.replace(/\s+/g, "");

/** Name starts with it, then name contains it, then another name (in-game name, nickname, tag) does. */
export function searchPages(pages: PageEntry[], query: string): PageEntry[] {
  const q = norm(query).replace(/^#/, "");
  if (!q) return [];
  const starts: PageEntry[] = [];
  const contains: PageEntry[] = [];
  const other: PageEntry[] = [];
  for (const p of pages) {
    const name = norm(p.name);
    if (name.startsWith(q)) starts.push(p);
    else if (name.includes(q)) contains.push(p);
    else if (p.also?.some((n) => squeeze(norm(n)).includes(squeeze(q)))) other.push(p);
  }
  return [...starts, ...contains, ...other].slice(0, MAX_RESULTS);
}
