-- supabase/migrations/035_toplist_ranked_elo.sql
--
-- Current ranked elo (rankedElo in the API) on toplist_stats, for Lobble's "Nærmest" rounds.
-- Topplister only had the all-time highest elo, which it adjusts (see toplistsBuild.ts), so the
-- number players actually know wasn't stored. Written by rankedstats/toplists.py (daily) and the
-- 30-min ranked ingest, like the other columns.
--
-- SAFETY / RE-RUNNABILITY: add column if not exists only.
-- HOW TO APPLY: npx supabase db push --remote

alter table public.toplist_stats add column if not exists ranked_elo int;
