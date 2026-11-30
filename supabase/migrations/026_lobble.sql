-- supabase/migrations/026_lobble.sql
--
-- Lobble (brawlstarsnorge.com/lobble): a daily guessing game on our own data. Plan:
-- notes/claude-specs/plans/lobble.md.
--
--   lobble_puzzles  one row per Europe/Oslo day, written the evening before by
--                   rankedstats/lobble_generate.py (service role). `rounds` is what the player may
--                   see, `answers` is everything needed to score and reveal. Both are arrays with
--                   one element per round, in play order.
--   lobble_plays    one row per player per day: a logged-in user (user_id), or an anonymous
--                   visitor (anon_id, a random uuid kept in the `lobble_anon` cookie). `guesses`
--                   has one element per round (null until opened):
--                     {"opened_at", "clock_at", "guesses": [...], "score", "done"}
--                   clock_at is when the running clock started: the open for single-guess rounds,
--                   the last guess for Gjett brawleren (every guess starts a new 15 s clock).
--
-- Nobody reads or writes the tables through the API: no grants to anon/authenticated. Everything
-- goes through the security definer functions below, which only hand out a round's prompt when it
-- is opened (stamping the clock), score guesses in the database, and only return a round's answer
-- once that round is over. Only the first play of the day counts: one row per user / anon id,
-- every round answered once, no replays.
--
-- Round types (rounds[i].type): "best" (Hvem er best?), "closest" (Nærmest), "brawler" (Gjett
-- brawleren). Their JSON shapes are documented at the top of rankedstats/lobble_generate.py.
--
-- SAFETY / RE-RUNNABILITY: if-not-exists / create-or-replace / drop-then-create.
-- HOW TO APPLY: npx supabase db push --remote

-- ---------------------------------------------------------------- tables
create table if not exists public.lobble_puzzles (
  puzzle_date  date primary key,                 -- Europe/Oslo calendar day
  number       int not null unique,              -- Lobble #N
  rounds       jsonb not null,                   -- prompts, one per round
  answers      jsonb not null,                   -- answers + reveal data; never sent before guessing
  generated_at timestamptz not null default now(),
  constraint lobble_puzzles_rounds_array check (jsonb_typeof(rounds) = 'array' and jsonb_array_length(rounds) between 1 and 10),
  constraint lobble_puzzles_answers_match check (jsonb_typeof(answers) = 'array' and jsonb_array_length(answers) = jsonb_array_length(rounds))
);

create table if not exists public.lobble_plays (
  id           uuid primary key default gen_random_uuid(),
  puzzle_date  date not null references public.lobble_puzzles (puzzle_date) on delete cascade,
  user_id      uuid references auth.users (id) on delete cascade,   -- null while anonymous
  anon_id      uuid,                                                -- from the lobble_anon cookie
  guesses      jsonb not null default '[]',
  total        int,                                                 -- set when every round is done
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  constraint lobble_plays_who check (user_id is not null or anon_id is not null),
  unique (puzzle_date, user_id),
  unique (puzzle_date, anon_id)
);

create index if not exists lobble_plays_user_idx on public.lobble_plays (user_id, puzzle_date) where user_id is not null;
create index if not exists lobble_plays_finished_idx on public.lobble_plays (puzzle_date) where user_id is not null and total is not null;

alter table public.lobble_puzzles enable row level security;
alter table public.lobble_plays enable row level security;

revoke all on public.lobble_puzzles from anon, authenticated;
revoke all on public.lobble_plays from anon, authenticated;
grant all on public.lobble_puzzles to service_role;
grant all on public.lobble_plays to service_role;

-- ---------------------------------------------------------------- helpers (not callable via API)

-- Today in Norway: the puzzle everyone is playing.
create or replace function public.lobble_today_date()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Europe/Oslo')::date $$;

-- Time limit for one round (ms), before the grace.
create or replace function public.lobble_limit_ms(p_type text)
returns int
language sql
immutable
set search_path = ''
as $$ select case when p_type = 'brawler' then 15000 else 10000 end $$;

-- Extra time on every limit, for slow phones and networks.
create or replace function public.lobble_grace_ms()
returns int
language sql
immutable
set search_path = ''
as $$ select 2000 $$;

