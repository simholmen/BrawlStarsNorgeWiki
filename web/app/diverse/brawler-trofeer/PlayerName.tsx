import { PERSON_PAGES } from "@/lib/brawlerTrophies";
import { playerPageHref } from "@/lib/playerPages";

/** A player's name, linked to their page if they have one; "--" for nobody. */
export function PlayerName({ name }: { name: string | null }) {
  if (name === null) return <span className="bt-none">--</span>;
  const id = PERSON_PAGES[name];
  if (!id) return <span>{name}</span>;
  return <a href={id.startsWith("#") ? playerPageHref(id) : `/personer/${id}/`}>{name}</a>;
}
