import { Fragment } from "react";
import type { OverviewItem } from "@/lib/badgeOverview";
import type { Badge } from "@/lib/badges";
import { BADGE_SECTIONS, listsWith } from "./badgeGroups";
import BadgeOverview from "./BadgeOverview";

const NEW_TAB = { target: "_blank", rel: "noopener", title: "Åpne på Liquipedia" };

function Content({ badge }: { badge: Badge }) {
  return (
    <>
      <span className={`badge-medal badge-${badge.tier}${badge.fill ? " badge-fill" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy */}
        <img src={badge.icon} alt="" />
        {badge.chip && <span className="badge-chip">{badge.chip}</span>}
      </span>
      <span className="badge-text">
        <b>{badge.title}</b>
        <span>{badge.description}</span>
      </span>
    </>
  );
}

function BadgeList({ badges }: { badges: Badge[] }) {
  return BADGE_SECTIONS.map((section) => {
    const lists = listsWith(section, badges);
    if (lists.length === 0) return null;
    return (
      <section key={section.title}>
        <h3>{section.title}</h3>
        {lists.map(({ label, items }) => (
          <Fragment key={label ?? ""}>
            {label && <p className="badge-label">{label}</p>}
            <ul className="badges">
              {items.map((badge) => (
                <li key={badge.id}>
                  {badge.links ? (
                    <details>
                      <summary>
                        <Content badge={badge} />
                      </summary>
                      <ul className={badge.links[0].href ? undefined : "badge-names"}>
                        {badge.links.map(({ name, href }) => (
                          <li key={name}>
                            {href ? (
                              <a href={href} {...(href.startsWith("https:") && NEW_TAB)}>
                                {name}
                              </a>
                            ) : (
                              name
                            )}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : badge.href ? (
                    <a href={badge.href} {...(badge.href.startsWith("https:") && NEW_TAB)}>
                      <Content badge={badge} />
                    </a>
                  ) : (
                    <div>
                      <Content badge={badge} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Fragment>
        ))}
      </section>
    );
  });
}

/** A person's badges (lib/badges.ts), by kind, with "Alle badges" on top. */
export function Badges({ badges, overview, name }: { badges: Badge[]; overview: OverviewItem[]; name: string }) {
  return (
    <>
      <BadgeOverview items={overview} name={name} />
      {badges.length > 0 ? <BadgeList badges={badges} /> : <p>{name} har ingen badges ennå.</p>}
    </>
  );
}
