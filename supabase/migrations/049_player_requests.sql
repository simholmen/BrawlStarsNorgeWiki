-- supabase/migrations/049_player_requests.sql
--
-- "Mangler du?" on /spiller/: anyone, logged in or not, can ask for a player to be added to the
-- site (request_player). An admin approves on /admin/tilgang/, which adds them as a Topplister
-- player (toplist_players), so they get a player page at /spiller/<TAG>/. Like access_requests
-- (migration 012), approve/deny are security definer functions that check is_admin() themselves.
--
-- SAFETY / RE-RUNNABILITY: create-if-not-exists, create-or-replace, drop-then-create. Changes no data.
-- HOW TO APPLY: npx supabase db push --remote

create table if not exists public.player_requests (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid references auth.users (id) on delete cascade,  -- null: not logged in
  discord_username  text,
  display_name      text,
  avatar_url        text,
  tag               text not null check (tag ~ '^#[0289PYLQGRJCUV]{3,14}$'),
  name              text not null check (char_length(btrim(name)) between 1 and 60),
  message           text check (message is null or char_length(message) <= 300),
  status            text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  created_at        timestamptz not null default now(),
  reviewed_at       timestamptz,
  reviewed_by       uuid references auth.users (id) on delete set null
);

create unique index if not exists player_requests_one_pending_per_tag
  on public.player_requests (tag)
  where status = 'pending';

create index if not exists player_requests_status_created
  on public.player_requests (status, created_at desc);

alter table public.player_requests enable row level security;

-- Is the tag ("#ABC") on the site already: wiki page, active ranked profile or Topplister player.
create or replace function public.player_on_site(t text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.people p where upper(btrim(p.bsid)) = substr(t, 2))
      or exists (select 1 from public.ranked_profiles r where r.tag = t and r.active)
      or exists (select 1 from public.toplist_players x where x.tag = t and x.active);
$$;

revoke all on function public.player_on_site(text) from public, anon, authenticated;

-- The only way in: anyone, logged in or not, through this function (no insert grant on the table).
-- Logged in, the request carries who asked (Discord name/avatar from auth.users). Limits, as nobody
-- has to log in: one pending request per tag, none for players on the site, at most 5 pending per
-- logged-in person and at most 50 pending in all, so a flood stops until an admin catches up.
create or replace function public.request_player(p_tag text, p_name text, p_message text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t text := '#' || upper(regexp_replace(coalesce(p_tag, ''), '[\s#]', '', 'g'));
  meta jsonb;
  who text;
begin
  if t !~ '^#[0289PYLQGRJCUV]{3,14}$' then
    raise exception 'Ugyldig tag. Brawl Stars-tagger bruker bare 0289PYLQGRJCUV, f.eks. #2GY22JUR.' using errcode = 'P0001';
  end if;
  if public.player_on_site(t) then
    raise exception 'Spilleren er allerede på siden.' using errcode = 'P0001';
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

  insert into public.player_requests (user_id, discord_username, display_name, avatar_url, tag, name, message)
  values (
    auth.uid(),
    who,
    coalesce(meta->'custom_claims'->>'global_name', meta->>'full_name', meta->>'name', who),
    meta->>'avatar_url',
    t,
    btrim(coalesce(p_name, '')),
    nullif(btrim(coalesce(p_message, '')), '')
  );
end;
$$;

revoke all on function public.request_player(text, text, text) from public;
grant execute on function public.request_player(text, text, text) to anon, authenticated;

drop policy if exists "player_requests_select" on public.player_requests;
create policy "player_requests_select"
  on public.player_requests
  for select
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on public.player_requests from anon, authenticated;
grant select on public.player_requests to authenticated;
grant all on public.player_requests to service_role;

-- Approve: add them as a Topplister player (an old, switched-off row is switched back on), unless
-- they got on the site some other way in the meantime. The toplist_players trigger records the
-- admin as the one who added them.
create or replace function public.approve_player_request(request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  req public.player_requests;
begin
  if not public.is_admin() then
    raise exception 'Bare administratorer kan gjøre dette.' using errcode = '42501';
  end if;

  select * into req from public.player_requests r where r.id = request_id for update;
  if not found or req.status <> 'pending' then
    raise exception 'Forespørselen finnes ikke eller er allerede behandlet.' using errcode = 'P0002';
  end if;

  if not public.player_on_site(req.tag) then
    insert into public.toplist_players (tag, name)
    values (req.tag, req.name)
    on conflict (tag) do update set active = true, name = excluded.name;
  end if;

  update public.player_requests
     set status = 'approved', reviewed_at = now(), reviewed_by = auth.uid()
   where id = request_id;
end;
$$;

create or replace function public.deny_player_request(request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Bare administratorer kan gjøre dette.' using errcode = '42501';
  end if;

  update public.player_requests
     set status = 'denied', reviewed_at = now(), reviewed_by = auth.uid()
   where id = request_id and status = 'pending';
  if not found then
    raise exception 'Forespørselen finnes ikke eller er allerede behandlet.' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.approve_player_request(uuid) from public, anon;
revoke all on function public.deny_player_request(uuid) from public, anon;
grant execute on function public.approve_player_request(uuid) to authenticated;
grant execute on function public.deny_player_request(uuid) to authenticated;
