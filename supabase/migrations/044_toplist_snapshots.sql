-- supabase/migrations/044_toplist_snapshots.sql
--
-- The yearly archive of Topplister (/topplister/arkiv/): one frozen copy per year, taken by the
-- daily rankedstats/toplists.py run on 31 December (or the first good run in the week after).
--
-- `data` holds the rows the page builds its lists from (toplist_stats, names, minis, rank tiers,
-- brawler catalogue), not the finished lists: the names and numbers stay as they were that day,
-- and the same code (web/lib/toplistsBuild.ts) draws both the live page and the archive.
--
-- Everyone reads; only the script (service role) writes.
--
-- SAFETY / RE-RUNNABILITY: if-not-exists / drop-then-create.
-- HOW TO APPLY: npx supabase db push --remote

create table if not exists public.toplist_snapshots (
  year      int primary key,
  taken_at  timestamptz not null default now(),
  data      jsonb not null
);

alter table public.toplist_snapshots enable row level security;

drop policy if exists "toplist_snapshots_select" on public.toplist_snapshots;
create policy "toplist_snapshots_select"
  on public.toplist_snapshots for select to anon, authenticated
  using (true);

revoke all on public.toplist_snapshots from anon, authenticated;
grant select on public.toplist_snapshots to anon, authenticated;
grant all on public.toplist_snapshots to service_role;
