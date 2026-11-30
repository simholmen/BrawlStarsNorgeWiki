-- supabase/migrations/028_lobble_best_retry.sql
--
-- Lobble, Hvem er best?: naming a player who isn't on the list (under min_sets in the category,
-- e.g. 0 sets with Piper) no longer ends the round at 0. Like Gjett brawleren you guess again,
-- with a fresh clock, but every miss lowers the most you can get by 20 (100 -> 80 -> 60 -> 40
-- -> 20); the place's score is scaled by that (#2 of 5 = 80, after one miss 64). Five misses end
-- the round at 0. A player on the list (even last) ends the round as before.
--
-- Replaces lobble_reveal, lobble_round_view and lobble_guess from 026 (only their "best" parts
-- change) and adds two helpers. The other round types are unchanged.
--
-- SAFETY / RE-RUNNABILITY: create or replace only.
-- HOW TO APPLY: npx supabase db push --remote

-- Most points still possible after `p_misses` misses.
create or replace function public.lobble_best_max(p_misses int)
returns int
language sql
immutable
set search_path = ''
as $$ select greatest(0, 100 - 20 * coalesce(p_misses, 0)) $$;

-- The guesses that weren't on the list, in order: [{tag, name}].
create or replace function public.lobble_best_misses(p_round jsonb, p_answer jsonb, p_state jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('tag', g.v, 'name', o->>'name') order by g.ord), '[]'::jsonb)
    from jsonb_array_elements_text(coalesce(p_state->'guesses', '[]'::jsonb)) with ordinality as g(v, ord)
    join jsonb_array_elements(p_round->'options') o on o->>'tag' = g.v
   where not exists (select 1 from jsonb_array_elements(p_answer->'ranking') e where e->>'tag' = g.v)
$$;

