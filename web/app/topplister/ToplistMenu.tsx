import type { MouseEvent } from "react";
import { formatNumber, type Toplist } from "@/lib/toplistsBuild";
import { isModifiedClick } from "@/lib/useHash";
import { ANCHOR, listIcon } from "./anchors";

/** One tile per list, with its icon and who is number 1. The open list's tile is marked. */
export default function ToplistMenu({
  lists,
  active,
  onSelect,
}: {
  lists: Toplist[];
  active: Toplist["key"] | null;
  onSelect: (key: Toplist["key"]) => void;
}) {
  function click(e: MouseEvent, key: Toplist["key"]) {
    // Open in a new tab etc. still works: the tile is a normal link to the list's address.
    if (isModifiedClick(e)) return;
    e.preventDefault();
    onSelect(key);
  }
  return (
    <nav className="toplist-menu" aria-label="Velg toppliste">
      {lists.map(({ key, title, entries: [first] }) => (
        <a
          key={key}
          href={`#${ANCHOR[key]}`}
          className={key === "total" ? "toplist-menu-total" : undefined}
          aria-current={key === active ? "true" : undefined}
          onClick={(e) => click(e, key)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy */}
          <img src={listIcon(key)} alt="" />
          <span className="toplist-menu-text">
            <span className="toplist-menu-title">{title}</span>
            {first && (
              <span className="toplist-menu-first">
                <span>{first.name}</span> {first.display ?? formatNumber(first.value)}
                {key === "total" && " poeng"}
              </span>
            )}
          </span>
        </a>
      ))}
    </nav>
  );
}
