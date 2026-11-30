-- Tests for 033_lobble_ranked_legendary.sql. Run with tools/run_sql_test.sh (BEGIN ... ROLLBACK):
--   tools/run_sql_test.sh supabase/tests/033_lobble_ranked_legendary.sql supabase/migrations/033_lobble_ranked_legendary.sql

insert into public.ranked_profiles (tag, name, active) values ('#PYLQ22', 'Hoved', true);
insert into public.players (tag, name) values ('#PYLQ22', 'h');
insert into public.ranked_sets (id, set_key, event_id, mode, map, started_at, winning_team_index, is_complete) values
  ('00000000-0000-4000-8000-0000000d0001', 'lobble-leg-1', 1, 'gemGrab', 'Hard Rock Mine', now(), 0, true),
  ('00000000-0000-4000-8000-0000000d0002', 'lobble-leg-2', 1, 'gemGrab', 'Hard Rock Mine', now(), 0, true),
  ('00000000-0000-4000-8000-0000000d0003', 'lobble-leg-3', 1, 'gemGrab', 'Hard Rock Mine', now(), 0, true),
  ('00000000-0000-4000-8000-0000000d0004', 'lobble-leg-4', 1, 'gemGrab', 'Hard Rock Mine', now(), 0, true);
-- Legendary I (16) and Pro (22) count; Mythic III (15) and no rank don't.
insert into public.set_participants (set_id, player_tag, team_index, brawler_id, brawler_name, rank_value) values
  ('00000000-0000-4000-8000-0000000d0001', '#PYLQ22', 0, 16000000, 'SHELLY', 16),
  ('00000000-0000-4000-8000-0000000d0002', '#PYLQ22', 0, 16000000, 'SHELLY', 22),
  ('00000000-0000-4000-8000-0000000d0003', '#PYLQ22', 0, 16000000, 'SHELLY', 15),
  ('00000000-0000-4000-8000-0000000d0004', '#PYLQ22', 0, 16000000, 'SHELLY', null);

do $$
declare rows jsonb := public.lobble_ranked_rows(null);
begin
  if not exists (select 1 from jsonb_array_elements(rows) e
                  where e->>'tag' = '#PYLQ22' and (e->>'sets')::int = 2 and (e->>'wins')::int = 2) then
    raise exception 'FAIL legendary+ only: %', rows;
  end if;
end $$;

select 'ok' as result;
