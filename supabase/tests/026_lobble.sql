-- Tests for 026_lobble.sql. Run with tools/run_sql_test.sh (BEGIN ... ROLLBACK), e.g. before
-- applying:  tools/run_sql_test.sh supabase/tests/026_lobble.sql supabase/migrations/026_lobble.sql
--
-- Time is simulated by moving a round's clock_at into the past (as the table owner), not by
-- sleeping.

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data,
                        created_at, updated_at)
values
  ('00000000-0000-4000-8000-00000000e001', '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'test-lobble1@example.invalid',
   '{"full_name":"lobbler1","custom_claims":{"global_name":"Lobbler En"},"avatar_url":"https://x.invalid/a.png"}', '{}', now(), now()),
  ('00000000-0000-4000-8000-00000000e002', '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'test-lobble2@example.invalid', '{"full_name":"lobbler2"}', '{}', now(), now());

-- A puzzle for today with one round of each type, and one for yesterday. Real puzzles on those
-- days are removed first (only inside this test's transaction, which is rolled back).
delete from public.lobble_puzzles
 where puzzle_date in ((now() at time zone 'Europe/Oslo')::date, (now() at time zone 'Europe/Oslo')::date - 1);
insert into public.lobble_puzzles (puzzle_date, number, rounds, answers) values
  ((now() at time zone 'Europe/Oslo')::date, 990002,
   '[
     {"type":"best","metric":"winrate","category":{"kind":"brawler","key":"16000000","label":"Shelly"},"min_sets":10,
      "options":[{"tag":"#AAA","name":"A"},{"tag":"#BBB","name":"B"},{"tag":"#CCC","name":"C"},{"tag":"#DDD","name":"D"},{"tag":"#EEE","name":"E"},{"tag":"#FFF","name":"F"}]},
     {"type":"closest","stat":"wins_solo","label":"solo-seiere","target":5000,
      "options":[{"tag":"#AAA","name":"A"},{"tag":"#BBB","name":"B"},{"tag":"#CCC","name":"C"}]},
     {"type":"brawler","player":{"tag":"#AAA","name":"A"},"sets":42,"winrate":0.64,"max_guesses":5,
      "options":[{"id":16000000,"name":"Shelly","class":"Damage Dealer"},{"id":16000001,"name":"Colt","class":"Damage Dealer"},
                 {"id":16000002,"name":"Bull","class":"Tank"},{"id":16000003,"name":"Brock","class":"Marksman"},
                 {"id":16000004,"name":"Rico","class":"Damage Dealer"},{"id":16000005,"name":"Spike","class":"Damage Dealer"}]}
    ]',
   '[
     {"ranking":[{"tag":"#AAA","name":"A","sets":20,"wins":15,"winrate":0.75},{"tag":"#BBB","name":"B","sets":30,"wins":20,"winrate":0.667},
                 {"tag":"#CCC","name":"C","sets":12,"wins":7,"winrate":0.583},{"tag":"#DDD","name":"D","sets":10,"wins":5,"winrate":0.5},
                 {"tag":"#EEE","name":"E","sets":11,"wins":4,"winrate":0.364}]},
     {"k":4,"values":{"#AAA":5000,"#BBB":10000,"#CCC":50},"hrefs":{},"closest":[{"tag":"#AAA","name":"A","value":5000}]},
     {"brawler":{"id":16000002,"name":"Bull","class":"Tank"},
      "clues":[{"kind":"mode","label":"Mest spilte mode","value":"Gem Grab"},{"kind":"map","label":"Mest spilte map","value":"Hard Rock Mine"},
               {"kind":"class","label":"Class","value":"Tank"},{"kind":"total","label":"Sett totalt","value":"300"},
               {"kind":"letter","label":"Første bokstav","value":"B"}]}
    ]'),
  ((now() at time zone 'Europe/Oslo')::date - 1, 990001,
   '[{"type":"closest","stat":"wins_solo","label":"solo-seiere","target":100,"options":[{"tag":"#AAA","name":"A"}]}]',
   '[{"k":2,"values":{"#AAA":100},"hrefs":{},"closest":[]}]');

-- ---------------------------------------------------------------- pure scoring
do $$ begin
  if public.lobble_rank_score(1, 5) <> 100 or public.lobble_rank_score(2, 5) <> 80
     or public.lobble_rank_score(5, 5) <> 20 or public.lobble_rank_score(null, 5) <> 0
     or public.lobble_rank_score(5, 15) <> 73 then
    raise exception 'FAIL rank score';
  end if;
  if public.lobble_closest_score(5000, 5000, 3) <> 100 or public.lobble_closest_score(15000, 5000, 3) <> 0
     or public.lobble_closest_score(null, 5000, 3) <> 0 then
    raise exception 'FAIL closest score';
  end if;
  -- 10 % off with ln(3): 91 (plan table)
  if public.lobble_closest_score(5500, 5000, 3) <> 91 then
    raise exception 'FAIL closest score 10%%: %', public.lobble_closest_score(5500, 5000, 3);
  end if;
  if public.lobble_brawler_score(1) <> 100 or public.lobble_brawler_score(5) <> 20 or public.lobble_brawler_score(6) <> 0 then
    raise exception 'FAIL brawler score';
  end if;
end $$;

-- ---------------------------------------------------------------- anon: no table access
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare
  d date := (now() at time zone 'Europe/Oslo')::date;
  anon1 uuid := '00000000-0000-4000-8000-0000000a0001';
  v jsonb;
begin
  begin perform 1 from public.lobble_puzzles;
    raise exception 'FAIL anon can read lobble_puzzles';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.lobble_plays;
    raise exception 'FAIL anon can read lobble_plays';
  exception when insufficient_privilege then null; end;
  begin perform public.lobble_ranked_rows(null);
    raise exception 'FAIL anon can call lobble_ranked_rows';
  exception when insufficient_privilege then null; end;
  begin perform public.lobble_claim(anon1);
    raise exception 'FAIL anon can call lobble_claim';
  exception when insufficient_privilege then null; end;
  begin perform public.lobble_settle(null::public.lobble_plays);
    raise exception 'FAIL anon can call lobble_settle';
  exception when insufficient_privilege then null; end;

  -- No id at all: refused.
  begin perform public.lobble_open_round(d, 0, null);
    raise exception 'FAIL open without id';
  exception when invalid_parameter_value then null; end;

  -- Today, before playing: rounds are "new" and carry no prompt.
  v := public.lobble_today(anon1);
  if v->>'started' <> 'false' or v->'rounds'->0->>'status' <> 'new' or v->'rounds'->0 ? 'prompt' then
    raise exception 'FAIL today before play: %', v;
  end if;
  if v::text like '%ranking%' or v::text like '%Bull%' then raise exception 'FAIL answers leaked: %', v; end if;

  -- Can't skip ahead, can't play yesterday.
  begin perform public.lobble_open_round(d, 1, anon1);
    raise exception 'FAIL opened round 2 first';
  exception when raise_exception then null; end;
  begin perform public.lobble_open_round(d - 1, 0, anon1);
    raise exception 'FAIL opened yesterday';
  exception when raise_exception then null; end;

  -- Round 1 (best): open, answer leaks nothing before guessing, then #2 of 5 = 80.
  v := public.lobble_open_round(d, 0, anon1);
  if v->>'status' <> 'open' or v->'prompt'->>'type' <> 'best' or (v->>'remaining_ms')::int < 9000 then
    raise exception 'FAIL open best: %', v;
  end if;
  if v::text like '%ranking%' or v::text like '%0.667%' then raise exception 'FAIL best answer leaked: %', v; end if;
  begin perform public.lobble_guess(d, 0, '#ZZZ', anon1);
    raise exception 'FAIL unknown player accepted';
  exception when invalid_parameter_value then null; end;
  v := public.lobble_guess(d, 0, '#BBB', anon1);
  if v->>'status' <> 'done' or (v->>'score')::int <> 80 or (v->'result'->'your'->>'rank')::int <> 2
     or jsonb_array_length(v->'result'->'top') <> 5 then
    raise exception 'FAIL best guess: %', v;
  end if;
  -- Answering again changes nothing.
  v := public.lobble_guess(d, 0, '#AAA', anon1);
  if (v->>'score')::int <> 80 then raise exception 'FAIL best re-guess changed score: %', v; end if;
end $$;

-- Round 2 (closest), timed out: move its clock 18 s back (past the limit + 2 s grace).
do $$
declare d date := (now() at time zone 'Europe/Oslo')::date;
begin
  perform public.lobble_open_round(d, 1, '00000000-0000-4000-8000-0000000a0001');
end $$;
reset role;
update public.lobble_plays
   set guesses = jsonb_set(guesses, '{1,clock_at}', to_jsonb(now() - interval '18 seconds'))
 where anon_id = '00000000-0000-4000-8000-0000000a0001';
set local role anon;
do $$
declare
  d date := (now() at time zone 'Europe/Oslo')::date;
  anon1 uuid := '00000000-0000-4000-8000-0000000a0001';
  v jsonb;
begin
  v := public.lobble_guess(d, 1, '#AAA', anon1);
  if v->>'status' <> 'done' or (v->>'score')::int <> 0 or v->>'timed_out' <> 'true' then
    raise exception 'FAIL late closest guess not 0: %', v;
  end if;
  -- Reopening doesn't restart it.
  v := public.lobble_open_round(d, 1, anon1);
  if v->>'status' <> 'done' then raise exception 'FAIL reopened timed-out round: %', v; end if;

  -- Round 3 (brawler): wrong, repeat refused, wrong, right on guess 3 = 60.
  v := public.lobble_open_round(d, 2, anon1);
  if v::text like '%Hard Rock%' then raise exception 'FAIL clue leaked before guessing: %', v; end if;
  v := public.lobble_guess(d, 2, '16000000', anon1);
  if v->>'status' <> 'open' or jsonb_array_length(v->'clues') <> 1 or v->'clues'->0->>'value' <> 'Gem Grab'
     or v->'guesses'->0->>'class_match' <> 'false' then
    raise exception 'FAIL brawler wrong guess 1: %', v;
  end if;
  if v::text like '%Hard Rock%' then raise exception 'FAIL second clue leaked: %', v; end if;
  begin perform public.lobble_guess(d, 2, '16000000', anon1);
    raise exception 'FAIL repeated brawler guess accepted';
  exception when invalid_parameter_value then null; end;
  v := public.lobble_guess(d, 2, '16000003', anon1);
  if jsonb_array_length(v->'clues') <> 2 then raise exception 'FAIL brawler guess 2: %', v; end if;
  v := public.lobble_guess(d, 2, '16000002', anon1);
  if v->>'status' <> 'done' or (v->>'score')::int <> 60 or v->'result'->'brawler'->>'name' <> 'Bull' then
    raise exception 'FAIL brawler solved: %', v;
  end if;
  -- All done: total 80 + 0 + 60.
  if (v->>'total')::int <> 140 then raise exception 'FAIL total: %', v; end if;
  v := public.lobble_today(anon1);
  if (v->>'total')::int <> 140 or v->'rounds'->2->>'status' <> 'done' then
    raise exception 'FAIL today after play: %', v;
  end if;

  -- Not on the leaderboard while anonymous.
  if exists (select 1 from public.lobble_leaderboard('dag')) then
    raise exception 'FAIL anonymous play on leaderboard';
  end if;
end $$;

-- ---------------------------------------------------------------- login: claim
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-00000000e001","role":"authenticated"}', true);
do $$
declare
  v jsonb;
  ok boolean;
  r record;
begin
  ok := public.lobble_claim('00000000-0000-4000-8000-0000000a0001');
  if not ok then raise exception 'FAIL claim'; end if;
  ok := public.lobble_claim('00000000-0000-4000-8000-0000000a0001');
  if ok then raise exception 'FAIL claimed twice'; end if;
  v := public.lobble_today(null);
  if (v->>'total')::int <> 140 then raise exception 'FAIL claimed play not mine: %', v; end if;
  select * into r from public.lobble_leaderboard('dag');
  if r.name <> 'Lobbler En' or r.total <> 140 or not r.is_me or r.place <> 1 then
    raise exception 'FAIL leaderboard row: %', r;
  end if;
  v := public.lobble_my_stats();
  if (v->>'streak')::int <> 1 or (v->>'played')::int <> 1 then raise exception 'FAIL my stats: %', v; end if;
end $$;

-- Logged out again on the same browser: no second anonymous play.
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare
  d date := (now() at time zone 'Europe/Oslo')::date;
  v jsonb;
begin
  v := public.lobble_today('00000000-0000-4000-8000-0000000a0001');
  if v->>'claimed' <> 'true' then raise exception 'FAIL logged-out browser not told: %', v; end if;
  begin perform public.lobble_open_round(d, 0, '00000000-0000-4000-8000-0000000a0001');
    raise exception 'FAIL replay after logout';
  exception when raise_exception then null; end;
end $$;

-- ---------------------------------------------------------------- second user, same browser
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-00000000e002","role":"authenticated"}', true);
do $$
declare
  d date := (now() at time zone 'Europe/Oslo')::date;
  v jsonb;
begin
  -- User 2 can't claim user 1's play, but can play their own.
  if public.lobble_claim('00000000-0000-4000-8000-0000000a0001') then raise exception 'FAIL stole a play'; end if;
  v := public.lobble_open_round(d, 0, '00000000-0000-4000-8000-0000000a0001');
  if v->>'status' <> 'open' then raise exception 'FAIL user 2 open: %', v; end if;
  v := public.lobble_guess(d, 0, null, '00000000-0000-4000-8000-0000000a0001');
  if (v->>'score')::int <> 0 or v->>'status' <> 'done' then raise exception 'FAIL give up: %', v; end if;
  begin perform public.lobble_my_stats() from public.lobble_plays;
    raise exception 'FAIL authenticated can read lobble_plays';
  exception when insufficient_privilege then null; end;
end $$;

-- ---------------------------------------------------------------- generator input
reset role;
insert into public.ranked_profiles (tag, name, active) values ('#PYLQ22', 'Hoved', true), ('#PYLQ88', 'Borte', false);
insert into public.ranked_profiles (tag, name, active, main_tag) values ('#PYLQ99', 'Mini', true, '#PYLQ22');
insert into public.players (tag, name) values ('#PYLQ22', 'h'), ('#PYLQ88', 'b'), ('#PYLQ99', 'm');
insert into public.ranked_sets (id, set_key, event_id, mode, map, started_at, winning_team_index, is_complete) values
  ('00000000-0000-4000-8000-0000000c0001', 'lobble-test-1', 1, 'gemGrab', 'Hard Rock Mine', now(), 0, true),
  ('00000000-0000-4000-8000-0000000c0002', 'lobble-test-2', 1, 'gemGrab', 'Hard Rock Mine', now(), 1, true),
  ('00000000-0000-4000-8000-0000000c0003', 'lobble-test-3', 1, 'gemGrab', 'Hard Rock Mine', now(), 0, false);
insert into public.set_participants (set_id, player_tag, team_index, brawler_id, brawler_name, rank_value) values
  ('00000000-0000-4000-8000-0000000c0001', '#PYLQ22', 0, 16000000, 'SHELLY', 18),
  ('00000000-0000-4000-8000-0000000c0002', '#PYLQ99', 0, 16000000, 'SHELLY', 18),
  ('00000000-0000-4000-8000-0000000c0003', '#PYLQ22', 0, 16000000, 'SHELLY', 18),
  ('00000000-0000-4000-8000-0000000c0001', '#PYLQ88', 1, 16000000, 'SHELLY', 18);
do $$
declare rows jsonb := public.lobble_ranked_rows(null);
begin
  -- Mini added onto its main, incomplete set and inactive profile left out.
  if not exists (select 1 from jsonb_array_elements(rows) e
                  where e->>'tag' = '#PYLQ22' and (e->>'sets')::int = 2 and (e->>'wins')::int = 1) then
    raise exception 'FAIL ranked rows: %', rows;
  end if;
  if rows::text like '%PYLQ88%' or rows::text like '%PYLQ99%' then raise exception 'FAIL ranked rows extra: %', rows; end if;
  if public.lobble_ranked_rows(now() + interval '1 day') <> '[]'::jsonb then raise exception 'FAIL ranked rows since'; end if;
end $$;

select 'ok' as result;
