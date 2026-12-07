-- supabase/migrations/045_wiki_contributors.sql
--
-- Contributor badges on person pages (web/lib/contributors.ts): how many saves each account has
-- made on person and club pages. `revisions` itself is only readable by editors; this gives
-- everyone the counts, without names or what was edited.
--
-- SAFETY / RE-RUNNABILITY: create or replace. Changes no data.
-- HOW TO APPLY: npx supabase db push --remote

create or replace function public.wiki_contributors()
returns table (user_id uuid, saves int)
language sql
stable
security definer
set search_path = ''
as $$
  select r.user_id, count(distinct r.tx_id)::int
  from public.revisions r
  where r.user_id is not null
  group by r.user_id
$$;

revoke all on function public.wiki_contributors() from public;
grant execute on function public.wiki_contributors() to anon, authenticated;
