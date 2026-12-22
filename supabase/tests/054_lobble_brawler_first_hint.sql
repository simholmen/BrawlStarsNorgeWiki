-- Tests for 054_lobble_brawler_first_hint.sql. Run with tools/run_sql_test.sh (BEGIN ... ROLLBACK),
-- e.g. before applying:
--   tools/run_sql_test.sh supabase/tests/054_lobble_brawler_first_hint.sql supabase/migrations/054_lobble_brawler_first_hint.sql

-- Order by kind: mode, class, rarity, map; unknown kinds last, in their stored order.
do $$
declare c jsonb;
begin
  c := public.lobble_brawler_clues('{"clues":[{"kind":"mode","value":"m"},{"kind":"map","value":"p"},
                                     {"kind":"class","value":"c"},{"kind":"x","value":"x"},{"kind":"rarity","value":"r"}]}');
  if (select string_agg(e->>'value', '' order by o) from jsonb_array_elements(c) with ordinality as t(e, o)) <> 'mcrpx' then
    raise exception 'FAIL clue order: %', c;
  end if;
end $$;

delete from public.lobble_plays where puzzle_date = public.lobble_today_date();
delete from public.lobble_puzzles where puzzle_date = public.lobble_today_date();
insert into public.lobble_puzzles (puzzle_date, number, rounds, answers) values
  (public.lobble_today_date(), 990054,
   '[{"type":"brawler","players":[{"tag":"#AAA","name":"A","icon":null,"sets":10,"winrate":0.5}],"max_guesses":5,
      "options":[{"id":"1","name":"Shelly","class":"Damage Dealer"},{"id":"2","name":"Colt","class":"Damage Dealer"},
                 {"id":"3","name":"Bull","class":"Tank"}]}]',
   '[{"brawler":{"id":"3","name":"Bull","class":"Tank"},
      "clues":[{"kind":"mode","label":"Mest spilte mode","value":"Gem Grab"},{"kind":"map","label":"Mest spilte map","value":"Hard Rock Mine"},
               {"kind":"class","label":"Class","value":"Tank"},{"kind":"rarity","label":"Rarity","value":"Rare"}]}]');

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare
  d date := (now() at time zone 'Europe/Oslo')::date;
  p uuid := '00000000-0000-4000-8000-0000000c0054';
  v jsonb;
begin
  -- Before any guess: the mode is already open, nothing else.
  v := public.lobble_open_round(d, 0, p);
  if jsonb_array_length(v->'clues') <> 1 or v->'clues'->0->>'value' <> 'Gem Grab' then
    raise exception 'FAIL first hint: %', v;
  end if;
  -- (Not v::text: Bull's class is in the options.)
  if (v->'clues')::text like '%Tank%' or v::text like '%Hard Rock%' then raise exception 'FAIL hint leaked: %', v; end if;

  -- One wrong guess: the class is next (not the map).
  v := public.lobble_guess(d, 0, '1', p);
  if jsonb_array_length(v->'clues') <> 2 or v->'clues'->1->>'value' <> 'Tank' then
    raise exception 'FAIL second hint: %', v;
  end if;
  if v::text like '%Hard Rock%' then raise exception 'FAIL map leaked: %', v; end if;

  -- Scoring unchanged: right on guess 2 = 80, and the reveal has every clue in the new order.
  v := public.lobble_guess(d, 0, '3', p);
  if v->>'status' <> 'done' or (v->>'score')::int <> 80 then raise exception 'FAIL solved: %', v; end if;
  if v->'result'->'clues'->1->>'value' <> 'Tank' or v->'result'->'clues'->3->>'value' <> 'Hard Rock Mine' then
    raise exception 'FAIL reveal order: %', v;
  end if;
end $$;
reset role;
select 'ok' as result;
