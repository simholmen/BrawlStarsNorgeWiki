import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getArchivedToplists } from "@/lib/toplistArchive";
import { packLists } from "@/lib/toplistsWire";
import { pageTitle } from "@/lib/slug";
import ToplistMenu from "../../ToplistMenu";
import ToplistsView from "../../ToplistsView";
import { formatDay } from "../formatDay";

// One year from the Topplister archive, drawn like the live page. No generateStaticParams: it
// must return at least one year, and there are none before the first snapshot.

export const metadata: Metadata = { title: pageTitle("Topplister-arkiv") };

export default function ArchiveYearPage(props: PageProps<"/topplister/arkiv/[year]">) {
  return (
    <Suspense fallback={<p className="auth-small">Laster …</p>}>
      <ArchiveYear params={props.params} />
    </Suspense>
  );
}

async function ArchiveYear({ params }: { params: PageProps<"/topplister/arkiv/[year]">["params"] }) {
  const { year } = await params;
  const archived = /^\d{4}$/.test(year) ? await getArchivedToplists(Number(year)) : null;
  if (!archived) notFound();
  const { takenAt, toplists } = archived;
  // A list added after this snapshot was taken has no numbers in it.
  const lists = toplists.lists.filter((l) => l.entries.length > 0);
  const listsWithMinis = toplists.listsWithMinis.filter((l) => l.entries.length > 0);
  return (
    <>
      <h2>Topplister {year}</h2>
      <p>
        Slik så topplistene ut {formatDay(takenAt)}, med {toplists.accounts} spillere.{" "}
        <Link href="/topplister/arkiv/">Alle år</Link> · <Link href="/topplister/">Dagens topplister</Link>
      </p>
      <ToplistMenu lists={lists} />
      <ToplistsView
        wire={packLists(lists, listsWithMinis)}
        miniCount={toplists.miniCount}
        extra={{ brawlerCount: toplists.brawlerCount, buffieBrawlers: toplists.buffieBrawlers }}
      />
    </>
  );
}