-- Nærmest: score a value against the target, on ratio, with the round's tolerance k.
--   err = |ln((value + 1) / (target + 1))|,  score = round(100 * max(0, 1 - err / ln k))
create or replace function public.lobble_closest_score(p_value numeric, p_target numeric, p_k numeric)
returns int
language sql
immutable
set search_path = ''
as $$
  select case
    when p_value is null or p_value < 0 or p_target is null or p_k is null or p_k <= 1 then 0
    else round(100 * greatest(0, 1 - abs(ln((p_value + 1) / (p_target + 1))) / ln(p_k)))::int
  end
$$;

-- Hvem er best?: score from the guessed player's place among the n eligible players.
create or replace function public.lobble_rank_score(p_rank int, p_n int)
returns int
language sql
immutable
set search_path = ''
as $$
  select case
    when p_rank is null or p_n is null or p_n < 1 or p_rank < 1 or p_rank > p_n then 0
    else round(100 * (1 - (p_rank - 1)::numeric / p_n))::int
  end
$$;

-- Gjett brawleren: 100 / 80 / 60 / 40 / 20 for solving on guess 1-5.
create or replace function public.lobble_brawler_score(p_guess_no int)
returns int
language sql
immutable
set search_path = ''
as $$ select case when p_guess_no between 1 and 5 then 100 - 20 * (p_guess_no - 1) else 0 end $$;

