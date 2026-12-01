-- supabase/migrations/034_battle_player_stats.sql
--
-- Ranked Stats — per-player, per-game stats from the battlelog.
--
-- Since ~November 2026 the Brawl Stars API includes a `stats` object on every player in a
-- battle's `teams`:
--
--   "stats": { "kills": 4, "deaths": 1, "damageDealt": 51342, "healing": 10983,
--              "damageTaken": 20294, "modeStat": { "type": "goals", "value": 1 } }
--
-- `modeStat` depends on the mode: goals (Brawl Ball, Basket Brawl), gemsHeld (Gem Grab),
-- bountyStars (Bounty), safeDamage (Heist), hotZoneTime (Hot Zone). Knockout, Wipeout and
-- Siege have no modeStat (and a few Heist games lack it too), so mode_stat_* is nullable.
--
-- One row per (battle, player): 6 rows per ranked game. rankedstats/ingest.py writes them
-- with ignore-duplicates on the primary key, so a game seen in two roster players' logs is
-- stored once. Games from before the API started sending stats simply have no rows here.
--
-- team_index uses the same canonical numbering as set_participants.team_index (see
-- rankedstats/sets.py canonical_teams), not the API's owner-relative order.
--
-- HOW TO APPLY:
--   npx supabase db push --remote   (or paste into the Supabase SQL Editor). Idempotent.

create table if not exists public.battle_player_stats (
  battle_id        uuid not null references public.battles(id) on delete cascade,
  player_tag       text not null references public.players(tag),
  team_index       int not null check (team_index in (0, 1)),
  brawler_id       int,
  brawler_name     text,
  kills            int,
  deaths           int,
  damage_dealt     int,
  healing          int,
  damage_taken     int,
  mode_stat_type   text,             -- 'goals' | 'gemsHeld' | 'bountyStars' | 'safeDamage' | 'hotZoneTime' | null
  mode_stat_value  int,
  primary key (battle_id, player_tag)
);

alter table public.battle_player_stats enable row level security;

drop policy if exists "battle_player_stats_select" on public.battle_player_stats;
create policy "battle_player_stats_select"
  on public.battle_player_stats
  for select
  to anon, authenticated
  using (true);

grant select on public.battle_player_stats to anon, authenticated;
grant all on public.battle_player_stats to service_role;

create index if not exists battle_player_stats_player_tag_idx
  on public.battle_player_stats (player_tag);

create index if not exists battle_player_stats_brawler_id_idx
  on public.battle_player_stats (brawler_id);
