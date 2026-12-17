-- supabase/tests/053_player_requests_ranked.sql
--
-- Tests for 053. Run with tools/run_sql_test.sh (BEGIN ... ROLLBACK), e.g. before applying:
--   tools/run_sql_test.sh supabase/tests/053_player_requests_ranked.sql supabase/migrations/053_player_requests_ranked.sql

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values
  ('00000000-0000-4000-8000-00000000f001', '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'test-admin53@example.invalid', '{"full_name":"admin53"}', '{}', now(), now()),
  ('00000000-0000-4000-8000-00000000f002', '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'test-user53@example.invalid', '{"full_name":"user53"}', '{}', now(), now());
insert into public.editors (user_id, role, display_name) values
  ('00000000-0000-4000-8000-00000000f001', 'admin', 'Admin 53');

-- Pending requests that are already there must not trip the limit of 50.
update public.player_requests set status = 'denied' where status = 'pending';
insert into public.toplist_players (tag, name) values ('#PYLQ0289PYLQ', 'Kjent navn');
insert into public.ranked_profiles (tag, name) values ('#PYLQ0289PYLG', 'Alt med');

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin
  -- The three-argument call (the site before this migration) still works.
  perform public.request_player(p_tag => '#PYLQ0289PYLR', p_name => 'Bare topp', p_message => '');
  perform public.request_player('#PYLQ0289PYLJ', 'Ny ranked', '', true);
  perform public.request_player('#PYLQ0289PYLC', 'Ny uten ranked', '', true);
  perform public.request_player('#PYLQ0289PYLQ', 'Feil navn', '', true);
  perform public.request_player('#PYLQ0289PYL8', 'Mini', '', false, 'pylq0289pylg');
  begin perform public.request_player('#PYLQ0289PYL9', 'x', '', false, '#PYLQ0289PYLQ');
    raise exception 'FAIL mini of a main that is not on ranked';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin perform public.request_player('#PYLQ0289PYL9', 'x', '', false, '#PYLQ0289PYL9');
    raise exception 'FAIL own mini';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin perform public.request_player('#PYLQ0289PYLG', 'x', '', true);
    raise exception 'FAIL ranked player can be requested';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin perform public.approve_player_request('00000000-0000-4000-8000-00000000f001');
    raise exception 'FAIL anon can approve';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
update public.player_requests set status = 'denied' where tag = '#PYLQ0289PYLQ' and status = 'pending';
set local role anon;
do $$ begin
  begin perform public.request_player('#PYLQ0289PYLQ', 'x', '', false);
    raise exception 'FAIL player on the site can be requested without ranked';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  perform public.request_player('#PYLQ0289PYLQ', 'Feil navn', '', true);
end $$;

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000f002","role":"authenticated"}', true);
do $$ begin
  begin perform public.approve_player_request('00000000-0000-4000-8000-00000000f001');
    raise exception 'FAIL non-admin can approve';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000f001","role":"authenticated"}', true);
do $$ declare r record; begin
  for r in select id, tag from public.player_requests where status = 'pending' loop
    perform public.approve_player_request(r.id, r.tag <> '#PYLQ0289PYLC');
  end loop;
  if not exists (select 1 from public.toplist_players where tag = '#PYLQ0289PYLR' and active)
     or exists (select 1 from public.ranked_profiles where tag = '#PYLQ0289PYLR') then
    raise exception 'FAIL plain request'; end if;
  if not exists (select 1 from public.ranked_profiles where tag = '#PYLQ0289PYLJ' and active and name = 'Ny ranked') then
    raise exception 'FAIL ranked request'; end if;
  if not exists (select 1 from public.toplist_players where tag = '#PYLQ0289PYLC' and active)
     or exists (select 1 from public.ranked_profiles where tag = '#PYLQ0289PYLC') then
    raise exception 'FAIL approve without ranked'; end if;
  if not exists (select 1 from public.ranked_profiles where tag = '#PYLQ0289PYLQ' and active and name = 'Kjent navn') then
    raise exception 'FAIL known player keeps their name'; end if;
  if not exists (select 1 from public.ranked_profiles where tag = '#PYLQ0289PYL8' and active and main_tag = '#PYLQ0289PYLG') then
    raise exception 'FAIL mini request'; end if;
  if exists (select 1 from public.player_requests where status = 'pending') then
    raise exception 'FAIL still pending'; end if;
end $$;

reset role;
select 'all 053 tests passed' as result;
