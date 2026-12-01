-- supabase/migrations/041_lobble_custom_names.sql
--
-- Lobble: logged-in players can choose the name others see (profile, leaderboards, Flest #1 and
-- the Discord posts) instead of their Discord name. Leaving it empty goes back to the Discord name.
--
--   lobble_names                  one custom name per user (keyed by user, looked up by Discord id).
--   lobble_discord_name(meta)     the name from Discord, as lobble_user_name was before.
--   lobble_user_name(meta)        the custom name if there is one, else the Discord name. Every
--                                 Lobble function already goes through this, so nothing else changes.
--   lobble_set_name(p_name)       set it (or clear it with '' / null), for the logged-in player.
--                                 Same rules as guest names (2-20 characters: letters, numbers,
--                                 space . - _), and not a name another player already shows under
--                                 (case-insensitive), so nobody can pose as someone else.
--   lobble_my_name()              {name, discord_name, custom} for the profile's edit form.
--
-- SAFETY / RE-RUNNABILITY: create table if not exists; create or replace.
-- HOW TO APPLY: npx supabase db push --remote

create table if not exists public.lobble_names (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  discord_id  text not null unique,
  name        text not null,
  updated_at  timestamptz not null default now()
);
create unique index if not exists lobble_names_name_idx on public.lobble_names (lower(name));

alter table public.lobble_names enable row level security;
revoke all on public.lobble_names from anon, authenticated;
grant all on public.lobble_names to service_role;

-- The old lobble_user_name, unchanged: the name Discord gives.
create or replace function public.lobble_discord_name(p_meta jsonb)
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
revoke all on function public.lobble_discord_name(jsonb) from public, anon, authenticated;

-- Now stable, not immutable: it reads lobble_names. Callers are security definer functions.
create or replace function public.lobble_user_name(p_meta jsonb)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select n.name from public.lobble_names n
      where n.discord_id in (p_meta->>'provider_id', p_meta->>'sub')
      limit 1),
    public.lobble_discord_name(p_meta))
$$;
revoke all on function public.lobble_user_name(jsonb) from public, anon, authenticated;

create or replace function public.lobble_set_name(p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  did text;
  n text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  meta jsonb;
begin
  if uid is null then
    raise exception 'Logg inn for å endre navnet ditt.';
  end if;
  select raw_user_meta_data into meta from auth.users where id = uid;
  if n = '' then
    delete from public.lobble_names where user_id = uid;
    return public.lobble_discord_name(meta);
  end if;
  if char_length(n) < 2 or char_length(n) > 20 or n !~ '^[[:alnum:] ._-]+$' or n !~ '[[:alnum:]]' then
    raise exception 'Navnet må være 2–20 tegn: bokstaver, tall, mellomrom, punktum, bindestrek eller understrek.';
  end if;
  did := public.lobble_discord_id(uid);
  if did is null then
    raise exception 'Fant ikke Discord-kontoen din.';
  end if;
  -- Taken: another player's custom name, or the Discord name of another player on Lobble.
  if exists (select 1 from public.lobble_names x where x.user_id <> uid and lower(x.name) = lower(n))
     or exists (select 1 from auth.users u
                 where u.id <> uid
                   and lower(public.lobble_discord_name(u.raw_user_meta_data)) = lower(n)
                   and exists (select 1 from public.lobble_plays p where p.user_id = u.id)) then
    raise exception 'Det navnet er allerede tatt av en annen spiller.';
  end if;
  insert into public.lobble_names (user_id, discord_id, name)
  values (uid, did, n)
  on conflict (user_id) do update set discord_id = excluded.discord_id, name = excluded.name, updated_at = now();
  return n;
end;
$$;
revoke all on function public.lobble_set_name(text) from public, anon, authenticated;
grant execute on function public.lobble_set_name(text) to authenticated;

create or replace function public.lobble_my_name()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'name', public.lobble_user_name(u.raw_user_meta_data),
           'discord_name', public.lobble_discord_name(u.raw_user_meta_data),
           'custom', exists (select 1 from public.lobble_names n where n.user_id = u.id))
    from auth.users u
   where u.id = auth.uid()
$$;
revoke all on function public.lobble_my_name() from public, anon, authenticated;
grant execute on function public.lobble_my_name() to authenticated;
