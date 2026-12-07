-- supabase/migrations/047_lobble_badges.sql
--
-- Lobble badges on person pages (web/lib/lobbleBadges.ts): per logged-in player, over finished
-- days (before today):
--   points   all points
--   wins     days as #1, same rules as "Flest #1" (039): a shared first place counts
--   months   finished months with the most points, [{"month": "2026-12", "points": 9000}, ...];
--            a tie gives it to both. From December 2026: November had only one puzzle day.
-- Points and wins are already public on the Lobble leaderboards. No names.
--
-- SAFETY / RE-RUNNABILITY: create or replace. Changes no data.
-- HOW TO APPLY: npx supabase db push --remote

create or replace function public.lobble_badge_stats()
returns table (user_id uuid, points int, wins int, months jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  with finished as (
    select p.user_id, p.puzzle_date, p.total,
           rank() over (partition by p.puzzle_date order by p.total desc) as place
      from public.lobble_plays p
     where p.user_id is not null and p.total is not null and not p.is_test
       and p.puzzle_date < public.lobble_today_date()
  ),
  month_sums as (
    select f.user_id, date_trunc('month', f.puzzle_date::timestamp)::date as month, sum(f.total)::int as points
      from finished f
     where f.puzzle_date >= date '2026-12-01'
       and f.puzzle_date < date_trunc('month', public.lobble_today_date()::timestamp)::date
     group by 1, 2
  ),
  month_places as (
    select m.*, rank() over (partition by m.month order by m.points desc) as place from month_sums m
  ),
  month_wins as (
    select m.user_id,
           jsonb_agg(jsonb_build_object('month', to_char(m.month, 'YYYY-MM'), 'points', m.points) order by m.month) as months
      from month_places m
     where m.place = 1
     group by m.user_id
  )
  select f.user_id, sum(f.total)::int, (count(*) filter (where f.place = 1))::int,
         coalesce((select w.months from month_wins w where w.user_id = f.user_id), '[]'::jsonb)
    from finished f
   group by f.user_id
$$;

revoke all on function public.lobble_badge_stats() from public;
grant execute on function public.lobble_badge_stats() to anon, authenticated;
