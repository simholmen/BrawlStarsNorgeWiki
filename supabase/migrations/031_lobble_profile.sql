-- supabase/migrations/031_lobble_profile.sql
--
-- Lobble profiles (/lobble/spiller/?id=<discord id>): a logged-in player's stats and their recent
-- results, for yourself and for anyone else on the leaderboard. A player is addressed by their
-- Discord user id, which the leaderboard now returns as profile_id. Only finished plays by
-- logged-in players are shown (the same ones that are on the leaderboard and posted to Discord);
-- nothing about the answers, just scores.
--
--   lobble_profile(p_id)   p_id = Discord id, or null for the visitor's own profile. Null if there
--                          is no such player, or they have no finished play (unless it's you).
--   lobble_leaderboard     same as before plus profile_id (return type changes: drop + create).
--
-- SAFETY / RE-RUNNABILITY: drop if exists + create, create or replace.
-- HOW TO APPLY: npx supabase db push --remote

-- The user behind a Discord id (the reverse of lobble_discord_id in migration 029), or null.
create or replace function public.lobble_user_by_discord(p_id text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select uid from (
    select i.user_id as uid, 1 as pref
      from auth.identities i
     where i.provider = 'discord' and i.provider_id = p_id
    union all
    select u.id, 2 from auth.users u
     where u.raw_user_meta_data->>'provider_id' = p_id or u.raw_user_meta_data->>'sub' = p_id
  ) x
  where p_id ~ '^[0-9]{15,22}$'
  order by pref
  limit 1
$$;
revoke all on function public.lobble_user_by_discord(text) from public, anon, authenticated;

drop function if exists public.lobble_leaderboard(text);
create function public.lobble_leaderboard(p_period text default 'dag')
returns table (place int, name text, avatar_url text, total int, plays int, is_me boolean, profile_id text)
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
  )
  select (rank() over (order by s.total desc))::int as place,
         public.lobble_user_name(u.raw_user_meta_data) as name,
         nullif(u.raw_user_meta_data->>'avatar_url', '') as avatar_url,
         s.total,
         s.plays,
         s.user_id = auth.uid() as is_me,
         public.lobble_discord_id(s.user_id) as profile_id
    from sums s
    join auth.users u on u.id = s.user_id
   order by s.total desc, s.plays asc, name
   limit 100
$$;
revoke all on function public.lobble_leaderboard(text) from public, anon, authenticated;
grant execute on function public.lobble_leaderboard(text) to anon, authenticated;

create or replace function public.lobble_profile(p_id text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := case when nullif(p_id, '') is null then auth.uid() else public.lobble_user_by_discord(p_id) end;
  me boolean;
  meta jsonb;
  res jsonb;
begin
  if uid is null then
    return null;
  end if;
  me := uid = auth.uid();
  if not me and not exists (select 1 from public.lobble_plays where user_id = uid and total is not null) then
    return null;
  end if;
  select raw_user_meta_data into meta from auth.users where id = uid;

  with days as (
    select p.puzzle_date, p.total, p.guesses, z.number, z.rounds
      from public.lobble_plays p
      join public.lobble_puzzles z on z.puzzle_date = p.puzzle_date
     where p.user_id = uid and p.total is not null
  ),
  runs as (
    select puzzle_date, puzzle_date - (row_number() over (order by puzzle_date))::int as grp from days
  ),
  streaks as (
    select grp, count(*)::int as len, max(puzzle_date) as last_day from runs group by grp
  ),
  round_scores as (
    select r->>'type' as type, coalesce((d.guesses->(i - 1)::int->>'score')::int, 0) as score
      from days d, jsonb_array_elements(d.rounds) with ordinality as x(r, i)
  )
  select jsonb_build_object(
    'id', public.lobble_discord_id(uid),
    'name', public.lobble_user_name(meta),
    'avatar_url', nullif(meta->>'avatar_url', ''),
    'is_me', me,
    'played', (select count(*) from days),
    'average', (select round(avg(total))::int from days),
    'best', (select max(total) from days),
    'total_points', (select coalesce(sum(total), 0) from days),
    'streak', coalesce((select len from streaks
                         where last_day >= public.lobble_today_date() - 1
                         order by last_day desc limit 1), 0),
    'best_streak', coalesce((select max(len) from streaks), 0),
    'round_averages', coalesce((select jsonb_object_agg(type, avg_score)
                                  from (select type, round(avg(score))::int as avg_score
                                          from round_scores group by type) t), '{}'::jsonb),
    'history', coalesce((select jsonb_agg(h order by h.date desc)
                           from (select d.puzzle_date as date, d.number, d.total,
                                        (select jsonb_agg(jsonb_build_object(
                                                  'type', r->>'type',
                                                  'score', coalesce((d.guesses->(i - 1)::int->>'score')::int, 0))
                                                  order by i)
                                           from jsonb_array_elements(d.rounds) with ordinality as x(r, i)) as rounds
                                   from days d
                                  order by d.puzzle_date desc
                                  limit 30) h), '[]'::jsonb)
  ) into res;
  return res;
end;
$$;
revoke all on function public.lobble_profile(text) from public, anon, authenticated;
grant execute on function public.lobble_profile(text) to anon, authenticated;
