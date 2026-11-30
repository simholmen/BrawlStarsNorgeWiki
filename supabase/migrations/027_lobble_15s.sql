-- supabase/migrations/027_lobble_15s.sql
--
-- Lobble: 15 seconds on every round (was 10 s for Hvem er best? and Nærmest; Gjett brawleren
-- was already 15 s per guess). The 2 s grace stays. Applies to rounds opened from now on, and to
-- rounds already running (the limit is read when a guess arrives).
--
-- SAFETY / RE-RUNNABILITY: create or replace only.
-- HOW TO APPLY: npx supabase db push --remote

create or replace function public.lobble_limit_ms(p_type text)
returns int
language sql
immutable
set search_path = ''
as $$ select 15000 $$;

revoke all on function public.lobble_limit_ms(text) from public, anon, authenticated;
