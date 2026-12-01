-- supabase/migrations/039_lobble_win_leaderboard.sql
--
-- "Flest #1" on the Lobble leaderboard: logged-in players ranked by how many FINISHED days (before
-- today) they were #1 on the daily list, all time. Same placing rules as the profile's wins
-- (migration 037/038): among logged-in players with a finished play, a shared first place counts.
-- Same columns as lobble_leaderboard so the page can show it in the same table:
--   total = days won, plays = days played. Only players with at least one win are listed.
--
-- SAFETY / RE-RUNNABILITY: create or replace.
-- HOW TO APPLY: npx supabase db push --remote

create or replace function public.lobble_win_leaderboard()
returns table (place int, name text, avatar_url text, total int, plays int, is_me boolean, profile_id text,
               is_guest boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with finished as (
    select p.puzzle_date, p.user_id, p.total
      from public.lobble_plays p
     where p.user_id is not null and p.total is not null
       and p.puzzle_date < public.lobble_today_date()
  ),
  day_places as (
    select user_id, rank() over (partition by puzzle_date order by total desc) as place
      from finished
  ),
  counts as (
    select user_id,
           (count(*) filter (where place = 1))::int as wins,
           count(*)::int as plays
      from day_places
     group by user_id
  )
  select (rank() over (order by c.wins desc))::int as place,
         public.lobble_user_name(u.raw_user_meta_data) as name,
         nullif(u.raw_user_meta_data->>'avatar_url', '') as avatar_url,
         c.wins as total,
         c.plays,
         coalesce(c.user_id = auth.uid(), false) as is_me,
         public.lobble_discord_id(c.user_id) as profile_id,
         false as is_guest
    from counts c
    join auth.users u on u.id = c.user_id
   where c.wins > 0
   order by c.wins desc, c.plays asc, name
   limit 100
$$;
revoke all on function public.lobble_win_leaderboard() from public, anon, authenticated;
grant execute on function public.lobble_win_leaderboard() to anon, authenticated;
