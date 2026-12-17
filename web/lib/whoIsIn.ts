import { isValidTag, normalizeTag } from "./rankedTag";

// Search on "Hvem er med?" (app/hvem-er-med/): is this name or tag on the site?

export type Member = {
  tag: string;
  name: string;
  href: string;
  inGameName: string | null;
  iconId: number | null;
  nicknames: string[];
  /** Followed on Ranked Stats too. */
  ranked: boolean;
  minis: { tag: string; name: string }[];
};

const fold = (s: string) => s.toLocaleLowerCase("nb").replace(/\s+/g, "");

/** The query as a tag when it looks like one: "#2gy22jur", or "2gy22jur" (a name rarely has only tag letters and a digit). */
export function tagInQuery(query: string): string | null {
  const q = query.trim();
  const tag = normalizeTag(q);
  if (!isValidTag(tag)) return null;
  return q.startsWith("#") || (tag.length >= 6 && /\d/.test(q) && !/\s/.test(q)) ? tag : null;
}

/** Players whose name, in-game name, nickname or tag contains the query, also through a mini account. */
export function searchMembers(members: Member[], query: string): Member[] {
  const q = query.trim();
  const name = fold(q);
  if (!name.replace(/^#/, "")) return members;
  // A tag may be typed with O for 0. After "#" only tags are searched.
  const tagPart = normalizeTag(q).slice(1);
  const hit = (names: string[], tag: string) =>
    tag.slice(1).includes(tagPart) || (!q.startsWith("#") && names.some((n) => fold(n).includes(name)));
  return members.filter(
    (m) => hit([m.name, m.inGameName ?? "", ...m.nicknames], m.tag) || m.minis.some((x) => hit([x.name], x.tag)),
  );
}
