-- supabase/migrations/032_lobble_guest_names.sql
--
-- Lobble guests on today's leaderboard. Someone who plays without logging in can, once today's
-- Lobble is finished, type a name and show up on today's leaderboard (marked as a guest). Nothing
-- else is kept for them: the week and month lists, streaks, profiles and Discord posts stay for
-- logged-in players. If the guest logs in later the same day, the play is claimed by the account
-- as before (lobble_claim) and shows under the Discord name instead.
--
--   lobble_plays.guest_name        the name, only on anonymous plays.
--   lobble_set_guest_name(anon, name)   set or change it for this browser's finished play today.
--   lobble_leaderboard(period, anon)    'dag' also lists named guests; new columns is_guest, and
--                                        is_me now also matches this browser's guest play.
--   lobble_play_view               returns guest_name, so the result screen shows it.
--
-- SAFETY / RE-RUNNABILITY: add column if not exists; drop if exists + create; create or replace.
-- HOW TO APPLY: npx supabase db push --remote

alter table public.lobble_plays add column if not exists guest_name text;

create or replace function public.lobble_set_guest_name(p_anon uuid, p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  n text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  play_id uuid;
begin
  if auth.uid() is not null then
    raise exception 'Du er innlogget, så du står på topplista med Discord-navnet ditt.';
  end if;
  if char_length(n) < 2 or char_length(n) > 20 or n !~ '^[[:alnum:] ._-]+$' or n !~ '[[:alnum:]]' then
    raise exception 'Navnet må være 2–20 tegn: bokstaver, tall, mellomrom, punktum, bindestrek eller understrek.';
  end if;
  select id into play_id
    from public.lobble_plays
   where puzzle_date = public.lobble_today_date() and anon_id = p_anon and user_id is null and total is not null
   for update;
  if play_id is null then
    raise exception 'Fullfør dagens Lobble først.';
  end if;
  update public.lobble_plays set guest_name = n where id = play_id;
  return n;
end;
$$;
revoke all on function public.lobble_set_guest_name(uuid, text) from public, anon, authenticated;
grant execute on function public.lobble_set_guest_name(uuid, text) to anon, authenticated;

drop function if exists public.lobble_leaderboard(text);
drop function if exists public.lobble_leaderboard(text, uuid);
create function public.lobble_leaderboard(p_period text default 'dag', p_anon uuid default null)
returns table (place int, name text, avatar_url text, total int, plays int, is_me boolean, profile_id text,
               is_guest boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select case p_period
             when 'uke' then date_trunc('week', public.lobble_today_date())::date
             when 'maaned' then date_trunc('month', public.lobble_today_date())::date
             else public.lobble_today_date()
           end as since,
           public.lobble_today_date() as until
  ),
  sums as (
    select p.user_id, sum(p.total)::int as total, count(*)::int as plays
      from public.lobble_plays p, bounds b
     where p.user_id is not null and p.total is not null
       and p.puzzle_date between b.since and b.until
     group by p.user_id
  ),
  entries as (
    select public.lobble_user_name(u.raw_user_meta_data) as name,
           nullif(u.raw_user_meta_data->>'avatar_url', '') as avatar_url,
           s.total, s.plays,
           s.user_id = auth.uid() as is_me,
           public.lobble_discord_id(s.user_id) as profile_id,
           false as is_guest
      from sums s
      join auth.users u on u.id = s.user_id
    union all
    -- Named guests: today's list only.
    select p.guest_name, null, p.total, 1,
           auth.uid() is null and p_anon is not null and p.anon_id = p_anon,
           null, true
      from public.lobble_plays p
     where coalesce(p_period, 'dag') not in ('uke', 'maaned')
       and p.puzzle_date = public.lobble_today_date()
       and p.user_id is null and p.total is not null and p.guest_name is not null
  )
  select (rank() over (order by r.total desc))::int as place,
         r.name, r.avatar_url, r.total, r.plays, coalesce(r.is_me, false), r.profile_id, r.is_guest
    from entries r
   order by r.total desc, r.plays asc, r.is_guest, r.name
   limit 100
$$;
revoke all on function public.lobble_leaderboard(text, uuid) from public, anon, authenticated;
grant execute on function public.lobble_leaderboard(text, uuid) to anon, authenticated;

create or replace function public.lobble_play_view(p_date date, p_play public.lobble_plays)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  pz public.lobble_puzzles;
begin
  select * into pz from public.lobble_puzzles where puzzle_date = p_date;
  return jsonb_build_object(
    'date', pz.puzzle_date,
    'number', pz.number,
    'limit_ms', pz.limit_ms,
    'started', p_play.id is not null,
    'total', p_play.total,
    'guest_name', case when p_play.user_id is null then p_play.guest_name end,
    'finished_at', p_play.finished_at,
    'logged_in', auth.uid() is not null,
    'rounds', (select jsonb_agg(public.lobble_round_view(p_date, i, p_play.guesses->i) order by i)
                 from generate_series(0, jsonb_array_length(pz.rounds) - 1) i)
  );
end;
$$;

revoke all on function public.lobble_play_view(date, public.lobble_plays) from public, anon, authenticated;
