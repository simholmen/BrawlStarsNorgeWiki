# Plan: ladder tracking

Written 16 December 2026. Phase 1 and the collector are built and tested on the droplet; see
"Status". Decided so far: backups in Cloudflare R2, all 377
players from day one, and the name "Ladder". Open: days or exact times (see "To decide").

## Status

- **Database:** done. A backup restored into an empty database matched game for game.
- **Backups outside the droplet:** done. A backup downloaded from R2 restored without differences.
- **Collector:** done and tested, first 6,029 games saved. A run takes 10-20 seconds.
- **Running by itself** since 16 December 2026, 13:29 UTC: collector every 15 minutes, backup every night.
- **Left in phase 2:** 3 days of watching the runs, and checking a few players against the game.

## Goal

Save every trophy game (ladder) for everyone on Topplister, and make a page for it next to Ranked
Stats and Lobble: who is climbing, with which brawlers, on which maps.

Ladder data goes in a Postgres database on the droplet, not in Supabase. The wiki, login, Lobble
and ranked stay in Supabase for now.

## What we know (measured 16 December 2026)

- **Players:** 377 accounts on Topplister. 121 of them are tracked in ranked.
- **The battlelog holds 25 games, all types mixed.** The fastest players filled it in 39-40 minutes.
- **Volume:** 96 players played at least 671 ladder games in 24 hours, about 7 each. For 377
  accounts that is roughly 1 million games a year.
- **Droplet:** 2 GB RAM, 1 CPU, 41 GB free disk, Ubuntu 24.04. Postgres 16 is in its package list.
- **Ranked ingest takes about 12 minutes** for 121 players, so ladder can't be built the same way.
- **Fetching all 377 battlelogs took 47 seconds**, 4 at a time, with no 429s.

From the battlelogs of all 377 players (about 6,000 entries with type `ranked`; the shapes below are
from a smaller sample of 1,403):

| Finding | What it means |
|---|---|
| Ladder games have `battle.type == "ranked"`, **but so do games that give no trophies** | The type is not enough. See "Which games count" |
| `event.mode` is more exact than `battle.mode` | Trio Showdown says `duoShowdown` in `battle.mode`. Use `event.mode` |
| Team sizes vary: 2v2, 3v3, 5v5, Showdown with 10 or 20 players | The ranked code expects 3v3, so it can't be reused |
| Showdown has `rank` (placing), no `result`, `duration` or `stats` | Those columns must be allowed to be empty |
| `trophyChange` is missing in 9% of them, and is never sent as 0 | Missing means either "0" or "not a trophy game" |
| Duels has several brawlers, each with its own `trophyChange` | Needs its own handling |
| 16 entries have no map | Map can be empty |
| No player had two games with the same `battleTime` | Player + time identifies a game |

## Which games count

Only trophy games belong in Ladder. Free play, Mega Pig and other events use the same modes and
maps, and the API gives many of them the same type as ladder. It never says which event a game
belonged to, so Mega Pig games can't be picked out by name.

Challenges, friendlies, tournaments and Mega Boss do have their own type (or none), so they are
skipped directly.

For the rest, 555 of 6,029 games had no trophy change. (Duels keeps it on each brawler instead of on
the game, so those are added up first.) What we found:

- **A win always gives trophies.** All 3,915 wins and top Showdown placings with a trophy change were
  positive. So the 287 without one were not trophy games.
- **A real ladder game can be worth 0**: not winning with a brawler on exactly 1000, 2000 and so on
  (53 without a change, and none that lost trophies), or a middle placing in Showdown.
- **The event tells them apart.** For nearly all wins without trophies, none of our players got
  trophies on that event within 6 hours. So most no-trophy games are on events that weren't on the
  ladder then.

Each game is saved with a `kind`:

| `kind` | Rule | Counts in Ladder |
|---|---|---|
| `trophy` | has `trophyChange` | yes |
| `zero` | no `trophyChange`, not a win, and the event gave trophies at that time | yes, as 0 |
| `none` | everything else: wins without trophies, no map, or an event that gave no trophies | no |

"The event gave trophies at that time" means that one of our players got trophies on it within 6
hours. The official event rotation is saved too, but not used yet. A game can be moved between `zero` and
`none` later, as more games come in.

This isn't perfect: a few losses in no-trophy events on a map that is also on the ladder will be
counted as `zero`. That affects win rates slightly, never trophies. `none` games are saved too, so
the rule can be improved and run again.

## Decisions

1. **One row per tracked player per game.** Not everyone in the match. This keeps the database
   small (my estimate: 300-500 MB a year with indexes).
2. **Also keep the raw game data in compressed files**, one per day. Games can't be downloaded
   again, so if we later want opponents or something else, it's there.
3. **Everyone is checked every 15 minutes.** About 36,000 requests a day. Inactive players are
   only checked less often if we start seeing 429 errors.
4. **Ladder gets its own collector first. Ranked is left alone until phase 4.** The 121 ranked
   players are then fetched twice, which costs little. Ladder starts collecting sooner, and a bug
   in it can't stop ranked.
5. **Trophy graphs use daily trophy totals**, not the sum of `trophyChange`: seasons reset trophies,
   and a lost game would make the sum wrong for good.
6. **The page reads ready-made JSON files**, like Ranked Stats. The website has a memory leak in
   cached pages, so ladder shouldn't add more of them.
7. **The page shows days, never exact times or play sessions.** Many players are kids, and a public
   list of when they are online isn't something they asked for.

## Database

Postgres 16, only reachable from the droplet itself. No passwords: the Linux user decides the
access. The collector can write, the `wiki` user can only read.

