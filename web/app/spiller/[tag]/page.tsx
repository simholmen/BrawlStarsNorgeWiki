import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getAllBadges } from "@/lib/allBadges";
import { badgeOverview } from "@/lib/badgeOverview";
import { powerLeagueBest, rankFromPlacings } from "@/lib/badges";
import { getClubs, getInGameInfo } from "@/lib/data";
import { playerPageHref, profileIconUrl } from "@/lib/playerPages";
import { getLobbleStats } from "@/lib/lobbleStats";
import { nicknamesOf } from "@/lib/nicknames";
import { getPlayerStats } from "@/lib/playerStats";
import { tagOf } from "@/lib/rankedTag";
import { getPlayerProfiles, getSitePlayers } from "@/lib/sitePlayers";
import { pageTitle } from "@/lib/slug";
import { Badges } from "@/components/Badges";
import { Infobox, MiniAccounts, type InfoRow } from "@/components/Infobox";
import PersonTabs, { type PersonTab } from "@/components/PersonTabs";
import { PlayerHighlights, PlayerPlacings } from "@/components/PlayerStats";
import MakeWikiPage from "@/components/players/MakeWikiPage";

// A page for every player on the site without a wiki page, made from their Brawl Stars numbers
// only: no personal details, as nobody asked them. Wiki people and minis are sent on to their page.

type Props = PageProps<"/spiller/[tag]">;

// Only a few are built ahead: the rest render on their first visit and are cached from then on.
// Building all ~300 ran the droplet's build out of memory (458 MB RAM).
const PRERENDERED = 5;

export async function generateStaticParams() {
  const players = await getSitePlayers();
  return players
    .filter((p) => !p.wiki)
    .slice(0, PRERENDERED)
    .map((p) => ({ tag: p.tag.slice(1) }));
}

async function findPlayer(param: string) {
  const tag = tagOf(decodeURIComponent(param));
  if (!tag) return null;
  const players = await getSitePlayers();
  const player = players.find((p) => p.tag === tag);
  if (player) return { player, tag };
  const main = players.find((p) => p.minis.some((m) => m.tag === tag));
  return main ? { player: main, tag: main.tag } : null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await findPlayer((await props.params).tag);
  if (!found) return { title: "Fant ikke siden" };
  const stats = (await getPlayerStats())[found.tag];
  // Nothing to show yet (added today): keep it out of search engines until there is.
  return { title: pageTitle(found.player.name), robots: stats ? undefined : { index: false } };
}

export default async function PlayerPage(props: Props) {
  const param = (await props.params).tag;
  const found = await findPlayer(param);
  if (!found) notFound();
  const { player, tag } = found;
  if (player.wiki) redirect(`/personer/${player.wiki.slug}/`);
  if (param !== tag.slice(1)) redirect(playerPageHref(tag));

  const [statsByTag, profiles, inGameByTag, clubs, badgesByPlayer, lobbleByPlayer] = await Promise.all([
    getPlayerStats(),
    getPlayerProfiles(),
    getInGameInfo(),
    getClubs(),
    getAllBadges(),
    getLobbleStats(),
  ]);
  const stats = statsByTag[tag];
  const profile = profiles[tag];
  const inGame = inGameByTag[tag];
  const placings = stats?.placings ?? [];
  const highestRank = inGame?.highestRank ?? rankFromPlacings(placings);
  const badges = badgesByPlayer[tag] ?? [];
  const overview = badgeOverview(badges, Object.values(badgesByPlayer), placings, lobbleByPlayer[tag]);

  const inGameName = profile?.name ?? inGame?.name ?? null;
  const clubName = profile?.club ?? inGame?.clubName ?? null;
  const club = clubName ? clubs.find((c) => c.name.toLowerCase() === clubName.toLowerCase()) : undefined;
  const rows: InfoRow[] = [];
  if (inGameName) rows.push({ label: "Ingame-navn", value: inGameName });
  const nicknames = nicknamesOf(tag);
  if (nicknames.length > 0) rows.push({ label: "Kallenavn", value: nicknames.join(", ") });
  rows.push({
    label: "Klubb",
    value: clubName ? (
      club ? <a href={`/klubber/${club.slug}/`}>{clubName}</a> : clubName
    ) : (
      <span className="infobox-muted">Ingen klubb</span>
    ),
  });
  rows.push({ label: "Brawl Stars ID", value: <a href={`https://brawlace.com/players/%23${tag.slice(1)}`}>{tag.slice(1)}</a> });
  if (player.ranked) {
    rows.push({
      label: "Ranked",
      value: <a href={`/rankedstats/stats.html?player=${encodeURIComponent(tag)}`}>Se ranked-statistikken</a>,
    });
  }

  const tabs: PersonTab[] = [
    {
      id: "badges",
      label: "Badges",
      count: badges.length,
      content: <Badges badges={badges} overview={overview} name={player.name} />,
    },
  ];
  if (stats) {
    tabs.push({
      id: "statistikk",
      label: "Statistikk",
      content: (
        <>
          <p className="ps-note">
            Oppdateres automatisk fra Brawl Stars. # er plassen på <a href="/topplister/">Topplister</a>.
          </p>
          <PlayerPlacings placings={stats.placings} />
        </>
      ),
    });
  }

  return (
    <PersonTabs
      infobox={
        <Infobox
          title={player.name}
          image={profile?.iconId ? { src: profileIconUrl(profile.iconId), alt: `${player.name} profilikon`, icon: true } : null}
          rows={rows}
          facts={[]}
        >
          <div className="infobox-footnote">Oppdateres automatisk fra Brawl Stars</div>
          <MiniAccounts minis={player.minis} />
        </Infobox>
      }
      header={
        <>
          <h2>{player.name}</h2>
          {stats ? (
            <PlayerHighlights stats={stats} highestRank={highestRank} powerLeague={powerLeagueBest([tag])} />
          ) : (
            <p className="ps-note">Tallene kommer etter neste henting fra Brawl Stars.</p>
          )}
          <MakeWikiPage tag={tag} name={player.name} />
        </>
      }
      tabs={tabs}
    />
  );
}
