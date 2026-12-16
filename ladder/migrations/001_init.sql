-- Ladder: trophy games for everyone on Topplister. See plans/ladder.md.
-- Applied by ladder/migrate.py. Never edit a file that has been applied; add a new one.

create table ladder_players (
  tag             text primary key,          -- '#2GY22JUR'
  name            text not null,
  active          boolean not null default true,
  last_polled_at  timestamptz,
  last_battle_at  timestamptz,               -- newest game of any type in the last battlelog
  created_at      timestamptz not null default now()
);

-- One row per tracked player per game. Games that gave no trophies are kept too (kind = 'none'),
-- so the rule that sorts them can be improved later. The page must leave them out.
create table ladder_games (
  player_tag        text not null references ladder_players(tag) on delete cascade,
  battle_time       timestamptz not null,    -- when the game ended
  event_id          int,                     -- null for player-made maps (the API sends 0)
  mode              text not null,           -- event.mode: battle.mode says duoShowdown for trio
  map               text,
  kind              text not null check (kind in ('trophy', 'zero', 'none')),
  trophy_change     int,
  result            text check (result in ('win', 'loss', 'draw')),  -- null in Showdown
  place             int,                     -- Showdown
  team_count        int,                     -- Showdown: how many teams (or players) took part
  duration          int,
  is_star_player    boolean,
  brawler_id        int,                     -- null in Duels, see duel_brawlers
  brawler_name      text,
  brawler_power     int,
  brawler_trophies  int,                     -- before the game
  kills             int,
  deaths            int,
  damage_dealt      int,
  healing           int,
  damage_taken      int,
  mode_stat_type    text,
  mode_stat_value   int,
  teammates         text[] not null default '{}',
  duel_brawlers     jsonb,
  primary key (player_tag, battle_time),
  check ((kind = 'none') = (trophy_change is null))
);

create index ladder_games_battle_time_idx on ladder_games (battle_time);
-- "Did this event give trophies around then?" (classify_ladder_games)
create index ladder_games_event_trophy_idx on ladder_games (event_id, battle_time) where kind = 'trophy';

-- The API leaves trophyChange out both for a trophy game worth 0 and for games without trophies
-- (free play, Mega Pig, events). A win is always worth trophies, so without them it was no trophy
-- game. Otherwise: 'zero' if a tracked player got trophies on the same event within 6 hours.
create function classify_ladder_games(since timestamptz) returns int language sql as $$
  with judged as (
    select g.player_tag, g.battle_time,
           case when coalesce(g.result in ('loss', 'draw'), g.place > 0.4 * g.team_count, false)
                 and exists (select 1 from ladder_games t
                              where t.kind = 'trophy' and t.event_id = g.event_id
                                and t.battle_time between g.battle_time - interval '6 hours'
                                                      and g.battle_time + interval '6 hours')
                then 'zero' else 'none' end as new_kind
      from ladder_games g
     where g.kind <> 'trophy' and g.battle_time >= since
  ), changed as (
    update ladder_games g
       set kind = j.new_kind, trophy_change = case when j.new_kind = 'zero' then 0 end
      from judged j
     where g.player_tag = j.player_tag and g.battle_time = j.battle_time and g.kind <> j.new_kind
    returning 1
  )
  select count(*)::int from changed;
$$;

-- Account trophies, the last number seen each day (Norwegian date).
create table trophy_days (
  player_tag  text not null references ladder_players(tag) on delete cascade,
  day         date not null,
  trophies    int not null,
  fetched_at  timestamptz not null,
  primary key (player_tag, day)
);

-- What was on when; the API only shows the current events.
create table event_rotation (
  event_id   int not null,
  mode       text not null,
  map        text,
  slot_id    int not null,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  primary key (event_id, slot_id, starts_at)
);

-- When something was last done, e.g. 'supabase_sync'.
create table ladder_state (
  key  text primary key,
  at   timestamptz not null
);

create table ladder_runs (
  id             bigint generated always as identity primary key,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,                -- null: crashed or stopped
  players        int not null default 0,     -- battlelogs fetched
  no_battles     int not null default 0,
  errors         int not null default 0,
  rate_limited   int not null default 0,     -- 429 answers, retries included
  new_games      int not null default 0,
  possible_gaps  int not null default 0      -- a full battlelog with nothing from the last check
);

-- The website's user may read, never write.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'wiki') then
    grant select on ladder_players, ladder_games, trophy_days, event_rotation, ladder_runs to wiki;
  end if;
end $$;
