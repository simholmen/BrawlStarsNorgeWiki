-- supabase/migrations/036_lobble_test_plays.sql
--
-- Lobble test plays: games played while developing (localhost) or on the live site with ?test
-- are saved like any other play but flagged, so they never count anywhere.
--
-- The browser marks a test game by its player id: a test id is a uuid starting with 7e570000
-- (web/lib/lobble.ts, playerId()). No API signature changes. A test play:
--   - is always anonymous, even when the tester is logged in (so it never takes the account's one
--     play of the day, never reaches the leaderboard, stats, streaks or Discord, which all read
--     user_id), and is never claimed by an account on login;
--   - can't get a guest name, so it never shows on today's list either;
--   - has is_test = true, for counting real players:  ... where not is_test
--
-- Faking a test id only keeps your own game off the lists, so it needs no protection.

alter table public.lobble_plays add column if not exists is_test boolean not null default false;

create or replace function public.lobble_is_test_anon(p_anon uuid)
returns boolean
language sql
immutable
set search_path = ''
as $$ select p_anon is not null and left(p_anon::text, 8) = '7e570000' $$;

revoke all on function public.lobble_is_test_anon(uuid) from public, anon, authenticated;

-- As in 026, plus: a test id ignores the login and creates a flagged, anonymous play.
create or replace function public.lobble_find_play(p_date date, p_anon uuid, p_create boolean)
returns public.lobble_plays
language plpgsql
security definer
set search_path = ''
as $$
declare
  test boolean := public.lobble_is_test_anon(p_anon);
  uid uuid := case when public.lobble_is_test_anon(p_anon) then null else auth.uid() end;
  play public.lobble_plays;
  n int;
begin
  if uid is null and p_anon is null then
    raise exception 'Mangler spiller-id.' using errcode = '22023';
  end if;

  if uid is not null then
    select * into play from public.lobble_plays where puzzle_date = p_date and user_id = uid for update;
    if found then return play; end if;
    if p_anon is not null then
      update public.lobble_plays
         set user_id = uid
       where puzzle_date = p_date and anon_id = p_anon and user_id is null and not is_test
      returning * into play;
      if found then return play; end if;
    end if;
  else
    select * into play from public.lobble_plays
     where puzzle_date = p_date and anon_id = p_anon and user_id is null
       for update;
    if found then return play; end if;
    -- This browser's anonymous play was claimed by a user who has since logged out: it's theirs,
    -- and a fresh anonymous play would be a replay.
    if exists (select 1 from public.lobble_plays where puzzle_date = p_date and anon_id = p_anon) then
      raise exception 'Du har allerede spilt dagens Lobble. Logg inn for å se resultatet.' using errcode = 'P0001';
    end if;
  end if;

  if not p_create then return null; end if;

  select jsonb_array_length(rounds) into n from public.lobble_puzzles where puzzle_date = p_date;
  if n is null then
    raise exception 'Fant ikke dagens Lobble.' using errcode = 'P0002';
  end if;

  insert into public.lobble_plays (puzzle_date, user_id, anon_id, guesses, is_test)
  -- A user's play keeps the browser's anon id too (so logging out doesn't allow a second play),
  -- unless another user on this browser already used it today.
  values (p_date, uid,
          case when uid is not null and exists (select 1 from public.lobble_plays
                                                 where puzzle_date = p_date and anon_id = p_anon)
               then null else p_anon end,
          (select jsonb_agg(null::jsonb) from generate_series(1, n)),
          test)
  on conflict do nothing
  returning * into play;
  if not found then
    -- Lost a race with a second tab: use the row it made.
    return public.lobble_find_play(p_date, p_anon, false);
  end if;
  return play;
end;
$$;

revoke all on function public.lobble_find_play(date, uuid, boolean) from public, anon, authenticated;

-- As in 026, plus: a test play is never taken over by an account.
create or replace function public.lobble_claim(p_anon uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  d date := public.lobble_today_date();
begin
  if uid is null then
    raise exception 'Du må være logget inn.' using errcode = '42501';
  end if;
  if p_anon is null or public.lobble_is_test_anon(p_anon)
     or exists (select 1 from public.lobble_plays where puzzle_date = d and user_id = uid) then
    return false;
  end if;
  update public.lobble_plays set user_id = uid
   where puzzle_date = d and anon_id = p_anon and user_id is null and not is_test;
  return found;
end;
$$;

-- As in 032, plus: test plays can't get a name (so they stay off today's list).
create or replace function public.lobble_set_guest_name(p_anon uuid, p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  n text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  play_id uuid;
begin
  if public.lobble_is_test_anon(p_anon) then
    raise exception 'Testspill kommer ikke på topplista.';
  end if;
  if auth.uid() is not null then
    raise exception 'Du er innlogget, så du står på topplista med Discord-navnet ditt.';
  end if;
  if char_length(n) < 2 or char_length(n) > 20 or n !~ '^[[:alnum:] ._-]+$' or n !~ '[[:alnum:]]' then
    raise exception 'Navnet må være 2–20 tegn: bokstaver, tall, mellomrom, punktum, bindestrek eller understrek.';
  end if;
  select id into play_id
    from public.lobble_plays
   where puzzle_date = public.lobble_today_date() and anon_id = p_anon and user_id is null
     and total is not null and not is_test
   for update;
  if play_id is null then
    raise exception 'Fullfør dagens Lobble først.';
  end if;
  update public.lobble_plays set guest_name = n where id = play_id;
  return n;
end;
$$;
