-- Tests for 029_lobble_discord.sql. Run with tools/run_sql_test.sh (BEGIN ... ROLLBACK), e.g.
-- before applying:  tools/run_sql_test.sh supabase/tests/029_lobble_discord.sql supabase/migrations/029_lobble_discord.sql
--
-- Real puzzles and plays on the test days are removed first (inside the rolled-back transaction).

delete from public.lobble_puzzles where puzzle_date >= (now() at time zone 'Europe/Oslo')::date - 6;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data,
                        created_at, updated_at)
values
  ('00000000-0000-4000-8000-00000000f001', '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'test-disc1@example.invalid',
   '{"full_name":"disc1","custom_claims":{"global_name":"Disc En"},"avatar_url":"https://x.invalid/1.png"}', '{}', now(), now()),
  ('00000000-0000-4000-8000-00000000f002', '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'test-disc2@example.invalid', '{"full_name":"disc2","provider_id":"222222222222222222"}', '{}', now(), now()),
  ('00000000-0000-4000-8000-00000000f003', '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'test-disc3@example.invalid', '{"full_name":"disc3"}', '{}', now(), now());

insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
values ('111111111111111111', '00000000-0000-4000-8000-00000000f001', '{"sub":"111111111111111111"}', 'discord', now(), now());

insert into public.lobble_puzzles (puzzle_date, number, rounds, answers)
select d, 990100 + n, '[{"type":"closest"},{"type":"closest"}]', '[{},{}]'
  from (values (0), (1), (5)) v(n),
       lateral (select (now() at time zone 'Europe/Oslo')::date - v.n as d) x;

-- Today: Disc En 180 (also played yesterday: streak 2), disc2 120, disc3 90, one anonymous.
-- 5 days ago: an old play that must not be posted now.
insert into public.lobble_plays (id, puzzle_date, user_id, anon_id, guesses, total, finished_at) values
  ('00000000-0000-4000-8000-0000000d0001', (now() at time zone 'Europe/Oslo')::date, '00000000-0000-4000-8000-00000000f001', null,
   '[{"score":100,"done":true},{"score":80,"done":true}]', 180, now()),
  ('00000000-0000-4000-8000-0000000d0002', (now() at time zone 'Europe/Oslo')::date - 1, '00000000-0000-4000-8000-00000000f001', null,
   '[{"score":50,"done":true},{"score":50,"done":true}]', 100, now() - interval '1 day'),
  ('00000000-0000-4000-8000-0000000d0003', (now() at time zone 'Europe/Oslo')::date, '00000000-0000-4000-8000-00000000f002', null,
   '[{"score":60,"done":true},{"score":60,"done":true}]', 120, now()),
  ('00000000-0000-4000-8000-0000000d0004', (now() at time zone 'Europe/Oslo')::date, '00000000-0000-4000-8000-00000000f003', null,
   '[{"score":45,"done":true},{"score":45,"done":true}]', 90, now()),
  ('00000000-0000-4000-8000-0000000d0005', (now() at time zone 'Europe/Oslo')::date, null, '00000000-0000-4000-8000-0000000a0099',
   '[{"score":100,"done":true},{"score":100,"done":true}]', 200, now()),
  ('00000000-0000-4000-8000-0000000d0006', (now() at time zone 'Europe/Oslo')::date - 5, '00000000-0000-4000-8000-00000000f002', null,
   '[{"score":1,"done":true},{"score":1,"done":true}]', 2, now() - interval '5 days');

-- ---------------------------------------------------------------- not through the API
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin
  begin perform public.lobble_unannounced(array['900000000000000001']);
    raise exception 'FAIL anon can call lobble_unannounced';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.lobble_announcements;
    raise exception 'FAIL anon can read lobble_announcements';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-00000000f001","role":"authenticated"}', true);
do $$ begin
  begin perform public.lobble_mark_announced('[]');
    raise exception 'FAIL authenticated can call lobble_mark_announced';
  exception when insufficient_privilege then null; end;
  begin perform public.lobble_recap('900000000000000001', current_date);
    raise exception 'FAIL authenticated can call lobble_recap';
  exception when insufficient_privilege then null; end;
end $$;

-- ---------------------------------------------------------------- the script (service role)
reset role;
set local role service_role;
do $$
declare
  g1 text := '900000000000000001';
  g2 text := '900000000000000002';
  d date := (now() at time zone 'Europe/Oslo')::date;
  rows jsonb;
  one jsonb;
  rec jsonb;
begin
  rows := public.lobble_unannounced(array[g1, g2]);
  -- Today's 3 logged-in plays + yesterday's; not the anonymous one, not the 5-day-old one.
  if jsonb_array_length(rows) <> 4 then raise exception 'FAIL unannounced count: %', rows; end if;
  if rows::text like '%0000000d0005%' or rows::text like '%0000000d0006%' then
    raise exception 'FAIL anonymous or old play listed: %', rows;
  end if;

  select e into one from jsonb_array_elements(rows) e where e->>'play_id' = '00000000-0000-4000-8000-0000000d0001';
  if one->>'discord_id' <> '111111111111111111' or one->>'name' <> 'Disc En' or (one->>'total')::int <> 180
     or (one->>'max')::int <> 200 or one->'scores' <> '[100, 80]'::jsonb or (one->>'streak')::int <> 2
     or jsonb_array_length(one->'pending_guilds') <> 2 then
    raise exception 'FAIL play row: %', one;
  end if;
  select e into one from jsonb_array_elements(rows) e where e->>'play_id' = '00000000-0000-4000-8000-0000000d0003';
  if one->>'discord_id' <> '222222222222222222' then raise exception 'FAIL id from metadata: %', one; end if;
  select e into one from jsonb_array_elements(rows) e where e->>'play_id' = '00000000-0000-4000-8000-0000000d0004';
  if one->>'discord_id' is not null then raise exception 'FAIL made-up discord id: %', one; end if;

  -- Server 1: Disc En and disc2 posted, disc3 not a member. Server 2: nothing yet.
  if public.lobble_mark_announced(jsonb_build_array(
       jsonb_build_object('play_id', '00000000-0000-4000-8000-0000000d0001', 'guild_id', g1, 'status', 'posted', 'message_id', '1'),
       jsonb_build_object('play_id', '00000000-0000-4000-8000-0000000d0003', 'guild_id', g1, 'status', 'posted', 'message_id', '2'),
       jsonb_build_object('play_id', '00000000-0000-4000-8000-0000000d0004', 'guild_id', g1, 'status', 'not_member'),
       jsonb_build_object('play_id', '00000000-0000-4000-8000-0000000d0002', 'guild_id', g1, 'status', 'not_member'))) <> 4 then
    raise exception 'FAIL mark count';
  end if;
  -- Marking again changes nothing.
  if public.lobble_mark_announced(jsonb_build_array(
       jsonb_build_object('play_id', '00000000-0000-4000-8000-0000000d0001', 'guild_id', g1, 'status', 'not_member'))) <> 0 then
    raise exception 'FAIL mark twice';
  end if;

  rows := public.lobble_unannounced(array[g1]);
  if jsonb_array_length(rows) <> 0 then raise exception 'FAIL still pending for g1: %', rows; end if;
  rows := public.lobble_unannounced(array[g1, g2]);
  if jsonb_array_length(rows) <> 4 or rows->0->'pending_guilds' <> jsonb_build_array(g2) then
    raise exception 'FAIL pending for g2: %', rows;
  end if;

  -- Recap for server 1, today: only the posted plays (not disc3, not the anonymous 200).
  rec := public.lobble_recap(g1, d);
  if (rec->>'players')::int <> 2 or (rec->>'average')::int <> 150 or rec->'top'->0->>'name' <> 'Disc En'
     or (rec->'top'->1->>'place')::int <> 2 or (rec->>'already_posted')::boolean then
    raise exception 'FAIL recap: %', rec;
  end if;
  if (public.lobble_recap(g2, d)->>'players')::int <> 0 then raise exception 'FAIL recap other server'; end if;
  if not public.lobble_mark_recap(g1, d, '3') then raise exception 'FAIL mark recap'; end if;
  if public.lobble_mark_recap(g1, d, '4') then raise exception 'FAIL recap marked twice'; end if;
  if not (public.lobble_recap(g1, d)->>'already_posted')::boolean then raise exception 'FAIL already_posted'; end if;
end $$;

reset role;
select 'ok' as result;
