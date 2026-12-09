# Plan: a page for every player

Written 9 December 2026. Phase 1 and 2 done 9 December 2026 (not committed yet).

## Goal

Every player the site tracks gets their own page, built automatically from the data the site
already collects. Players outside the MZ Discord then have a reason to visit: their stats, their
placings and their badges. Wiki pages (hand-written text) stay as the richer version for those who
have one.

## Where we are now

There are three player lists. The same tag can be in more than one of them:

| Table | Active rows | What it gives |
|---|---|---|
| `people` | 44, all with a tag | wiki page `/personer/<slug>/`, badges, tabs, live stats |
| `ranked_profiles` | 119 (minis have `main_tag`) | ranked tracking, `rankedstats/stats.html?player=` |
| `toplist_players` | ~235 | a row on Topplister, nothing else |

- `toplist_stats` already has in-game data for every tag on Topplister: name, icon, club,
  trophies, elo, peak elo, win streak, levels and so on.
- `web/lib/toplists.ts` and `web/app/spillere/actions.ts` already merge the three lists by tag.
  That merge logic is what the new pages build on.
- `players` (40k rows) holds everyone seen in ranked battles, opponents included. It is **not** a
  source of pages: only players someone added get one.
- Badges (`web/lib/allBadges.ts`) are computed per **person slug**, for the 44 wiki people only.
  Most of `badgesFor` works from tag data (placings, highest rank). Only events (MZ tournaments,
  "first to", Power League), contributor and Lobble badges need the slug.
- Logins are linked to people by hand in `web/lib/accounts.ts` (`PERSON_BY_ACCOUNT`, login → slug).

## Decisions

1. **One player = one tag.** Minis (`main_tag` set) don't get their own page. They show on their
   main's page, as `MiniAccounts` does today.
2. **Address: `/spiller/<TAG>/`** (tag without `#`, uppercase). It never changes, even if the
   player changes their in-game name. If the tag has a wiki page, `/spiller/<TAG>/` redirects to
   `/personer/<slug>/`, so each player has exactly one page.
3. **Auto pages show in-game data only.** No hjemsted, født or other personal fields: many players
   are kids, and they never asked for a page. Those fields stay on wiki pages only.
4. **Keep the three tables for now.** Add one read model on top (a view or a lib function) rather
   than migrating data. Merging the tables can come later, if it still seems worth it.

## Phase 1: one player list, badges by tag (done)

What was built: `lib/sitePlayers.ts` (`getSitePlayers()`, the cached public side of
`buildPlayerDirectory`); `getPlayerStats()` covers everyone on Topplister (snapshot query in chunks
of 100 tags); `getAllBadges()` is keyed by `badgeKey(tag, slug)`; `badgesFor(null, …)` for players
without a wiki page; `rankFromPlacings()` gives untracked players a rank badge from the Topplister
ranked list. The Topplister merge in `buildToplists` was left alone: phase 2 changes its links anyway.

The original plan:

- `getSitePlayers()` in `web/lib/`: every active tag from the three tables, with minis folded into
  their main. For each: tag, display name (wiki name, else roster name, else in-game name),
  wiki slug if any, ranked-tracked yes/no, mini tags. Reuse the merge from `toplists.ts`, and
  switch `toplists.ts` and `spillere/actions.ts` to use it, so there is one merge, not three.
- `getAllBadges()` keyed by **tag** instead of slug. Event, contributor and Lobble badges are added
  for tags that have a wiki page (looked up via the slug), exactly as now. Everyone else gets the
  tag-based ones: Topplister placings, highest rank, and new ones from phase 2.
- **Badge rarity:** `badgeOverview` compares against everyone's badges. When the pool grows from 44
  to ~300 players, "how many have this" changes meaning. Decide: compare against all players (more
  honest), or keep a separate count for wiki people.
- Tests: extend `badges.test.ts` and `badgeOverview.test.ts` for a player without a slug.

## Phase 2: the page (done)

What was built: `app/spiller/[tag]/page.tsx` (Badges and Statistikk tabs; infobox with in-game
name, club, icon from Brawlify, tag, ranked link, minis; noindex until there are numbers).
Wiki people redirect to `/personer/<slug>/`, minis to their main, lowercase tags to uppercase.
`lib/playerPages.ts` has the links; every name on Topplister links to a page; the ranked stats
header links to it ("Spillerside og badges", stats.js?v=4); editors get "Lag wiki-side", which opens
/spillere/ with tag and name filled in. Not done: Historikk tab, new tag-only badges.

The original plan:

`web/app/spiller/[tag]/page.tsx`, built from the parts the person page already uses
(`PersonTabs`, `Infobox`, `PlayerHighlights`, `PlayerPlacings`, `Badges`):

- **Header:** in-game name, player icon (`icon_id`), club (linked to `/klubber/` if it has a
  page), highlights.
- **Tabs:** Badges, Statistikk (Topplister placings, link to ranked stats if tracked),
  Historikk (from `toplist_snapshots`: placings over time, if it's quick to do).
- **For editors:** a "Lag wiki-side" button that opens the existing "Legg til spiller" flow with tag
  and name filled in.
- **Links in:** player names on Topplister, the Topplister player search and the ranked stats page
  link to the player's page. Add a "Spillere" search or list page for the public (today
  `/spillere/` is editor-only and stays that way).
- Static generation: `generateStaticParams` over `getSitePlayers()` (~300 pages), same caching as
  the person page.
- New badges that only need tag data are a good fit here: ranked snapshots (TODO.md #4), peak elo
  tiers, win streak, prestige 3 counts.

## Phase 3: hiding and thin pages

- `hidden` flag per tag (a column on `toplist_players`, or a small `player_page_settings` table).
  A hidden page returns 404 and the name isn't linked anywhere. Editors set it from `/spillere/`.
- Pages with little data (e.g. added today, no placings yet) get `robots: noindex` until there is
  something to show.
- A line on each auto page: "Er dette deg? Vil du ikke ha siden, si fra" with a contact link.

## Phase 4: claiming your page

Lets players connect their login to their tag without you adding a line to `accounts.ts`.

- `player_claims (user_id, tag, verified_at)`.
- **Verification:** the Brawl Stars API has no bio field. The free in-game change it does show is
  the **profile icon**. The site picks a random icon, the player sets it in game and clicks
  "Sjekk". The site fetches the profile, compares `icon_id` and marks the claim verified. After
  that they can change their icon back.
- A claimed player can: hide their page, choose which badges to show first, and later perhaps
  upload a picture. Claimed logins get Lobble badges on their page automatically.
  `PERSON_BY_ACCOUNT` becomes a fallback for old links, then goes away.
- One login can claim several tags (main + minis). One tag can have only one verified claim.

## Later (connects to TODO.md)

- Adding players from Discord (TODO #2) puts them straight on an auto page.
- Club pages (TODO #5) can list members, each linked to their player page.
- Consider merging `people`, `ranked_profiles` and `toplist_players` into one `site_players` table
  once phases 1–3 show what the real shape is.

## Decided (9 December 2026)

1. Badge rarity counts all players on the site, not only wiki people.
2. Auto pages are public right away.
3. Claiming (phase 4): yes.
4. A public player search and a player list like /diverse/oversikt/: done 9 December 2026. The
   header search finds players (name, in-game name, tag; `lib/pageSearch.ts`), and `/spiller/` lists
   every player by letter. Linked from Sideoversikt.
