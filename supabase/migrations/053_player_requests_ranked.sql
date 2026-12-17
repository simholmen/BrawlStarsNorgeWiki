-- supabase/migrations/053_player_requests_ranked.sql
--
-- Player requests (migration 049) can ask to be followed on Ranked Stats too, also for a player who
-- is already on the site but not on the ranked roster. Approving adds them to ranked_profiles; with
-- with_ranked = false an admin adds only the player.
--
-- A request can also be for a mini account (main_tag: the main's tag). The main must be on Ranked
-- Stats, as minis live under a ranked profile (migration 017). Approving adds the mini under it.
--
-- The functions get new arguments with defaults, so calls without it work as before.
--
-- SAFETY / RE-RUNNABILITY: if-not-exists, drop-then-create. Changes no data.
-- HOW TO APPLY: npx supabase db push --remote

alter table public.player_requests add column if not exists ranked boolean not null default false;
alter table public.player_requests add column if not exists main_tag text
  check (main_tag is null or (main_tag ~ '^#[0289PYLQGRJCUV]{3,14}$' and main_tag <> tag));

-- Same limits as before. A player on the site can only be asked for with p_ranked, and not when
-- already followed on Ranked Stats (as a main or a mini).
drop function if exists public.request_player(text, text, text);
drop function if exists public.request_player(text, text, text, boolean);
create or replace function public.request_player(
  p_tag text, p_name text, p_message text, p_ranked boolean default false, p_main_tag text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t text := '#' || upper(regexp_replace(coalesce(p_tag, ''), '[\s#]', '', 'g'));
  main text := '#' || nullif(upper(regexp_replace(coalesce(p_main_tag, ''), '[\s#]', '', 'g')), '');  -- null: not a mini
  want_ranked boolean := coalesce(p_ranked, false) or main is not null;
  meta jsonb;
  who text;
begin
  if t !~ '^#[0289PYLQGRJCUV]{3,14}$' then
    raise exception 'Ugyldig tag. Brawl Stars-tagger bruker bare 0289PYLQGRJCUV, f.eks. #2GY22JUR.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.ranked_profiles r where r.tag = t and r.active) then
    raise exception 'Spilleren er allerede med, også på Ranked Stats.' using errcode = 'P0001';
  end if;
  if main = t then
    raise exception 'En konto kan ikke være sin egen mini.' using errcode = 'P0001';
  end if;
  if main is not null
     and not exists (select 1 from public.ranked_profiles r where r.tag = main and r.active and r.main_tag is null) then
    raise exception 'Hovedkontoen (%) må være med på Ranked Stats først, og kan ikke selv være en mini.', main using errcode = 'P0001';
  end if;
  if not want_ranked and public.player_on_site(t) then
    raise exception 'Spilleren er allerede med. Huk av for Ranked Stats hvis du vil be om det.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.player_requests r where r.tag = t and r.status = 'pending') then
    raise exception 'Noen har allerede bedt om %. En admin ser på det.', t using errcode = 'P0001';
  end if;
  if (select count(*) from public.player_requests r where r.status = 'pending') >= 50 then
    raise exception 'Det er mange forespørsler som venter akkurat nå. Prøv igjen om en stund.' using errcode = 'P0001';
  end if;
  if auth.uid() is not null then
    if (select count(*) from public.player_requests r where r.user_id = auth.uid() and r.status = 'pending') >= 5 then
      raise exception 'Du har allerede 5 forespørsler som venter. Vent til en admin har sett på dem.' using errcode = 'P0001';
    end if;
    select u.raw_user_meta_data into meta from auth.users u where u.id = auth.uid();
    who := coalesce(meta->>'user_name', meta->>'preferred_username', meta->>'name');
  end if;

  insert into public.player_requests (user_id, discord_username, display_name, avatar_url, tag, name, message, ranked, main_tag)
  values (
    auth.uid(),
    who,
    coalesce(meta->'custom_claims'->>'global_name', meta->>'full_name', meta->>'name', who),
    meta->>'avatar_url',
    t,
    btrim(coalesce(p_name, '')),
    nullif(btrim(coalesce(p_message, '')), ''),
    want_ranked,
    main
  );
end;
$$;

revoke all on function public.request_player(text, text, text, boolean, text) from public;
grant execute on function public.request_player(text, text, text, boolean, text) to anon, authenticated;

drop function if exists public.approve_player_request(uuid);
create or replace function public.approve_player_request(request_id uuid, with_ranked boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  req public.player_requests;
  known_name text;
begin
  if not public.is_admin() then
    raise exception 'Bare administratorer kan gjøre dette.' using errcode = '42501';
  end if;

  select * into req from public.player_requests r where r.id = request_id for update;
  if not found or req.status <> 'pending' then
    raise exception 'Forespørselen finnes ikke eller er allerede behandlet.' using errcode = 'P0002';
  end if;

  if req.main_tag is not null
     and not exists (select 1 from public.ranked_profiles r where r.tag = req.main_tag and r.active and r.main_tag is null) then
    raise exception 'Hovedkontoen (%) er ikke lenger en egen profil på Ranked Stats.', req.main_tag using errcode = 'P0001';
  end if;

  if req.ranked and with_ranked then
    -- The ranked name shows ahead of the toplist one, so a request must not rename a known player.
    known_name := coalesce(
      (select p.name from public.people p where upper(btrim(p.bsid)) = substr(req.tag, 2) limit 1),
      (select x.name from public.toplist_players x where x.tag = req.tag and x.active),
      req.name
    );
    insert into public.ranked_profiles as r (tag, name, main_tag)
    values (req.tag, known_name, req.main_tag)
    on conflict (tag) do update set active = true, main_tag = excluded.main_tag, name = excluded.name
      where not r.active;
  elsif not public.player_on_site(req.tag) then
    insert into public.toplist_players (tag, name)
    values (req.tag, req.name)
    on conflict (tag) do update set active = true, name = excluded.name;
  end if;

  update public.player_requests
     set status = 'approved', reviewed_at = now(), reviewed_by = auth.uid()
   where id = request_id;
end;
$$;

revoke all on function public.approve_player_request(uuid, boolean) from public, anon;
grant execute on function public.approve_player_request(uuid, boolean) to authenticated;
