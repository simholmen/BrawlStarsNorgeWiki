-- supabase/migrations/038_lobble_profile_wins_fix.sql
--
-- Fixes lobble_profile from migration 037: the week and month placings ranked by sum(total) over
-- a partition on date_trunc(...), which Postgres doesn't match to the GROUP BY on
-- date_trunc(...)::date, so every profile failed with 42803. The sums are now done first and
-- ranked in a separate step. Otherwise identical to 037.
--
-- SAFETY / RE-RUNNABILITY: create or replace (same signature and grants).
-- HOW TO APPLY: npx supabase db push --remote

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

  with finished as (
    select p.puzzle_date, p.user_id, p.total
      from public.lobble_plays p
     where p.user_id is not null and p.total is not null
  ),
  day_places as (
    select puzzle_date, user_id,
           (rank() over (partition by puzzle_date order by total desc))::int as place,
           (count(*) over (partition by puzzle_date))::int as players
      from finished
  ),
  week_sums as (
    select date_trunc('week', puzzle_date)::date as since, user_id, sum(total) as total
      from finished
     group by 1, 2
  ),
  week_places as (
    select since, user_id, rank() over (partition by since order by total desc) as place from week_sums
  ),
  month_sums as (
    select date_trunc('month', puzzle_date)::date as since, user_id, sum(total) as total
      from finished
     group by 1, 2
  ),
  month_places as (
    select since, user_id, rank() over (partition by since order by total desc) as place from month_sums
  ),
  days as (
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
    'wins', jsonb_build_object(
      'day', (select count(*) from day_places
               where user_id = uid and place = 1 and puzzle_date < public.lobble_today_date()),
      'week', (select count(*) from week_places
                where user_id = uid and place = 1
                  and since < date_trunc('week', public.lobble_today_date())::date),
      'month', (select count(*) from month_places
                 where user_id = uid and place = 1
                   and since < date_trunc('month', public.lobble_today_date())::date)),
    'best_place', (select min(place) from day_places
                    where user_id = uid and puzzle_date < public.lobble_today_date()),
    'round_averages', coalesce((select jsonb_object_agg(type, avg_score)
                                  from (select type, round(avg(score))::int as avg_score
                                          from round_scores group by type) t), '{}'::jsonb),
    'history', coalesce((select jsonb_agg(h order by h.date desc)
                           from (select d.puzzle_date as date, d.number, d.total,
                                        dp.place, dp.players,
                                        (select jsonb_agg(jsonb_build_object(
                                                  'type', r->>'type',
                                                  'score', coalesce((d.guesses->(i - 1)::int->>'score')::int, 0))
                                                  order by i)
                                           from jsonb_array_elements(d.rounds) with ordinality as x(r, i)) as rounds
                                   from days d
                                   left join day_places dp on dp.puzzle_date = d.puzzle_date and dp.user_id = uid
                                  order by d.puzzle_date desc
                                  limit 30) h), '[]'::jsonb)
  ) into res;
  return res;
end;
$$;
revoke all on function public.lobble_profile(text) from public, anon, authenticated;
grant execute on function public.lobble_profile(text) to anon, authenticated;
