-- supabase/migrations/043_toplist_prestige3.sql
--
-- "Prestige 3" on /topplister/: how many of the account's brawlers are prestige 3 or higher
-- (prestigeLevel in the API), i.e. have reached 3000 trophies.
-- Written by rankedstats/toplists.py (daily) and the 30-min ranked ingest, like the other columns.
--
-- Apply BEFORE deploying the code: the page selects this column and the scripts write it.
--
-- SAFETY / RE-RUNNABILITY: add column if not exists only.
-- HOW TO APPLY: npx supabase db push --remote

alter table public.toplist_stats add column if not exists prestige3_brawlers int;