**`ladder_players`**: the players to check, copied from Supabase every hour. If Supabase is down,
collecting continues with the last copy.
`tag` (key), `name`, `active`, `last_polled_at`, `last_battle_at`. Removed players stay with
`active = false`, so their games are kept unless we delete them.

**`ladder_games`**: key is `player_tag` + `battle_time`, so saving the same game twice does nothing.

| Columns | Notes |
|---|---|
| `player_tag`, `battle_time` | `battle_time` is when the game ended, in UTC |
| `event_id`, `mode`, `map` | `mode` from `event.mode` |
| `brawler_id`, `brawler_name`, `brawler_power`, `brawler_trophies` | empty for Duels |
| `kind` | `trophy`, `zero` or `none`, see "Which games count" |
| `trophy_change` | 0 for `zero`, empty for `none`. For Duels: the sum |
| `result` | win, loss or draw. Empty for Showdown |
| `place`, `team_count` | Showdown only |
| `duration`, `is_star_player` | empty for Showdown |
| `kills`, `deaths`, `damage_dealt`, `healing`, `damage_taken`, `mode_stat_type`, `mode_stat_value` | same names as `battle_player_stats` |
| `teammates` | tags, for "best teammates" |
| `duel_brawlers` | Duels only |

**`trophy_days`**: `player_tag`, `day`, `trophies`. The last number seen each day, copied from
`toplist_stats` every hour. No extra API requests. Ranked players are updated every 30 minutes
there, the others once a day at 04:10 UTC, so the page must not compare them to the hour.

**`event_rotation`**: `event_id`, `mode`, `map`, `starts_at`, `ends_at`. Which events were on, saved
on every run, because the API only shows the current ones.

**`ladder_runs`**: one row per run: start, end, players checked, no battles, errors, 429s, new
games, possible gaps.

A **possible gap** is when a player's battlelog is full and all of it is newer than the newest game
in the previous check. Then games may have been lost. This number tells us whether 15 minutes is often enough.

## Phase 1: database and backups

- Install Postgres on the droplet, set low memory use (about 128 MB shared, 20 connections).
- New folder `ladder/` with the SQL files and a small script that applies them in order.
- Nightly `pg_dump` plus the raw files, copied to storage outside the droplet. Keep 14 daily and
  6 monthly copies.

Done when: a backup has been downloaded and restored into an empty database, and the row counts match.

## Phase 2: the collector

- `ladder/collect.py`: gets the player list, fetches battlelogs 4 at a time, picks out ladder games,
  and sorts them into `kind`, and saves all new games in one batch. A lock stops two runs from overlapping.
- The parsing is separate, without network or database, and tested with real saved battlelogs:
  3v3, 2v2, 5v5, solo, duo, trio and mega Showdown, Duels, missing map, and every `kind`: normal games, a loss on exactly 1000 trophies, a win without trophies.
- A 404 is "no battles yet", as in ranked. 429 and 503 wait and try again. If nearly everyone
  fails, the run stops early, as during maintenance.
- A mode we haven't seen before is saved anyway and logged.
- Cron at :14, :29, :44 and :59, mostly clear of the ranked run at :00 and :30.

Done when: it has run for 3 days, a run takes under 5 minutes, possible gaps are close to 0, ranked
still works as before, and 5 players checked by hand match their battlelog in the game. One of them should
have played Mega Pig or another event without trophies, to check the sorting.

## Phase 3: the page

Built 16 Dec 2026, not live yet. Design: light blue, chosen by Zimma. Days only, never times (decision 7).

- `ladder/page_data.py` makes the JSON files every 15 minutes. Caddy serves them directly from `docs/ladder/`.
- **Spillere**: everyone, sorted by trophies, climbed, games, win rate or Showdown place.
- **Brawlere**: the same per brawler. **Rekorder**: 12 records, the best five players in each.
- **One player**: trophies game by game, games per day, brawlers, links to the player page and Ranked.
- Periods: today and 7 days. 30 days appears by itself a week after tracking started.
- Showdown on its own: average place instead of win rate.
- Duels (the API calls it `tagTeam`): one game gives trophies to all 3 brawlers used. It counts as one
  game for the player, and each brawler gets its own change from `duel_brawlers`. `brawler_id` is empty
  for these games, so a plain "per brawler" query would miss them.
- The page says when tracking started, so nobody thinks their older games are missing.

To go live, in this order: `migrate.py` on the droplet, push, reload Caddy with the new `Caddyfile`,
run `page_data.py` once, add its cron line (`ladder/README.md`).

With a year of games (540,000) `page_data.py` takes about 30 seconds instead of one. If that gets in the
way, keep the records per finished day instead of finding them again every time.

## Phase 4: ranked joins in

- The collector passes ranked games on, so each battlelog is fetched once.
- Ranked only writes when a player has new ranked games. Today it rechecks about 750 saved games to
  find 0-40 new ones.
- Moving the ranked tables from Supabase to the droplet is decided after that. It is a bigger job:
  Lobble, Topplister and the player pages read from them.

## Risks

| Risk | What we do |
|---|---|
| The droplet dies | Nightly copies outside it. At most one day of games is lost |
| Rate limits are not published | Start with 4 at a time, count 429s, slow down if they appear |
| An update changes the API | Raw files make it possible to fix the code and read the games again |
| Battlelogs get cleared (happened 3 November) | Can't be avoided. At most 15 minutes of games are lost |
| Memory: the website may use up to 1 GB | Postgres is kept small, and the collector only runs for minutes |
| Someone doesn't want to be tracked | Removing them from the site stops it. Their games are deleted if they ask |

## Decided

- **Backups:** Cloudflare R2, as long as it stays within the free tier. The key only reaches the
  backup storage.
- **Who:** all 377 accounts on Topplister from day one. Minis count as their own accounts.
- **Name:** Ladder, at `/ladder/`.

## To decide