create or replace function public.lobble_reveal(p_round jsonb, p_answer jsonb, p_state jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  t text := p_round->>'type';
  pick text;
  r jsonb;
  pos int;
  your jsonb := null;
begin
  if t = 'best' then
    -- Guesses in order; the round ends on the first one that's on the list, so that one (if any)
    -- is "your" pick and every other guess is a miss (under min_sets in the category).
    select e, (ord)::int into r, pos
      from jsonb_array_elements(p_answer->'ranking') with ordinality as x(e, ord)
     where p_state->'guesses' ? (e->>'tag');
    if r is not null then
      your := r || jsonb_build_object('rank', pos);
    end if;
    return jsonb_build_object(
      'type', t,
      'score', coalesce((p_state->>'score')::int, 0),
      'your', your,
      'misses', public.lobble_best_misses(p_round, p_answer, p_state),
      'max_points', public.lobble_best_max(jsonb_array_length(public.lobble_best_misses(p_round, p_answer, p_state))),
      'eligible', jsonb_array_length(p_answer->'ranking'),
      'top', coalesce((select jsonb_agg(e order by ord)
                         from jsonb_array_elements(p_answer->'ranking') with ordinality as x(e, ord)
                        where ord <= 5), '[]'::jsonb)
    );
  elsif t = 'closest' then
    pick := p_state->'guesses'->>0;
    if pick is not null then
      select jsonb_build_object(
               'tag', o->>'tag',
               'name', o->>'name',
               'value', p_answer->'values'->(o->>'tag'),
               'href', p_answer->'hrefs'->>(o->>'tag'))
        into your
        from jsonb_array_elements(p_round->'options') o
       where o->>'tag' = pick;
    end if;
    return jsonb_build_object(
      'type', t,
      'score', coalesce((p_state->>'score')::int, 0),
      'target', p_round->'target',
      'your', your,
      'top', coalesce(p_answer->'closest', '[]'::jsonb)
    );
  else
    return jsonb_build_object(
      'type', t,
      'score', coalesce((p_state->>'score')::int, 0),
      'brawler', p_answer->'brawler',
      'clues', p_answer->'clues',
      'href', p_answer->'href',
      'guesses', coalesce((
        select jsonb_agg(
                 jsonb_build_object(
                   'id', (o->>'id')::int,
                   'name', o->>'name',
                   'class', o->>'class',
                   'correct', (o->>'id') = (p_answer->'brawler'->>'id'),
                   'class_match', (o->>'class') is not distinct from (p_answer->'brawler'->>'class'))
                 order by g.ord)
          from jsonb_array_elements_text(coalesce(p_state->'guesses', '[]'::jsonb)) with ordinality as g(v, ord)
          join jsonb_array_elements(p_round->'options') o on o->>'id' = g.v), '[]'::jsonb)
    );
  end if;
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
    'limit_ms', public.lobble_limit_ms(t),
    'remaining_ms', greatest(0, public.lobble_limit_ms(t)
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

create or replace function public.lobble_guess(p_date date, p_round int, p_guess text, p_anon uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  pz public.lobble_puzzles;
  play public.lobble_plays;
  r jsonb;
  a jsonb;
  t text;
  st jsonb;
  gl jsonb;
  score int;
  pos int;
  n int;
begin
  select * into pz from public.lobble_puzzles where puzzle_date = p_date;
  if not found then raise exception 'Fant ikke denne Lobblen.' using errcode = 'P0002'; end if;
  if p_round is null or p_round < 0 or p_round >= jsonb_array_length(pz.rounds) then
    raise exception 'Ukjent runde.' using errcode = '22023';
  end if;

  play := public.lobble_find_play(p_date, p_anon, false);
  if play.id is null then
    raise exception 'Runden er ikke startet.' using errcode = 'P0001';
  end if;
  play := public.lobble_settle(play);

  r := pz.rounds->p_round;
  a := pz.answers->p_round;
  t := r->>'type';
  st := play.guesses->p_round;
  if st is null or jsonb_typeof(st) <> 'object' then
    raise exception 'Runden er ikke startet.' using errcode = 'P0001';
  end if;
  if coalesce((st->>'done')::boolean, false) then
    -- Already over (answered, or timed out just now in settle): just show the result.
    return public.lobble_round_view(p_date, p_round, st);
  end if;

  p_guess := nullif(btrim(coalesce(p_guess, '')), '');
  gl := coalesce(st->'guesses', '[]'::jsonb);

  if p_guess is not null then
    if t = 'brawler' then
      if not exists (select 1 from jsonb_array_elements(r->'options') o where o->>'id' = p_guess) then
        raise exception 'Ukjent brawler.' using errcode = '22023';
      end if;
      if gl ? p_guess then
        raise exception 'Du har allerede gjettet den.' using errcode = '22023';
      end if;
    elsif not exists (select 1 from jsonb_array_elements(r->'options') o where o->>'tag' = p_guess) then
      raise exception 'Ukjent spiller.' using errcode = '22023';
    elsif t = 'best' and gl ? p_guess then
      raise exception 'Du har allerede gjettet den.' using errcode = '22023';
    end if;
  end if;

  if p_guess is null then
    st := st || jsonb_build_object('done', true, 'score', 0, 'gave_up', true, 'done_at', now());
  elsif t = 'best' then
    select ord::int into pos
      from jsonb_array_elements(a->'ranking') with ordinality as x(e, ord)
     where e->>'tag' = p_guess;
    gl := gl || to_jsonb(p_guess);
    n := jsonb_array_length(gl);          -- this guess included
    if pos is not null then
      -- On the list: the place's score, scaled down by the misses before it.
      score := round(public.lobble_rank_score(pos, jsonb_array_length(a->'ranking'))
                     * public.lobble_best_max(n - 1) / 100.0)::int;
      st := st || jsonb_build_object('guesses', gl, 'done', true, 'score', score, 'done_at', now());
    elsif n >= 5 then
      st := st || jsonb_build_object('guesses', gl, 'done', true, 'score', 0, 'done_at', now());
    else
      -- Not on the list: guess again, with a fresh clock and 20 fewer points possible.
      st := st || jsonb_build_object('guesses', gl, 'clock_at', now());
    end if;
  elsif t = 'closest' then
    score := public.lobble_closest_score((a->'values'->>p_guess)::numeric, (r->>'target')::numeric,
                                         (a->>'k')::numeric);
    st := st || jsonb_build_object('guesses', jsonb_build_array(p_guess), 'done', true,
                                   'score', score, 'done_at', now());
  else
    gl := gl || to_jsonb(p_guess);
    n := jsonb_array_length(gl);
    if p_guess = a->'brawler'->>'id' then
      st := st || jsonb_build_object('guesses', gl, 'done', true,
                                     'score', public.lobble_brawler_score(n), 'done_at', now());
    elsif n >= coalesce((r->>'max_guesses')::int, 5) then
      st := st || jsonb_build_object('guesses', gl, 'done', true, 'score', 0, 'done_at', now());
    else
      st := st || jsonb_build_object('guesses', gl, 'clock_at', now());
    end if;
  end if;

  update public.lobble_plays
     set guesses = jsonb_set(guesses, array[p_round::text], st)
   where id = play.id
  returning * into play;
  play := public.lobble_settle(play);   -- sets the total after the last round

  return public.lobble_round_view(p_date, p_round, play.guesses->p_round)
         || jsonb_build_object('total', play.total);
end;
$$;

revoke all on function public.lobble_best_max(int) from public, anon, authenticated;
revoke all on function public.lobble_best_misses(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.lobble_reveal(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.lobble_round_view(date, int, jsonb) from public, anon, authenticated;
revoke all on function public.lobble_guess(date, int, text, uuid) from public, anon, authenticated;
grant execute on function public.lobble_guess(date, int, text, uuid) to anon, authenticated;
