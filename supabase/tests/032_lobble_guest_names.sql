-- Tests for 032_lobble_guest_names.sql. Run with tools/run_sql_test.sh (BEGIN ... ROLLBACK), e.g.
-- before applying:  tools/run_sql_test.sh supabase/tests/032_lobble_guest_names.sql supabase/migrations/032_lobble_guest_names.sql

delete from public.lobble_puzzles where puzzle_date >= (now() at time zone 'Europe/Oslo')::date - 3;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values ('00000000-0000-4000-8000-00000000e001', '00000000-0000-0000-0000-000000000000', 'authenticated',
        'authenticated', 'test-guest1@example.invalid', '{"full_name":"Innlogget"}', '{}', now(), now());

insert into public.lobble_puzzles (puzzle_date, number, rounds, answers)
select (now() at time zone 'Europe/Oslo')::date - n, 990200 + n, '[{"type":"closest"}]', '[{}]' from generate_series(0, 1) n;

insert into public.lobble_plays (puzzle_date, user_id, anon_id, guesses, total, finished_at) values
  ((now() at time zone 'Europe/Oslo')::date, '00000000-0000-4000-8000-00000000e001', null, '[{"score":80,"done":true}]', 80, now()),
  ((now() at time zone 'Europe/Oslo')::date, null, '00000000-0000-4000-8000-0000000e0a01', '[{"score":90,"done":true}]', 90, now()),
  ((now() at time zone 'Europe/Oslo')::date, null, '00000000-0000-4000-8000-0000000e0a02', '[{"score":70}]', null, null),
  ((now() at time zone 'Europe/Oslo')::date - 1, null, '00000000-0000-4000-8000-0000000e0a03', '[{"score":99,"done":true}]', 99, now());

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare
  g1 uuid := '00000000-0000-4000-8000-0000000e0a01';
  n int;
  r record;
begin
  -- No name yet: not on the list.
  select count(*) into n from public.lobble_leaderboard('dag', g1) where is_guest;
  if n <> 0 then raise exception 'FAIL unnamed guest listed'; end if;

  if public.lobble_set_guest_name(g1, '  Ørjan   the  Great ') <> 'Ørjan the Great' then raise exception 'FAIL name cleanup'; end if;
  select * into r from public.lobble_leaderboard('dag', g1) where is_guest;
  if r.name <> 'Ørjan the Great' or r.place <> 1 or not r.is_me or r.profile_id is not null then
    raise exception 'FAIL guest row: %', r;
  end if;
  select * into r from public.lobble_leaderboard('dag', null) where is_guest;
  if r.is_me then raise exception 'FAIL is_me without anon'; end if;
  select * into r from public.lobble_leaderboard('dag') where name = 'Innlogget';
  if r.place <> 2 or r.is_guest then raise exception 'FAIL logged-in row: %', r; end if;
  -- Week and month: logged-in only.
  select count(*) into n from public.lobble_leaderboard('uke', g1) where is_guest;
  if n <> 0 then raise exception 'FAIL guest on week list'; end if;
  -- Play view shows the name.
  if public.lobble_today(g1)->>'guest_name' <> 'Ørjan the Great' then raise exception 'FAIL play view'; end if;

  -- Bad names, unfinished play, yesterday's play, unknown browser.
  begin perform public.lobble_set_guest_name(g1, 'x'); raise exception 'FAIL short';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.lobble_set_guest_name(g1, '<script>'); raise exception 'FAIL chars';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.lobble_set_guest_name(g1, repeat('a', 21)); raise exception 'FAIL long';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.lobble_set_guest_name('00000000-0000-4000-8000-0000000e0a02', 'Halv'); raise exception 'FAIL unfinished';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.lobble_set_guest_name('00000000-0000-4000-8000-0000000e0a03', 'Igår'); raise exception 'FAIL yesterday';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
reset role;

-- Logged in: can't set a guest name; claiming makes it the account's row.
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000e001"}', true);
do $$ begin
  begin perform public.lobble_set_guest_name('00000000-0000-4000-8000-0000000e0a01', 'Snik'); raise exception 'FAIL logged in';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
reset role;
select 'ok' as result;
