-- supabase/migrations/029_lobble_discord.sql
--
-- Lobble in Discord (plan: notes/claude-specs/plans/lobble-discord.md). rankedstats/lobble_discord.py
-- runs every minute on the droplet: it asks for finished plays not yet handled for each Discord
-- server it's configured for, checks with the bot token whether the player is a member of that
-- server, posts their result in the server's #lobble if so, and records what it did here. At
-- midnight it posts each server's recap: yesterday's top 5 among the plays posted there.
--
--   lobble_announcements   one row per (play, server): 'posted' (with the Discord message id) or
--                          'not_member'. So each play is checked once per server, and a second
--                          server later just gets its own rows.
--   lobble_recaps          one row per (server, day) once that day's recap is posted, so a rerun
--                          doesn't post it twice.
--
-- Only logged-in players (they have a Discord id); never anonymous plays. Only service role: the
-- script uses the secret key; nothing here is readable or callable through the publishable key.
--
-- SAFETY / RE-RUNNABILITY: if-not-exists / create-or-replace.
-- HOW TO APPLY: npx supabase db push --remote

create table if not exists public.lobble_announcements (
  play_id     uuid not null references public.lobble_plays (id) on delete cascade,
  guild_id    text not null,
  status      text not null,
  message_id  text,
  created_at  timestamptz not null default now(),
  primary key (play_id, guild_id),
  constraint lobble_announcements_status check (status in ('posted', 'not_member')),
  constraint lobble_announcements_guild check (guild_id ~ '^[0-9]{15,22}$')
);

create table if not exists public.lobble_recaps (
  guild_id     text not null,
  puzzle_date  date not null,
  message_id   text,
  created_at   timestamptz not null default now(),
  primary key (guild_id, puzzle_date)
);

alter table public.lobble_announcements enable row level security;
alter table public.lobble_recaps enable row level security;
revoke all on public.lobble_announcements from anon, authenticated;
revoke all on public.lobble_recaps from anon, authenticated;
grant all on public.lobble_announcements to service_role;
grant all on public.lobble_recaps to service_role;

-- The user's Discord user id (a snowflake, digits only), or null.
create or replace function public.lobble_discord_id(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select id from (
    select i.provider_id as id, 1 as pref
      from auth.identities i
     where i.user_id = p_user and i.provider = 'discord'
    union all
    select u.raw_user_meta_data->>'provider_id', 2 from auth.users u where u.id = p_user
    union all
    select u.raw_user_meta_data->>'sub', 3 from auth.users u where u.id = p_user
  ) x
  where id ~ '^[0-9]{15,22}$'
  order by pref
  limit 1
$$;

-- Days in a row with a finished Lobble for this user, ending on p_date.
create or replace function public.lobble_streak_at(p_user uuid, p_date date)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  with days as (
    select puzzle_date from public.lobble_plays
     where user_id = p_user and total is not null and puzzle_date <= p_date
  ),
  runs as (
    select puzzle_date, puzzle_date - (row_number() over (order by puzzle_date))::int as grp from days
  )
  select coalesce((select count(*)::int from runs
                    where grp = (select grp from runs where puzzle_date = p_date)), 0)
$$;

-- Finished plays by logged-in users from the last 2 days that still have no row for one or more
-- of p_guilds. Oldest first. Each with the servers it's still pending for.
create or replace function public.lobble_unannounced(p_guilds text[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by x.finished_at), '[]'::jsonb)
    from (
      select p.id as play_id,
             p.puzzle_date,
             z.number,
             p.finished_at,
             public.lobble_discord_id(p.user_id) as discord_id,
             public.lobble_user_name(u.raw_user_meta_data) as name,
             nullif(u.raw_user_meta_data->>'avatar_url', '') as avatar_url,
             p.total,
             jsonb_array_length(z.rounds) * 100 as max,
             (select jsonb_agg(coalesce((g->>'score')::int, 0) order by ord)
                from jsonb_array_elements(p.guesses) with ordinality as r(g, ord)) as scores,
             public.lobble_streak_at(p.user_id, p.puzzle_date) as streak,
             (select jsonb_agg(gid order by gid)
                from unnest(p_guilds) as gid
               where not exists (select 1 from public.lobble_announcements a
                                  where a.play_id = p.id and a.guild_id = gid)) as pending_guilds
        from public.lobble_plays p
        join public.lobble_puzzles z on z.puzzle_date = p.puzzle_date
        join auth.users u on u.id = p.user_id
       where p.user_id is not null
         and p.total is not null
         and p.finished_at > now() - interval '2 days'
    ) x
   where x.pending_guilds is not null
$$;

-- Record what the script did: [{play_id, guild_id, status, message_id}]. Rows already there are
-- left alone. Returns how many were new.
create or replace function public.lobble_mark_announced(p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  insert into public.lobble_announcements (play_id, guild_id, status, message_id)
  select (r->>'play_id')::uuid, r->>'guild_id', r->>'status', nullif(r->>'message_id', '')
    from jsonb_array_elements(p_rows) r
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- One server's recap for one day: the plays posted there, top 5 (ties share a place), how many,
-- the average; plus whether it was already posted.
create or replace function public.lobble_recap(p_guild text, p_date date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with posted as (
    select public.lobble_user_name(u.raw_user_meta_data) as name, p.total
      from public.lobble_announcements a
      join public.lobble_plays p on p.id = a.play_id
      join auth.users u on u.id = p.user_id
     where a.guild_id = p_guild and a.status = 'posted'
       and p.puzzle_date = p_date and p.total is not null
  ),
  ranked as (
    select name, total, (rank() over (order by total desc))::int as place from posted
  )
  select jsonb_build_object(
    'date', p_date,
    'number', (select number from public.lobble_puzzles where puzzle_date = p_date),
    'players', (select count(*) from posted),
    'average', (select round(avg(total))::int from posted),
    'top', coalesce((select jsonb_agg(jsonb_build_object('place', place, 'name', name, 'total', total)
                                      order by place, name)
                       from ranked where place <= 5), '[]'::jsonb),
    'already_posted', exists (select 1 from public.lobble_recaps r
                               where r.guild_id = p_guild and r.puzzle_date = p_date)
  )
$$;

create or replace function public.lobble_mark_recap(p_guild text, p_date date, p_message_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.lobble_recaps (guild_id, puzzle_date, message_id)
  values (p_guild, p_date, p_message_id)
  on conflict do nothing;
  return found;
end;
$$;

revoke all on function public.lobble_discord_id(uuid) from public, anon, authenticated;
revoke all on function public.lobble_streak_at(uuid, date) from public, anon, authenticated;
revoke all on function public.lobble_unannounced(text[]) from public, anon, authenticated;
revoke all on function public.lobble_mark_announced(jsonb) from public, anon, authenticated;
revoke all on function public.lobble_recap(text, date) from public, anon, authenticated;
revoke all on function public.lobble_mark_recap(text, date, text) from public, anon, authenticated;
grant execute on function public.lobble_unannounced(text[]) to service_role;
grant execute on function public.lobble_mark_announced(jsonb) to service_role;
grant execute on function public.lobble_recap(text, date) to service_role;
grant execute on function public.lobble_mark_recap(text, date, text) to service_role;
