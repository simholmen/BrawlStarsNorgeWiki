-- supabase/migrations/054_lobble_brawler_first_hint.sql
--
-- Lobble, Gjett brawleren, made easier: the first hint is open from the start (one more hint than
-- wrong guesses), and the hints come in a new order, most useful first after the mode: mode, class,
-- rarity (or the "played by" fallback), map. The order is applied here by kind, so puzzles that
-- already exist (stored mode, map, class, rarity) get it too. Scoring is unchanged.
--
-- Replaces lobble_round_view (030); only its brawler parts change.
--
-- SAFETY / RE-RUNNABILITY: create or replace only.
-- HOW TO APPLY: npx supabase db push --remote

-- A brawler round's clues in the order they open. Clues without a known kind keep their place
-- after the known ones.
create or replace function public.lobble_brawler_clues(p_answer jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(c order by
           case c->>'kind' when 'mode' then 1 when 'class' then 2 when 'rarity' then 3
                           when 'players' then 3 when 'map' then 4 else 5 end, ord), '[]'::jsonb)
    from jsonb_array_elements(coalesce(p_answer->'clues', '[]'::jsonb)) with ordinality as x(c, ord)
$$;

create or replace function public.lobble_round_view(p_date date, p_round int, p_state jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  pz public.lobble_puzzles;
  r jsonb;
  a jsonb;
  t text;
  done boolean := coalesce((p_state->>'done')::boolean, false);
  n_open int;
  v jsonb;
  res jsonb;
begin
  select * into pz from public.lobble_puzzles where puzzle_date = p_date;
  r := pz.rounds->p_round;
  a := pz.answers->p_round;
  t := r->>'type';

  if p_state is null or jsonb_typeof(p_state) <> 'object' then
    return jsonb_build_object('index', p_round, 'type', t, 'status', 'new');
  end if;

  v := jsonb_build_object(
    'index', p_round,
    'type', t,
    'status', case when done then 'done' else 'open' end,
    'prompt', public.lobble_prompt(r),
    'limit_ms', pz.limit_ms,
    'remaining_ms', greatest(0, pz.limit_ms
        - (extract(epoch from (now() - (p_state->>'clock_at')::timestamptz)) * 1000)::int)
  );

  if t = 'best' and not done then
    v := v || jsonb_build_object(
      'misses', public.lobble_best_misses(r, a, p_state),
      'max_points', public.lobble_best_max(jsonb_array_length(public.lobble_best_misses(r, a, p_state)))
    );
  end if;

  if t = 'brawler' and not done then
    -- One hint from the start, and one more for each wrong (or timed-out) guess.
    n_open := jsonb_array_length(coalesce(p_state->'guesses', '[]'::jsonb)) + 1;
    v := v || jsonb_build_object(
      'clues', coalesce((select jsonb_agg(c order by ord)
                           from jsonb_array_elements(public.lobble_brawler_clues(a)) with ordinality as x(c, ord)
                          where ord <= n_open), '[]'::jsonb),
      'guesses', public.lobble_reveal(r, a, p_state)->'guesses'
    );
  end if;

  if done then
    res := public.lobble_reveal(r, a, p_state);
    if t = 'brawler' then
      res := res || jsonb_build_object('clues', public.lobble_brawler_clues(a));
    end if;
    v := v || jsonb_build_object('score', coalesce((p_state->>'score')::int, 0),
                                 'timed_out', coalesce((p_state->>'timed_out')::boolean, false),
                                 'result', res);
  end if;
  return v;
end;
$$;

revoke all on function public.lobble_brawler_clues(jsonb) from public, anon, authenticated;
revoke all on function public.lobble_round_view(date, int, jsonb) from public, anon, authenticated;
