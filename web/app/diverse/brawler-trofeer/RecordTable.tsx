"use client";

import { useState } from "react";
import { placeOf, RECORDS, searchRecords, sortRecords, type SortKey } from "@/lib/brawlerTrophies";
import { brawlerIcon } from "@/lib/lobble";
import { PlayerName } from "./PlayerName";

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "brawler", label: "Brawler" },
  { key: "trophies", label: "Høyeste trofeer" },
  { key: "first", label: "Første rank 35" },
];

/** The table, with search and sorting by column. Starts with the most trophies first. */
export default function RecordTable() {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({ key: "trophies", descending: true });
  const rows = sortRecords(searchRecords(RECORDS, query), sort.key, sort.descending);

  function sortBy(key: SortKey) {
    setSort((s) => ({ key, descending: s.key === key ? !s.descending : key === "trophies" }));
  }

  return (
    <>
      <div className="bt-search">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Søk etter brawler eller spiller"
          aria-label="Søk etter brawler eller spiller"
        />
        <span role="status">
          {rows.length} av {RECORDS.length} brawlere
        </span>
      </div>
      {rows.length === 0 ? (
        <p>Ingen treff.</p>
      ) : (
        <table className="toplist bt-table">
          <thead>
            <tr>
              <th className="toplist-pos">#</th>
              {COLUMNS.map((c) => {
                const active = sort.key === c.key;
                return (
                  <th key={c.key} aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined}>
                    <button type="button" onClick={() => sortBy(c.key)}>
                      {c.label}
                      {active && <span aria-hidden="true">{sort.descending ? " ▼" : " ▲"}</span>}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const place = placeOf(r);
              return (
                <tr key={r.id} className={place <= 3 ? "toplist-top3" : undefined}>
                  <td className="toplist-pos">{place}</td>
                  <td>
                    <span className="bt-brawler">
                      {/* eslint-disable-next-line @next/next/no-img-element -- same icon CDN as Lobble */}
                      <img src={brawlerIcon(r.id)} alt="" width={36} height={36} loading="lazy" />
                      {r.brawler}
                    </span>
                  </td>
                  <td>
                    <span className="bt-trophies">{r.trophies}</span> <PlayerName name={r.holder} />
                  </td>
                  <td>
                    <PlayerName name={r.first} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
