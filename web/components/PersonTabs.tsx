"use client";

import type { ReactNode } from "react";
import { isModifiedClick, setHash, useHash } from "@/lib/useHash";

export type PersonTab = { id: string; label: string; count?: number; content: ReactNode };

/**
 * A person page: infobox, header, and the rest in tabs (#badges opens Badges). The first tab is
 * open by default. On phones the infobox belongs to the first tab (content.css .person-page).
 */
export default function PersonTabs({
  infobox,
  header,
  tabs,
}: {
  infobox: ReactNode;
  header: ReactNode;
  tabs: PersonTab[];
}) {
  const hash = useHash();
  const active = tabs.find((t) => t.id === hash) ?? tabs[0];
  return (
    <div className="person-page" data-first-tab={active === tabs[0]}>
      {infobox}
      <div className="person-header">{header}</div>
      {tabs.length > 1 && (
        <nav className="person-tabs" aria-label="Deler av siden">
          {tabs.map((t) => (
            <a
              key={t.id}
              href={`#${t.id}`}
              aria-current={t === active ? "true" : undefined}
              onClick={(e) => {
                if (isModifiedClick(e)) return;
                e.preventDefault();
                setHash(t.id);
              }}
            >
              {t.label}
              {t.count !== undefined && <span className="person-tab-count">{t.count}</span>}
            </a>
          ))}
        </nav>
      )}
      {tabs.map((t) => (
        <div key={t.id} className="person-panel" hidden={t !== active}>
          {t.content}
        </div>
      ))}
    </div>
  );
}
