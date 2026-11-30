-- Tests for 031_lobble_profile.sql. Run with tools/run_sql_test.sh (BEGIN ... ROLLBACK), e.g.
-- before applying:  tools/run_sql_test.sh supabase/tests/031_lobble_profile.sql supabase/migrations/031_lobble_profile.sql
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

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare v jsonb; r record;
begin
  -- By identity: Disc En, 2 days in a row.
  v := public.lobble_profile('111111111111111111');
  if v->>'name' <> 'Disc En' or (v->>'played')::int <> 2 or (v->>'average')::int <> 140 or (v->>'best')::int <> 180
     or (v->>'streak')::int <> 2 or (v->>'is_me')::boolean or jsonb_array_length(v->'history') <> 2
     or (v->'history'->0->>'total')::int <> 180 or (v->'history'->0->'rounds'->1->>'score')::int <> 80
     or (v->'round_averages'->>'closest')::int <> 70 then
    raise exception 'FAIL profile 1: %', v;
  end if;
  if v::text like '%example.invalid%' or v::text like '%00000000-0000-4000%' then raise exception 'FAIL leak: %', v; end if;
  -- By metadata provider_id.
  v := public.lobble_profile('222222222222222222');
  if (v->>'played')::int <> 2 or (v->>'streak')::int <> 1 then raise exception 'FAIL profile 2: %', v; end if;
  -- Unknown, junk, and own profile when logged out.
  if public.lobble_profile('999999999999999999') is not null or public.lobble_profile('abc') is not null
     or public.lobble_profile(null) is not null then
    raise exception 'FAIL should be null';
  end if;
  select * into r from public.lobble_leaderboard('dag') where name = 'Disc En';
  if r.profile_id <> '111111111111111111' then raise exception 'FAIL leaderboard profile_id: %', r; end if;
end $$;
reset role;

-- Own profile while logged in.
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000f001"}', true);
do $$
declare v jsonb;
begin
  v := public.lobble_profile(null);
  if not (v->>'is_me')::boolean or v->>'id' <> '111111111111111111' then raise exception 'FAIL own profile: %', v; end if;
  if not (public.lobble_profile('111111111111111111')->>'is_me')::boolean then raise exception 'FAIL is_me by id'; end if;
end $$;
reset role;
select 'ok' as result;