-- The reveal for a finished round: what the client shows after the round, built from the answer
-- and the player's own guesses. Shapes per type in rankedstats/lobble_generate.py.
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
    pick := p_state->'guesses'->>0;
    if pick is not null then
      select e, (ord)::int into r, pos
        from jsonb_array_elements(p_answer->'ranking') with ordinality as x(e, ord)
       where e->>'tag' = pick;
      if r is not null then
        your := r || jsonb_build_object('rank', pos);
      else
        select jsonb_build_object('tag', o->>'tag', 'name', o->>'name', 'rank', null)
          into your
          from jsonb_array_elements(p_round->'options') o
         where o->>'tag' = pick;
      end if;
    end if;
    return jsonb_build_object(
      'type', t,
      'score', coalesce((p_state->>'score')::int, 0),
      'your', your,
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

-- The prompt the client may see for a round: the round without anything secret. (Everything in
-- rounds[] is public by design; this is the single place to strip fields if that ever changes.)
create or replace function public.lobble_prompt(p_round jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$ select p_round $$;

-- The play row for this visitor and day: the logged-in user's, else the anonymous one. A user
-- without a play of their own takes over the anonymous play from this browser (the claim on
-- login). With p_create, a missing play is created (only for today's puzzle).
create or replace function public.lobble_find_play(p_date date, p_anon uuid, p_create boolean)
returns public.lobble_plays
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  play public.lobble_plays;
  n int;
begin
  if uid is null and p_anon is null then
    raise exception 'Mangler spiller-id.' using errcode = '22023';
  end if;

  if uid is not null then
    select * into play from public.lobble_plays where puzzle_date = p_date and user_id = uid for update;
    if found then return play; end if;
    if p_anon is not null then
      update public.lobble_plays
         set user_id = uid
       where puzzle_date = p_date and anon_id = p_anon and user_id is null
      returning * into play;
      if found then return play; end if;
    end if;
  else
    select * into play from public.lobble_plays
     where puzzle_date = p_date and anon_id = p_anon and user_id is null
       for update;
    if found then return play; end if;
    -- This browser's anonymous play was claimed by a user who has since logged out: it's theirs,
    -- and a fresh anonymous play would be a replay.
    if exists (select 1 from public.lobble_plays where puzzle_date = p_date and anon_id = p_anon) then
      raise exception 'Du har allerede spilt dagens Lobble. Logg inn for å se resultatet.' using errcode = 'P0001';
    end if;
  end if;

  if not p_create then return null; end if;

  select jsonb_array_length(rounds) into n from public.lobble_puzzles where puzzle_date = p_date;
  if n is null then
    raise exception 'Fant ikke dagens Lobble.' using errcode = 'P0002';
  end if;

  insert into public.lobble_plays (puzzle_date, user_id, anon_id, guesses)
  -- A user's play keeps the browser's anon id too (so logging out doesn't allow a second play),
  -- unless another user on this browser already used it today.
  values (p_date, uid,
          case when uid is not null and exists (select 1 from public.lobble_plays
                                                 where puzzle_date = p_date and anon_id = p_anon)
               then null else p_anon end,
          (select jsonb_agg(null::jsonb) from generate_series(1, n)))
  on conflict do nothing
  returning * into play;
  if not found then
    -- Lost a race with a second tab: use the row it made.
    return public.lobble_find_play(p_date, p_anon, false);
  end if;
  return play;
end;
$$;

-- Close every round whose clock (+ grace) ran out without an answer: 0 points. Sets the total once
-- every round is done. Returns the updated play.
create or replace function public.lobble_settle(p_play public.lobble_plays)
returns public.lobble_plays
language plpgsql
security definer
set search_path = ''
as $$
declare
  rounds jsonb;
  g jsonb := p_play.guesses;
  st jsonb;
  i int;
  changed boolean := false;
  all_done boolean := true;
  tot int := 0;
  play public.lobble_plays;
begin
  select p.rounds into rounds from public.lobble_puzzles p where p.puzzle_date = p_play.puzzle_date;
  for i in 0 .. jsonb_array_length(rounds) - 1 loop
    st := g->i;
    if st is not null and jsonb_typeof(st) = 'object' and not coalesce((st->>'done')::boolean, false)
       and now() > (st->>'clock_at')::timestamptz
                   + make_interval(secs => (public.lobble_limit_ms(rounds->i->>'type') + public.lobble_grace_ms()) / 1000.0) then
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

-- What the client needs about one round of a play: its type, whether it's new/open/done, and for
-- an open round the prompt, the time left and (Gjett brawleren) the guesses and clues so far; for
-- a done round also the reveal.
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

-- Today's play as the client sees it: puzzle number, and the state of each round.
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
    'started', p_play.id is not null,
    'total', p_play.total,
    'finished_at', p_play.finished_at,
    'logged_in', auth.uid() is not null,
    'rounds', (select jsonb_agg(public.lobble_round_view(p_date, i, p_play.guesses->i) order by i)
                 from generate_series(0, jsonb_array_length(pz.rounds) - 1) i)
  );
end;
$$;

revoke all on function public.lobble_today_date() from public, anon, authenticated;
revoke all on function public.lobble_limit_ms(text) from public, anon, authenticated;
revoke all on function public.lobble_grace_ms() from public, anon, authenticated;
revoke all on function public.lobble_closest_score(numeric, numeric, numeric) from public, anon, authenticated;
revoke all on function public.lobble_rank_score(int, int) from public, anon, authenticated;
revoke all on function public.lobble_brawler_score(int) from public, anon, authenticated;
revoke all on function public.lobble_reveal(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.lobble_prompt(jsonb) from public, anon, authenticated;
revoke all on function public.lobble_find_play(date, uuid, boolean) from public, anon, authenticated;
revoke all on function public.lobble_settle(public.lobble_plays) from public, anon, authenticated;
revoke all on function public.lobble_round_view(date, int, jsonb) from public, anon, authenticated;
revoke all on function public.lobble_play_view(date, public.lobble_plays) from public, anon, authenticated;

-- ---------------------------------------------------------------- API: lobble_today

-- Today's Lobble for this visitor (logged in, or p_anon from the cookie). Null when today's puzzle
-- hasn't been generated. Doesn't start a play: that happens when the first round is opened.
create or replace function public.lobble_today(p_anon uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  d date := public.lobble_today_date();
  play public.lobble_plays;
begin
  if not exists (select 1 from public.lobble_puzzles where puzzle_date = d) then
    return null;
  end if;
  if auth.uid() is not null or p_anon is not null then
    begin
      play := public.lobble_find_play(d, p_anon, false);
    exception when sqlstate 'P0001' then
      -- Anonymous browser whose play was claimed by a user who logged out.
      return jsonb_build_object('date', d, 'claimed', true, 'logged_in', false,
                                'number', (select number from public.lobble_puzzles where puzzle_date = d));
    end;
    if play.id is not null then
      play := public.lobble_settle(play);
    end if;
  end if;
  return public.lobble_play_view(d, play);
end;
$$;

-- ---------------------------------------------------------------- API: lobble_open_round

-- Show a round's prompt and start its clock (only the first time: reloading doesn't restart it).
-- Rounds are played in order. Returns the round view (see lobble_round_view).
create or replace function public.lobble_open_round(p_date date, p_round int, p_anon uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  pz public.lobble_puzzles;
  play public.lobble_plays;
  st jsonb;
  i int;
begin
  if p_date is distinct from public.lobble_today_date() then
    raise exception 'Denne Lobblen er over. Last inn siden på nytt.' using errcode = 'P0001';
  end if;
  select * into pz from public.lobble_puzzles where puzzle_date = p_date;
  if not found then raise exception 'Fant ikke dagens Lobble.' using errcode = 'P0002'; end if;
  if p_round is null or p_round < 0 or p_round >= jsonb_array_length(pz.rounds) then
    raise exception 'Ukjent runde.' using errcode = '22023';
  end if;

  play := public.lobble_settle(public.lobble_find_play(p_date, p_anon, true));

  -- One round at a time, in order.
  for i in 0 .. p_round - 1 loop
    if not coalesce((play.guesses->i->>'done')::boolean, false) then
      raise exception 'Spill rundene i rekkefølge.' using errcode = 'P0001';
    end if;
  end loop;

  st := play.guesses->p_round;
  if st is null or jsonb_typeof(st) <> 'object' then
    st := jsonb_build_object('opened_at', now(), 'clock_at', now(), 'guesses', '[]'::jsonb,
                             'score', null, 'done', false);
    update public.lobble_plays
       set guesses = jsonb_set(guesses, array[p_round::text], st)
     where id = play.id;
  end if;
  return public.lobble_round_view(p_date, p_round, st);
end;
$$;

-- ---------------------------------------------------------------- API: lobble_guess

-- Answer an open round. p_guess is a player tag (Hvem er best?, Nærmest) or a brawler id (Gjett
-- brawleren); null means "gi opp" / the browser's clock ran out. Scored here, never by the client.
-- Late answers (after the limit + grace) count as 0. Returns the round view: for Gjett brawleren
-- after a wrong guess that's the next clue and a fresh 15 s clock; once the round is over it
-- carries the reveal.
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
    end if;
  end if;

  if p_guess is null then
    st := st || jsonb_build_object('done', true, 'score', 0, 'gave_up', true, 'done_at', now());
  elsif t = 'best' then
    select ord::int into pos
      from jsonb_array_elements(a->'ranking') with ordinality as x(e, ord)
     where e->>'tag' = p_guess;
    score := public.lobble_rank_score(pos, jsonb_array_length(a->'ranking'));
    st := st || jsonb_build_object('guesses', jsonb_build_array(p_guess), 'done', true,
                                   'score', score, 'done_at', now());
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

-- ---------------------------------------------------------------- API: lobble_claim

-- After logging in: today's anonymous play from this browser becomes the user's, unless they
-- already have a play today (e.g. from another device): then that one counts and this one doesn't.
-- Returns true when the anonymous play was taken over.
create or replace function public.lobble_claim(p_anon uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  d date := public.lobble_today_date();
begin
  if uid is null then
    raise exception 'Du må være logget inn.' using errcode = '42501';
  end if;
  if p_anon is null or exists (select 1 from public.lobble_plays where puzzle_date = d and user_id = uid) then
    return false;
  end if;
  update public.lobble_plays set user_id = uid
   where puzzle_date = d and anon_id = p_anon and user_id is null;
  return found;
end;
$$;

-- ---------------------------------------------------------------- API: leaderboard + stats

-- Discord display name and avatar, the same way access requests read them (migration 013).
create or replace function public.lobble_user_name(p_meta jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    nullif(p_meta->'custom_claims'->>'global_name', ''),
    nullif(p_meta->>'user_name', ''),
    nullif(p_meta->>'full_name', ''),
    nullif(p_meta->>'preferred_username', ''),
    nullif(regexp_replace(coalesce(p_meta->>'name', ''), '#0$', ''), ''),
    'Ukjent')
$$;
revoke all on function public.lobble_user_name(jsonb) from public, anon, authenticated;

-- Leaderboard of logged-in players with a finished play. p_period: 'dag' (today), 'uke' (this
-- week, Monday-Sunday) or 'maaned' (this calendar month); week and month add up the daily totals.
-- Top 100, plus is_me for the visitor's own row.
create or replace function public.lobble_leaderboard(p_period text default 'dag')
returns table (place int, name text, avatar_url text, total int, plays int, is_me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select case p_period
             when 'uke' then date_trunc('week', public.lobble_today_date())::date
             when 'maaned' then date_trunc('month', public.lobble_today_date())::date
             else public.lobble_today_date()
           end as since,
           public.lobble_today_date() as until
  ),
  sums as (
    select p.user_id, sum(p.total)::int as total, count(*)::int as plays
      from public.lobble_plays p, bounds b
     where p.user_id is not null and p.total is not null
       and p.puzzle_date between b.since and b.until
     group by p.user_id
  )
  select (rank() over (order by s.total desc))::int as place,
         public.lobble_user_name(u.raw_user_meta_data) as name,
         nullif(u.raw_user_meta_data->>'avatar_url', '') as avatar_url,
         s.total,
         s.plays,
         s.user_id = auth.uid() as is_me
    from sums s
    join auth.users u on u.id = s.user_id
   order by s.total desc, s.plays asc, name
   limit 100
$$;

-- The logged-in player's own record: streak (days in a row with a finished Lobble, up to today or
-- yesterday), best streak, days played, average score. Null when not logged in.
create or replace function public.lobble_my_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with days as (
    select puzzle_date, total
      from public.lobble_plays
     where user_id = auth.uid() and total is not null
  ),
  runs as (
    select puzzle_date, puzzle_date - (row_number() over (order by puzzle_date))::int as grp
      from days
  ),
  streaks as (
    select grp, count(*)::int as len, max(puzzle_date) as last_day
      from runs group by grp
  )
  select case when auth.uid() is null then null else jsonb_build_object(
    'streak', coalesce((select len from streaks
                         where last_day >= public.lobble_today_date() - 1
                         order by last_day desc limit 1), 0),
    'best_streak', coalesce((select max(len) from streaks), 0),
    'played', (select count(*) from days),
    'average', (select round(avg(total))::int from days)
  ) end
$$;

-- Supabase grants execute on new functions to anon/authenticated by default: start from nothing.
revoke all on function public.lobble_today(uuid) from public, anon, authenticated;
revoke all on function public.lobble_open_round(date, int, uuid) from public, anon, authenticated;
revoke all on function public.lobble_guess(date, int, text, uuid) from public, anon, authenticated;
revoke all on function public.lobble_claim(uuid) from public, anon, authenticated;
revoke all on function public.lobble_leaderboard(text) from public, anon, authenticated;
revoke all on function public.lobble_my_stats() from public, anon, authenticated;

grant execute on function public.lobble_today(uuid) to anon, authenticated;
grant execute on function public.lobble_open_round(date, int, uuid) to anon, authenticated;
grant execute on function public.lobble_guess(date, int, text, uuid) to anon, authenticated;
grant execute on function public.lobble_claim(uuid) to authenticated;
grant execute on function public.lobble_leaderboard(text) to anon, authenticated;
grant execute on function public.lobble_my_stats() to authenticated;

-- ---------------------------------------------------------------- generator input

-- Ranked numbers for the generator (service role only): complete sets per tracked main account
-- (minis added onto their main, like the ranked page), brawler, mode and map. p_since limits to
-- sets started since then; null = all time.
create or replace function public.lobble_ranked_rows(p_since timestamptz default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb)
    from (
      select coalesce(rp.main_tag, rp.tag) as tag,
             sp.brawler_id,
             max(sp.brawler_name) as brawler_name,
             rs.mode,
             rs.map,
             count(*)::int as sets,
             count(*) filter (where rs.winning_team_index = sp.team_index)::int as wins
        from public.set_participants sp
        join public.ranked_sets rs on rs.id = sp.set_id
        join public.ranked_profiles rp on rp.tag = sp.player_tag and rp.active
       where rs.is_complete
         and sp.brawler_id is not null
         and (p_since is null or rs.started_at >= p_since)
       group by 1, 2, 4, 5
    ) x
$$;

revoke all on function public.lobble_ranked_rows(timestamptz) from public, anon, authenticated;
grant execute on function public.lobble_ranked_rows(timestamptz) to service_role;
