import type { ReactNode } from "react";
import type { Fact } from "@/lib/types";
import { renderInline } from "@/lib/markdown";
import type { InGameInfo } from "@/lib/data";

// The infobox table shared by the person and club layouts (the old Jekyll docs/_layouts/{person,klubb}.html, removed).

export type InfoRow = { label: string; value: ReactNode };

export function Infobox({
  title,
  image,
  rows,
  facts,
  children,
}: {
  title: ReactNode;
  /** `icon`: a small square in-game profile icon, not a photo: shown smaller, centred. */
  image: { src: string; alt: string; icon?: boolean } | null;
  rows: InfoRow[];
  facts: Fact[];
  /** Extra blocks under the table (e.g. <MiniAccounts>). */
  children?: ReactNode;
}) {
  return (
    <div className="infobox">
      <div className="infobox-title">{title}</div>
      {image && (
        // eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy
        <img src={image.src} alt={image.alt} className={image.icon ? "infobox-icon" : undefined} />
      )}
      <table>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th>{row.label}</th>
              <td>{row.value}</td>
            </tr>
          ))}
          {facts.map((fact, i) => (
            <tr key={`fact-${i}`}>
              <th>{fact.label}</th>
              <td dangerouslySetInnerHTML={{ __html: renderInline(fact.value) }} />
            </tr>
          ))}
        </tbody>
      </table>
      {children}
    </div>
  );
}

/**
 * Live in-game info for a person's main account (players columns from migration 018, refreshed
 * by every ranked ingest run); the numbers are in components/PlayerStats.tsx. `clubHref` links the club to its wiki page when one exists.
 */
export function InGameInfoSection({
  info,
  tag,
  clubHref,
}: {
  info: InGameInfo;
  tag: string;
  clubHref: string | null;
}) {
  const rows: Array<[label: string, value: ReactNode]> = [];
  if (info.name) {
    rows.push([
      "Ingame-navn",
      <a key="n" href={`/rankedstats/stats.html?player=${encodeURIComponent(tag)}`}>
        {info.name}
      </a>,
    ]);
  }
  rows.push([
    "Klubb",
    info.clubName ? (
      clubHref ? <a href={clubHref}>{info.clubName}</a> : info.clubName
    ) : (
      <span className="infobox-muted">Ingen klubb</span>
    ),
  ]);

  return (
    <div className="infobox-section">
      <div className="infobox-footnote above">Oppdateres automatisk fra Brawl Stars</div>
      <div className="infobox-section-title">Ingame-info</div>
      <table>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th>{label}</th>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * A person's mini accounts (ranked_profiles with main_tag, migration 017), as its own block under
 * the infobox table: one row per account. The name opens the ranked page with just that account
 * selected; the tag links to Brawlace.
 */
export function MiniAccounts({ minis }: { minis: Array<{ tag: string; name: string }> }) {
  if (minis.length === 0) return null;
  return (
    <div className="infobox-section">
      <div className="infobox-section-title">
        Kjente Minis <span className="infobox-section-count">{minis.length}</span>
      </div>
      <ul className="infobox-minis">
        {minis.map((m) => (
          <li key={m.tag}>
            <a className="infobox-mini-name" href={`/rankedstats/stats.html?player=${encodeURIComponent(m.tag)}`}>
              {m.name}
            </a>
            <a className="infobox-mini-tag" href={`https://brawlace.com/players/%23${m.tag.slice(1)}`}>
              {m.tag}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Toc({ items }: { items: Array<[href: string, label: string]> }) {
  return (
    <div id="toc">
      <h2>Innhold</h2>
      <ul>
        {items.map(([href, label]) => (
          <li key={href}>
            <a href={href}>{label}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProfileFigure({ src, alt, caption }: { src: string; alt: string; caption: string }) {
  return (
    <figure className="bsprofil-container">
      {/* eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy */}
      <img src={src} alt={alt} className="bsprofil" />
      <figcaption className="bsprofil-caption">{caption}</figcaption>
    </figure>
  );
}
