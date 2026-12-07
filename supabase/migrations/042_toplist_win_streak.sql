-- supabase/migrations/042_toplist_win_streak.sql
--
-- "Lengste win streak" on /topplister/: the account's longest win streak with one brawler
-- (the highest maxWinStreak over its brawlers in the API), and which brawler it was.
-- Written by rankedstats/toplists.py (daily) and the 30-min ranked ingest, like the other columns.
--
-- Apply BEFORE deploying the code: the page selects these columns and the scripts write them.
--
-- SAFETY / RE-RUNNABILITY: add column if not exists only.
-- HOW TO APPLY: npx supabase db push --remote

alter table public.toplist_stats add column if not exists best_win_streak int;
alter table public.toplist_stats add column if not exists best_win_streak_brawler text;
