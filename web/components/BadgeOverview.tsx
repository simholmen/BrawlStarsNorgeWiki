import { Fragment } from "react";
import { TIER_NAME, type OverviewItem } from "@/lib/badgeOverview";
import { BADGE_SECTIONS, listsWith } from "./badgeGroups";
import BadgeDialog from "./BadgeDialog";

// The ones anyone can work towards first; on the person's own list it's the other way around.
const SECTIONS = BADGE_SECTIONS.toReversed();

function Item({ item }: { item: OverviewItem }) {
  return (
    <li className="bo-item">
      <span className={`badge-medal badge-${item.tier ?? "none"}${item.fill ? " badge-fill" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy */}
        <img src={item.icon} alt="" loading="lazy" />
      </span>
      <div className="bo-text">
        <b>{item.title}</b>
        {item.closed && <span className="bo-closed">Kan ikke fås lenger</span>}
        <p>{item.info}</p>
        {item.status && <p className="bo-status">{item.status}</p>}
        {item.levels[0].label === "" ? (
          <p>
            {item.has && "✓ "}
            {item.levels[0].count} har
          </p>
        ) : (
          <ul className="bo-levels">
            {item.levels.map((l) => (
              <li key={l.label} className={l.has ? `badge-${l.tier}` : undefined}>
                {item.climbs && <span className={`bo-tier bo-tier-${l.tier}`}>{TIER_NAME[l.tier]}</span>}
                <b>
                  {l.has && <span aria-label="Har denne">✓ </span>}
                  {l.label}
                </b>
                <span>{l.count} har</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

/** Every badge there is, which ones this person has, and how many have each (lib/badgeOverview.ts). */
export default function BadgeOverview({ items, name }: { items: OverviewItem[]; name: string }) {
  return (
    <BadgeDialog title="Alle badges">
      <p className="bo-intro">
        {name} har {items.filter((i) => i.has).length} av {items.length} typer. Nivåene med farge og ✓ er nådd. «Har» er
        hvor mange med egen side på wikien som har nådd nivået.
      </p>
      {SECTIONS.map((section) => (
        <section key={section.title}>
          <h4>{section.title}</h4>
          {listsWith(section, items).map((list) => (
            <Fragment key={list.label ?? ""}>
              {list.label && <p className="badge-label">{list.label}</p>}
              <ul className="bo-list">
                {list.items.map((i) => (
                  <Item key={i.id} item={i} />
                ))}
              </ul>
            </Fragment>
          ))}
        </section>
      ))}
    </BadgeDialog>
  );
}
