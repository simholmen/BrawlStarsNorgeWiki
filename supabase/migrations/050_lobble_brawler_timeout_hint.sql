-- supabase/migrations/050_lobble_brawler_timeout_hint.sql
--
-- Lobble, Gjett brawleren: running out of time no longer loses the round. It counts as a guess
-- (stored as 'skip' in the round's guesses), opens the next hint and starts a fresh clock, the same
-- as a wrong guess: 20 fewer points. Only running out on the last guess ends the round. The client
-- sends p_guess = 'skip' when its timer reaches zero; lobble_settle does the same for a player who
-- was away, one skip per time limit that passed. Other round types are unchanged.
--
-- Replaces lobble_guess (028), lobble_settle (030) and lobble_reveal (028); only their brawler
-- parts change. Score columns elsewhere (profiles, badges) read only each round's score.
--
-- SAFETY / RE-RUNNABILITY: create or replace only.
-- HOW TO APPLY: npx supabase db push --remote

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
    if t = 'brawler' and p_guess = 'skip' then
      -- The clock ran out: counts as a guess, opens the next hint. Too early means settle already
      -- skipped on its own (a slow request) or the timer fired twice: just show the round as it is.
      if now() < (st->>'clock_at')::timestamptz + make_interval(secs => (pz.limit_ms - 1500) / 1000.0) then
        return public.lobble_round_view(p_date, p_round, st);
      end if;
    elsif t = 'brawler' then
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
      st := st || jsonb_build_object('guesses', gl, 'done', true, 'score', 0, 'done_at', now())
               || case when p_guess = 'skip' then jsonb_build_object('timed_out', true) else '{}'::jsonb end;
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
  gl jsonb;
  max_g int;
  expires timestamptz;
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
       and rounds->i->>'type' = 'brawler' then
      -- Gjett brawleren: each time the clock runs out counts as a guess ('skip') and opens the next
      -- hint, on a fresh clock from when it ran out. Out of guesses ends the round.
      max_g := coalesce((rounds->i->>'max_guesses')::int, 5);
      loop
        expires := (st->>'clock_at')::timestamptz + make_interval(secs => (lim + public.lobble_grace_ms()) / 1000.0);
        exit when now() <= expires;
        gl := coalesce(st->'guesses', '[]'::jsonb) || to_jsonb('skip'::text);
        if jsonb_array_length(gl) >= max_g then
          st := st || jsonb_build_object('guesses', gl, 'done', true, 'score', 0, 'timed_out', true, 'done_at', now());
          exit;
        end if;
        st := st || jsonb_build_object('guesses', gl, 'clock_at', expires);
      end loop;
      if st is distinct from g->i then
        g := jsonb_set(g, array[i::text], st);
        changed := true;
      end if;
    elsif st is not null and jsonb_typeof(st) = 'object' and not coalesce((st->>'done')::boolean, false)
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
                 case when g.v = 'skip' then jsonb_build_object('skipped', true)
                 else jsonb_build_object(
                   'id', (o->>'id')::int,
                   'name', o->>'name',
                   'class', o->>'class',
                   'correct', (o->>'id') = (p_answer->'brawler'->>'id'),
                   'class_match', (o->>'class') is not distinct from (p_answer->'brawler'->>'class'))
                 end
                 order by g.ord)
          from jsonb_array_elements_text(coalesce(p_state->'guesses', '[]'::jsonb)) with ordinality as g(v, ord)
          left join jsonb_array_elements(p_round->'options') o on o->>'id' = g.v
         where g.v = 'skip' or o is not null), '[]'::jsonb)
    );
  end if;
end;
$$;

revoke all on function public.lobble_settle(public.lobble_plays) from public, anon, authenticated;
revoke all on function public.lobble_reveal(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.lobble_guess(date, int, text, uuid) from public, anon, authenticated;
grant execute on function public.lobble_guess(date, int, text, uuid) to anon, authenticated;
