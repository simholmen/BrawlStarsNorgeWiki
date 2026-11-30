-- supabase/migrations/033_lobble_ranked_legendary.sql
--
-- Lobble's ranked rounds only use high-rank play: a set counts for a player only when that player
-- was Legendary, Masters or Pro in it (set_participants.rank_value >= 16, Legendary I in
-- rank_tiers). Sets with no rank recorded are left out too. This feeds every round built from
-- lobble_ranked_rows (rankedstats/lobble_generate.py): "best at", the brawler guess and its clues.
-- Puzzles that are already generated keep their numbers.
--
-- SAFETY / RE-RUNNABILITY: create or replace, same signature and grants as 026.
-- HOW TO APPLY: npx supabase db push --remote
-- TEST: tools/run_sql_test.sh supabase/tests/033_lobble_ranked_legendary.sql supabase/migrations/033_lobble_ranked_legendary.sql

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
         and sp.rank_value >= 16 -- Legendary I and up (Legendary, Masters, Pro)
         and (p_since is null or rs.started_at >= p_since)
       group by 1, 2, 4, 5
    ) x
$$;

revoke all on function public.lobble_ranked_rows(timestamptz) from public, anon, authenticated;
grant execute on function public.lobble_ranked_rows(timestamptz) to service_role;
