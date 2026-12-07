import type { Metadata } from "next";
import { countBy, RECORDS } from "@/lib/brawlerTrophies";
import { SITE_TITLE } from "@/lib/slug";
import { PlayerName } from "./PlayerName";
import RecordTable from "./RecordTable";

// First in Norway to rank 35 and highest trophies on each brawler (data: lib/brawlerTrophies.ts).

export const metadata: Metadata = { title: `Brawler-trofeer - ${SITE_TITLE}` };

const SHOWN = 5;

function TopCard({ title, column }: { title: string; column: "first" | "holder" }) {
  return (
    <section className="bt-card">
      <h3>{title}</h3>
      <ol>
        {countBy(RECORDS, column)
          .slice(0, SHOWN)
          .map((p) => (
            <li key={p.name}>
              <PlayerName name={p.name} />
              <b>{p.count}</b>
            </li>
          ))}
      </ol>
    </section>
  );
}

export default function BrawlerTrofeer() {
  return (
    <>
      <h2 id="Brawler-trofeer">Brawler-trofeer</h2>
      <p>Her er en oversikt over den første i Norge til rank 35 og de høyeste trofeene på hver brawler i det gamle trophy systemet. </p>
      <div className="bt-top">
        <TopCard title="Flest troférekorder" column="holder" />
        <TopCard title="Flest første rank 35" column="first" />
      </div>
      <RecordTable />
    </>
  );
}
