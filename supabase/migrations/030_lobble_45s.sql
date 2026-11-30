-- supabase/migrations/030_lobble_45s.sql
--
-- Lobble: 45 seconds per round (per guess in Gjett brawleren), from the next puzzle on. The limit
-- now lives on each puzzle (lobble_puzzles.limit_ms), so today's live puzzle keeps its 15 s while
-- people are playing it; puzzles after today (including one the generator already made for
-- tomorrow) and every new one get 45 s. The 2 s grace stays. lobble_limit_ms(text) is no longer
-- used but is left in place.
--
-- SAFETY / RE-RUNNABILITY: add column if not exists; the backfill only touches rows where the column
-- is still null; functions are create or replace.
-- HOW TO APPLY: npx supabase db push --remote

alter table public.lobble_puzzles add column if not exists limit_ms int;
update public.lobble_puzzles
   set limit_ms = case when puzzle_date <= public.lobble_today_date() then 15000 else 45000 end
 where limit_ms is null;
alter table public.lobble_puzzles alter column limit_ms set default 45000;
alter table public.lobble_puzzles alter column limit_ms set not null;

create or replace function public.lobble_settle(p_play public.lobble_plays)
returns public.lobble_plays
language plpgsql
security definer
set search_path = ''
as $$
declare
  rounds jsonb;
  lim int;
  g jsonb := p_play.guesses;
  st jsonb;
  i int;
  changed boolean := false;
  all_done boolean := true;
  tot int := 0;
  play public.lobble_plays;
begin
  select p.rounds, p.limit_ms into rounds, lim from public.lobble_puzzles p where p.puzzle_date = p_play.puzzle_date;
  for i in 0 .. jsonb_array_length(rounds) - 1 loop
    st := g->i;
    if st is not null and jsonb_typeof(st) = 'object' and not coalesce((st->>'done')::boolean, false)
       and now() > (st->>'clock_at')::timestamptz
                   + make_interval(secs => (lim + public.lobble_grace_ms()) / 1000.0) then
      st := st || jsonb_build_object('done', true, 'score', 0, 'timed_out', true, 'done_at', now());
      g := jsonb_set(g, array[i::text], st);
      changed := true;
    end if;
    if st is null or jsonb_typeof(st) <> 'object' or not coalesce((st->>'done')::boolean, false) then
      all_done := false;
    else
      tot := tot + coalesce((st->>'score')::int, 0);
    end if;
  end loop;

  if not changed and (not all_done or p_play.total is not null) then
    return p_play;
  end if;

  update public.lobble_plays
     set guesses = g,
         total = case when all_done then tot else null end,
         finished_at = case when all_done then coalesce(finished_at, now()) else null end
   where id = p_play.id
  returning * into play;
  return play;
end;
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
  n_wrong int;
  v jsonb;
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

  if t = 'brawler' then
    n_wrong := jsonb_array_length(coalesce(p_state->'guesses', '[]'::jsonb));
    if not done then
      v := v || jsonb_build_object(
        'clues', coalesce((select jsonb_agg(c order by ord)
                             from jsonb_array_elements(a->'clues') with ordinality as x(c, ord)
                            where ord <= n_wrong), '[]'::jsonb),
        'guesses', public.lobble_reveal(r, a, p_state)->'guesses'
      );
    end if;
  end if;

  if done then
    v := v || jsonb_build_object('score', coalesce((p_state->>'score')::int, 0),
                                       'timed_out', coalesce((p_state->>'timed_out')::boolean, false),
                                       'result', public.lobble_reveal(r, a, p_state));
  end if;
  return v;
end;
$$;

create or replace function public.lobble_play_view(p_date date, p_play public.lobble_plays)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  pz public.lobble_puzzles;
begin
  select * into pz from public.lobble_puzzles where puzzle_date = p_date;
  return jsonb_build_object(
    'date', pz.puzzle_date,
    'number', pz.number,
    'limit_ms', pz.limit_ms,
    'started', p_play.id is not null,
    'total', p_play.total,
    'finished_at', p_play.finished_at,
    'logged_in', auth.uid() is not null,
    'rounds', (select jsonb_agg(public.lobble_round_view(p_date, i, p_play.guesses->i) order by i)
                 from generate_series(0, jsonb_array_length(pz.rounds) - 1) i)
  );
end;
$$;

revoke all on function public.lobble_settle(public.lobble_plays) from public, anon, authenticated;
revoke all on function public.lobble_round_view(date, int, jsonb) from public, anon, authenticated;
revoke all on function public.lobble_play_view(date, public.lobble_plays) from public, anon, authenticated;
