import type { Metadata } from "next";
import Link from "next/link";
import { getArchiveYears } from "@/lib/toplistArchive";
import { pageTitle } from "@/lib/slug";
import { formatDay } from "./formatDay";

// The years in the Topplister archive (lib/toplistArchive.ts).

export const metadata: Metadata = { title: pageTitle("Topplister-arkiv") };

export default async function ArchivePage() {
  const years = await getArchiveYears();
  return (
    <>
      <h2>Topplister-arkiv</h2>
      <p>
        Hvert år 31. desember lagres en kopi av alle <Link href="/topplister/">topplistene</Link>, slik de så ut den
        dagen.
      </p>
      {years.length === 0 ? (
        <p>Ingen år er lagret ennå.</p>
      ) : (
        <ul>
          {years.map(({ year, takenAt }) => (
            <li key={year}>
              <Link href={`/topplister/arkiv/${year}/`}>Topplister {year}</Link> ({formatDay(takenAt)})
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
