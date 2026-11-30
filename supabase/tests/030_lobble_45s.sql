-- Tests for 030_lobble_45s.sql. Run with tools/run_sql_test.sh (BEGIN ... ROLLBACK), e.g.
-- before applying:  tools/run_sql_test.sh supabase/tests/030_lobble_45s.sql supabase/migrations/030_lobble_45s.sql

-- Puzzles up to today keep 15 s; later ones have 45 s.
do $$ begin
  if exists (select 1 from public.lobble_puzzles
              where limit_ms <> case when puzzle_date <= public.lobble_today_date() then 15000 else 45000 end) then
    raise exception 'FAIL backfill';
  end if;
end $$;

delete from public.lobble_plays where puzzle_date = public.lobble_today_date();
delete from public.lobble_puzzles where puzzle_date = public.lobble_today_date();
insert into public.lobble_puzzles (puzzle_date, number, rounds, answers) values
  (public.lobble_today_date(), 990030,
   '[{"type":"brawler","player":{"tag":"#AAA","name":"A"},"sets":10,"wins":5,
      "options":[{"id":"1","name":"Shelly","class":"Damage Dealer"},{"id":"2","name":"Colt","class":"Damage Dealer"}]}]',
   '[{"brawler":{"id":"1","name":"Shelly","class":"Damage Dealer"},"clues":[{"label":"Class","value":"Damage Dealer"}]}]');

do $$ begin
  if (select limit_ms from public.lobble_puzzles where puzzle_date = public.lobble_today_date()) <> 45000 then
    raise exception 'FAIL default should be 45 s';
  end if;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare
  d date := (now() at time zone 'Europe/Oslo')::date;
  p uuid := '00000000-0000-4000-8000-0000000c0001';
  v jsonb;
begin
  v := public.lobble_today(p);
  if (v->>'limit_ms')::int <> 45000 then raise exception 'FAIL today limit: %', v; end if;
  v := public.lobble_open_round(d, 0, p);
  if (v->>'limit_ms')::int <> 45000 or (v->>'remaining_ms')::int < 44000 then
    raise exception 'FAIL open round: %', v;
  end if;
end $$;
reset role;

-- 30 s after the clock started: still open with 45 s, timed out with 15 s.
update public.lobble_plays
   set guesses = jsonb_set(guesses, '{0,clock_at}', to_jsonb(now() - interval '30 seconds'))
 where anon_id = '00000000-0000-4000-8000-0000000c0001';
do $$
declare play public.lobble_plays;
begin
  select * into play from public.lobble_plays where anon_id = '00000000-0000-4000-8000-0000000c0001';
  play := public.lobble_settle(play);
  if coalesce((play.guesses->0->>'done')::boolean, false) then raise exception 'FAIL 45 s timed out at 30 s'; end if;
  update public.lobble_puzzles set limit_ms = 15000 where puzzle_date = public.lobble_today_date();
  play := public.lobble_settle(play);
  if not coalesce((play.guesses->0->>'timed_out')::boolean, false) then raise exception 'FAIL 15 s not timed out at 30 s'; end if;
end $$;
select 'ok' as result;
