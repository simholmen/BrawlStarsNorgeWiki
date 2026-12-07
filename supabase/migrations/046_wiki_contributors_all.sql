-- supabase/migrations/046_wiki_contributors_all.sql
--
-- Contributor badges: count everything an account does on the wiki, not just page saves (045).
--
--   edits     saves on person and club pages, plus players on the ranked and Topplister rosters the
--             account was the last to change (only the last change is stored)
--   players   players added to the ranked and Topplister rosters
--   images    uploaded images
--
-- Still only counts, no names or content.
--
-- SAFETY / RE-RUNNABILITY: drops and recreates 045's function (new columns). Changes no data.
-- HOW TO APPLY: npx supabase db push --remote

drop function if exists public.wiki_contributors();

create function public.wiki_contributors()
returns table (user_id uuid, edits int, players int, images int)
language sql
stable
security definer
set search_path = ''
as $$
  with rosters as (
    select created_by, updated_by, created_at, updated_at from public.ranked_profiles
    union all
    select created_by, updated_by, created_at, updated_at from public.toplist_players
  ),
  counts as (
    select r.user_id, count(distinct r.tx_id) as edits, 0 as players, 0 as images
      from public.revisions r group by r.user_id
    union all
    select updated_by, count(*), 0, 0 from rosters where updated_at > created_at group by updated_by
    union all
    select created_by, 0, count(*), 0 from rosters group by created_by
    union all
    select o.owner, 0, 0, count(*) from storage.objects o where o.bucket_id = 'wiki-images' group by o.owner
  )
  select c.user_id, sum(c.edits)::int, sum(c.players)::int, sum(c.images)::int
  from counts c
  where c.user_id is not null
  group by c.user_id
$$;

revoke all on function public.wiki_contributors() from public;
grant execute on function public.wiki_contributors() to anon, authenticated;
