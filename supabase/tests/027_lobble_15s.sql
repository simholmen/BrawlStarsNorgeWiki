-- Tests for 027_lobble_15s.sql. Run with tools/run_sql_test.sh (BEGIN ... ROLLBACK).
do $$ begin
  if public.lobble_limit_ms('best') <> 15000 or public.lobble_limit_ms('closest') <> 15000
     or public.lobble_limit_ms('brawler') <> 15000 then
    raise exception 'FAIL limits not 15 s';
  end if;
end $$;
select 'ok' as result;
