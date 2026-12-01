-- supabase/migrations/040_lobble_profile_play.sql
--
-- See a player's guesses for one day from their Lobble profile: the same result screen as after
-- playing (lobble_play_view), for a logged-in player's finished play.
--
--   lobble_profile_play(p_id, p_date, p_anon)
--     p_id    Discord id, or null for your own profile (as lobble_profile).
--     p_date  the puzzle day.
--     p_anon  this browser's player id, so a guest who finished today counts as having played.
--   Returns null if there is no finished play by that player that day.
--   No spoilers: today's answers are only shown to someone who has finished today's Lobble
--   themselves (or to the player); anyone else gets {"locked": true, "date": ...}. Earlier days are
--   open to everyone, like the answers in the Discord recap.
--
-- SAFETY / RE-RUNNABILITY: create or replace.
-- HOW TO APPLY: npx supabase db push --remote

create or replace function public.lobble_profile_play(p_id text, p_date date, p_anon uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := case when nullif(p_id, '') is null then auth.uid() else public.lobble_user_by_discord(p_id) end;
  play public.lobble_plays;
begin
  if uid is null or p_date is null then
    return null;
  end if;
  select * into play from public.lobble_plays
   where user_id = uid and puzzle_date = p_date and total is not null;
  if play.id is null then
    return null;
  end if;

  if p_date >= public.lobble_today_date()
     and uid is distinct from auth.uid()
     and not exists (
       select 1 from public.lobble_plays v
        where v.puzzle_date = p_date and v.total is not null
          and (v.user_id = auth.uid()
               or (auth.uid() is null and p_anon is not null and v.anon_id = p_anon and not v.is_test))) then
    return jsonb_build_object('locked', true, 'date', p_date);
  end if;

  return public.lobble_play_view(p_date, play);
end;
$$;
revoke all on function public.lobble_profile_play(text, date, uuid) from public, anon, authenticated;
grant execute on function public.lobble_profile_play(text, date, uuid) to anon, authenticated;
