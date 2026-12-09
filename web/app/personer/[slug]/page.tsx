import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAllBadges } from "@/lib/allBadges";
import { badgeOverview } from "@/lib/badgeOverview";
import { badgeKey, lookupFirst, playerIds, powerLeagueBest } from "@/lib/badges";
import { getClubs, getInGameInfo, getMinisByMain, getPeople, getPerson } from "@/lib/data";
import { imageAvailable } from "@/lib/images";
import { legacyPortrait, profileImages } from "@/lib/profileImages";
import { getLobbleStats } from "@/lib/lobbleStats";
import { profileIconUrl } from "@/lib/playerPages";
import { getPlayerStats } from "@/lib/playerStats";
import { getPlayerProfiles } from "@/lib/sitePlayers";
import { hasText, renderInline, renderMarkdown, withoutLeadingBakgrunn } from "@/lib/markdown";
import { tagOf } from "@/lib/rankedTag";
import { normalizeSlug, pageTitle } from "@/lib/slug";
import { Badges } from "@/components/Badges";
import { Html } from "@/components/Html";
import EditablePage from "@/components/editor/EditablePage";
import { InGameInfoSection, Infobox, MiniAccounts, ProfileFigure } from "@/components/Infobox";
import PersonTabs, { type PersonTab } from "@/components/PersonTabs";
import { PlayerHighlights, PlayerPlacings } from "@/components/PlayerStats";

// Port of the old Jekyll layout docs/_layouts/person.html (removed; see git history), field for field. Differences: images whose
// file doesn't exist and empty fields are left out, and there are live numbers, badges and tabs.

export async function generateStaticParams() {
  const people = await getPeople();
  return people.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata(props: PageProps<"/personer/[slug]">): Promise<Metadata> {
  const person = await getPerson(normalizeSlug((await props.params).slug));
  return { title: person ? pageTitle(person.name) : "Fant ikke siden" };
}

function inline(md: string | null) {
  return <span dangerouslySetInnerHTML={{ __html: renderInline(md) }} />;
}

export default async function PersonPage(props: PageProps<"/personer/[slug]">) {
  const person = await getPerson(normalizeSlug((await props.params).slug));
  if (!person) notFound();

  const tag = tagOf(person.bsid);
  const [minisByMain, inGameByTag, clubs, statsByTag, badgesByPlayer, lobbleByPerson, profilesByTag] = await Promise.all([
    getMinisByMain(),
    getInGameInfo(),
    getClubs(),
    getPlayerStats(),
    getAllBadges(),
    getLobbleStats(),
    getPlayerProfiles(),
  ]);
  const minis = tag ? (minisByMain[tag] ?? []) : [];
  const inGame = tag ? inGameByTag[tag] : undefined;
  const stats = tag ? statsByTag[tag] : undefined;
  const club = inGame?.clubName
    ? clubs.find((c) => c.name.toLowerCase() === inGame.clubName!.toLowerCase())
    : undefined;

  // Uploaded images (from the editor) win over the old files in docs/images.
  const portrait = person.portrait_url ?? legacyPortrait("person", person.image_key, person.image_ext);
  const profiles = profileImages(
    "person",
    person.image_key,
    person.profile_urls,
    person.hidden_profile_years,
    imageAvailable,
  );

  // Fields nobody has filled in are left out.
  const fields: Array<[label: string, value: string | null]> = [
    ["Hjemsted", person.hjemsted],
    ["Født", person.born],
    ["Favorittbrus", person.favorittbrus],
    ["Favoritt Brawler", person.favoritt_brawler],
    ["Quote", person.quote],
    ["Ærkefiende", person.fiende],
  ];

  const highestRank = inGame?.highestRank ?? null;
  // Without a picture of their own: their Brawl Stars profile icon.
  const iconId = tag ? profilesByTag[tag]?.iconId : null;
  const badges = badgesByPlayer[badgeKey(tag, person.slug)] ?? [];
  const overview = badgeOverview(badges, Object.values(badgesByPlayer), stats?.placings ?? [], lookupFirst(lobbleByPerson, playerIds(tag, person.slug)));

  const about: PersonTab = {
    id: "om",
    label: "Om",
    content: <Html html={renderMarkdown(withoutLeadingBakgrunn(person.body_md), { keepImage: imageAvailable })} />,
  };
  const badgeTab: PersonTab = {
    id: "badges",
    label: "Badges",
    count: badges.length,
    content: <Badges badges={badges} overview={overview} name={person.name} />,
  };
  // Nothing written yet (only the headings, or "..."): open on the badges instead.
  const tabs: PersonTab[] = hasText(person.body_md) ? [about, badgeTab] : [badgeTab, about];
  if (stats) {
    tabs.push({
      id: "statistikk",
      label: "Statistikk",
      content: (
        <>
          <p className="ps-note">
            Oppdateres automatisk fra Brawl Stars. # er plassen på <a href="/topplister/">Topplister</a>.
            {inGame && (
              <>
                {" "}
                Se også <a href={`/rankedstats/stats.html?player=${encodeURIComponent(tag!)}`}>ranked-statistikken</a>.
              </>
            )}
          </p>
          <PlayerPlacings placings={stats.placings} />
        </>
      ),
    });
  }
  if (profiles.length > 0) {
    tabs.push({
      id: "brawl-stars-profil",
      label: "Profilbilder",
      content: profiles.map((p) => (
        <ProfileFigure
          key={p.year}
          src={p.src}
          alt={person.name}
          caption={`${person.name}'s Brawl Stars profil - ${p.when}`}
        />
      )),
    });
  }

  const infobox = (
    <Infobox
      title={
        <>
          {person.name}
          {person.subtitle && (
            <>
              {" "}
              <span className="subtitle" dangerouslySetInnerHTML={{ __html: renderInline(person.subtitle) }} />
            </>
          )}
        </>
      }
      image={
        imageAvailable(portrait)
          ? { src: portrait, alt: `${person.name} profilbilde` }
          : iconId
            ? { src: profileIconUrl(iconId), alt: `${person.name} profilikon`, icon: true }
            : null
      }
      rows={[
        ...fields.filter(([, value]) => value?.trim()).map(([label, value]) => ({ label, value: inline(value) })),
        ...(person.bsid
          ? [
              {
                label: "Brawl Stars ID",
                value: <a href={`https://brawlace.com/players/%23${person.bsid}`}>{person.bsid}</a>,
              },
            ]
          : []),
      ]}
      facts={person.facts}
    >
      {/* From the ranked ingest (live Brawl Stars profile), not the page itself. */}
      {tag && inGame && (
        <InGameInfoSection info={inGame} tag={tag} clubHref={club ? `/klubber/${club.slug}/` : null} />
      )}
      {/* From the ranked roster (☰ → Ranked-profiler), not the page itself. */}
      <MiniAccounts minis={minis} />
    </Infobox>
  );

  return (
    <EditablePage kind="person" slug={person.slug}>
      <PersonTabs
        infobox={infobox}
        header={
          <>
            <h2>{person.name}</h2>
            {stats && (
              <PlayerHighlights
                stats={stats}
                highestRank={highestRank}
                powerLeague={powerLeagueBest(playerIds(tag, person.slug))}
              />
            )}
          </>
        }
        tabs={tabs}
      />
    </EditablePage>
  );
}
