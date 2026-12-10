-- supabase/migrations/051_leaderboard_screenshots.sql
--
-- Screenshots of the local (NO) leaderboard through the years, for the timeline on /wiki/
-- ("Leaderboardet gjennom årene"). Editors add them from /wiki/skjermbilder/, usually from a phone:
-- the image goes to the existing wiki-images bucket (migration 019), the row here says when it was
-- taken and what it shows.
--
--   - Everyone can read (the timeline is public). Only editors (public.is_editor()) may add, change
--     or remove rows.
--   - image_url is a file in this site's docs/images/ or the wiki-images bucket, nothing else.
--   - Deleting a row leaves the file in the bucket, as everywhere else (019).
--
-- SAFETY / RE-RUNNABILITY: create table if not exists, drop policy if exists.
-- HOW TO APPLY: npx supabase db push --remote

create table if not exists public.leaderboard_screenshots (
  id          bigint generated always as identity primary key,
  taken_on    date not null check (taken_on between date '2017-01-01' and current_date + 1),
  -- Shown instead of the date when it isn't known exactly ("Sommeren 2017").
  label       text check (char_length(label) between 1 and 40),
  caption     text check (char_length(caption) between 1 and 200),
  image_url   text not null check (
    image_url ~ '^/images/[A-Za-z0-9_./-]+\.(jpg|jpeg|png|webp|gif)$'
    or image_url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/wiki-images/[0-9]{4}-[0-9]{2}/[a-z0-9-]{8,64}\.(jpg|png|webp|gif)$'
  ),
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

create index if not exists leaderboard_screenshots_taken_on on public.leaderboard_screenshots (taken_on, id);

alter table public.leaderboard_screenshots enable row level security;

drop policy if exists "leaderboard_screenshots_select" on public.leaderboard_screenshots;
create policy "leaderboard_screenshots_select"
  on public.leaderboard_screenshots for select to anon, authenticated
  using (true);

drop policy if exists "leaderboard_screenshots_insert_editors" on public.leaderboard_screenshots;
create policy "leaderboard_screenshots_insert_editors"
  on public.leaderboard_screenshots for insert to authenticated
  with check ((select public.is_editor()));

drop policy if exists "leaderboard_screenshots_update_editors" on public.leaderboard_screenshots;
create policy "leaderboard_screenshots_update_editors"
  on public.leaderboard_screenshots for update to authenticated
  using ((select public.is_editor()))
  with check ((select public.is_editor()));

drop policy if exists "leaderboard_screenshots_delete_editors" on public.leaderboard_screenshots;
create policy "leaderboard_screenshots_delete_editors"
  on public.leaderboard_screenshots for delete to authenticated
  using ((select public.is_editor()));

revoke all on public.leaderboard_screenshots from anon, authenticated;
grant select on public.leaderboard_screenshots to anon, authenticated;
grant insert, update, delete on public.leaderboard_screenshots to authenticated;
grant all on public.leaderboard_screenshots to service_role;

-- The first two, from the repo's docs/images (added again only if missing).
insert into public.leaderboard_screenshots (taken_on, caption, image_url, created_by)
select v.taken_on, v.caption, v.image_url, null
  from (values
    (date '2017-06-16', 'Zimma er nummer 1 i Norge med 328 trofeer', '/images/zimma_nr1_2017.jpg'),
    (date '2023-08-05', 'Lobb er nummer 1 med 62 474 trofeer', '/images/leaderboard/2023-08-05.jpg')
  ) as v(taken_on, caption, image_url)
 where not exists (select 1 from public.leaderboard_screenshots s where s.image_url = v.image_url);
