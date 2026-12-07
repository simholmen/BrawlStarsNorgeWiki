import type { BadgeGroup } from "@/lib/badges";

/** A heading, and the lists under it. A list can have a small label of its own. */
export type BadgeSection = { title: string; lists: Array<{ label?: string; groups: BadgeGroup[] }> };

export const BADGE_SECTIONS: BadgeSection[] = [
  {
    title: "Turneringer",
    lists: [
      { label: "Internasjonale", groups: ["tournament"] },
      { label: "Norske", groups: ["norwegian"] },
    ],
  },
  { title: "Historie og topplasseringer", lists: [{ groups: ["event", "place"] }] },
  { title: "Nivåer og Lobble", lists: [{ groups: ["level", "lobble"] }] },
];

/** The lists of a section that have something in them, in the order of their groups. */
export function listsWith<T extends { group: BadgeGroup }>(section: BadgeSection, items: T[]) {
  return section.lists
    .map(({ label, groups }) => ({ label, items: groups.flatMap((g) => items.filter((i) => i.group === g)) }))
    .filter((list) => list.items.length > 0);
}
