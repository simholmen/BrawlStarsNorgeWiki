import { PERSON_PAGES } from "@/lib/brawlerTrophies";

/** A player's name, linked to their page if they have one; "--" for nobody. */
export function PlayerName({ name }: { name: string | null }) {
  if (name === null) return <span className="bt-none">--</span>;
  const slug = PERSON_PAGES[name];
  return slug ? <a href={`/personer/${slug}/`}>{name}</a> : <span>{name}</span>;
}
