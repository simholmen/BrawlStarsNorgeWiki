-- Tests for 028_lobble_best_retry.sql. Run with tools/run_sql_test.sh (BEGIN ... ROLLBACK), e.g.
-- before applying:  tools/run_sql_test.sh supabase/tests/028_lobble_best_retry.sql supabase/migrations/028_lobble_best_retry.sql
--
-- A Hvem er best? round where #AAA..#EEE are on the list and #V1..#V6 aren't.

delete from public.lobble_plays where puzzle_date = (now() at time zone 'Europe/Oslo')::date;
delete from public.lobble_puzzles where puzzle_date = (now() at time zone 'Europe/Oslo')::date;
insert into public.lobble_puzzles (puzzle_date, number, rounds, answers) values
  ((now() at time zone 'Europe/Oslo')::date, 990028,
   '[{"type":"best","metric":"winrate","category":{"kind":"brawler","key":"16000000","label":"Piper"},"min_sets":10,
      "options":[{"tag":"#AAA","name":"A"},{"tag":"#BBB","name":"B"},{"tag":"#CCC","name":"C"},{"tag":"#DDD","name":"D"},
                 {"tag":"#EEE","name":"E"},{"tag":"#V1","name":"Maty"},{"tag":"#V2","name":"V2"},{"tag":"#V3","name":"V3"},
                 {"tag":"#V4","name":"V4"},{"tag":"#V5","name":"V5"},{"tag":"#V6","name":"V6"}]}]',
   '[{"ranking":[{"tag":"#AAA","name":"A","sets":20,"wins":15,"winrate":0.75},{"tag":"#BBB","name":"B","sets":30,"wins":20,"winrate":0.667},
                 {"tag":"#CCC","name":"C","sets":12,"wins":7,"winrate":0.583},{"tag":"#DDD","name":"D","sets":10,"wins":5,"winrate":0.5},
                 {"tag":"#EEE","name":"E","sets":11,"wins":4,"winrate":0.364}]}]');

do $$ begin
  if public.lobble_best_max(0) <> 100 or public.lobble_best_max(2) <> 60 or public.lobble_best_max(9) <> 0 then
    raise exception 'FAIL best max';
  end if;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare
  d date := (now() at time zone 'Europe/Oslo')::date;
  p1 uuid := '00000000-0000-4000-8000-0000000b0001';
  p2 uuid := '00000000-0000-4000-8000-0000000b0002';
  v jsonb;
begin
  -- Miss, then #2 of 5 (80) scaled to 80 % = 64.
  perform public.lobble_open_round(d, 0, p1);
  v := public.lobble_guess(d, 0, '#V1', p1);
  if v->>'status' <> 'open' or (v->>'max_points')::int <> 80 or v->'misses'->0->>'name' <> 'Maty'
     or (v->>'remaining_ms')::int < 14000 then
    raise exception 'FAIL miss should reopen: %', v;
  end if;
  if v::text like '%ranking%' or v::text like '%0.667%' then raise exception 'FAIL list leaked after a miss: %', v; end if;
  begin perform public.lobble_guess(d, 0, '#V1', p1);
    raise exception 'FAIL same miss accepted twice';
  exception when invalid_parameter_value then null; end;
  v := public.lobble_guess(d, 0, '#BBB', p1);
  if v->>'status' <> 'done' or (v->>'score')::int <> 64 or (v->'result'->'your'->>'rank')::int <> 2
     or jsonb_array_length(v->'result'->'misses') <> 1 or (v->'result'->>'max_points')::int <> 80 then
    raise exception 'FAIL hit after a miss: %', v;
  end if;
  if (v->>'total')::int <> 64 then raise exception 'FAIL total: %', v; end if;

  -- Five misses: 0, round over.
  perform public.lobble_open_round(d, 0, p2);
  perform public.lobble_guess(d, 0, '#V1', p2);
  perform public.lobble_guess(d, 0, '#V2', p2);
  perform public.lobble_guess(d, 0, '#V3', p2);
  perform public.lobble_guess(d, 0, '#V4', p2);
  v := public.lobble_guess(d, 0, '#V5', p2);
  if v->>'status' <> 'done' or (v->>'score')::int <> 0 or v->'result'->'your' <> 'null'::jsonb
     or jsonb_array_length(v->'result'->'misses') <> 5 then
    raise exception 'FAIL five misses: %', v;
  end if;
end $$;

-- A first-guess hit still scores as before: #1 = 100.
do $$
declare
  d date := (now() at time zone 'Europe/Oslo')::date;
  v jsonb;
begin
  perform public.lobble_open_round(d, 0, '00000000-0000-4000-8000-0000000b0003');
  v := public.lobble_guess(d, 0, '#AAA', '00000000-0000-4000-8000-0000000b0003');
  if (v->>'score')::int <> 100 or jsonb_array_length(v->'result'->'misses') <> 0 then
    raise exception 'FAIL first-guess hit: %', v;
  end if;
end $$;

reset role;
select 'ok' as result;
