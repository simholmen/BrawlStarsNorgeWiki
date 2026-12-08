-- supabase/migrations/048_toplist_peak_elo.sql
--
-- The highest current ranked elo we have seen on each account. "Høyeste ranked-elo" on
-- /topplister/ lowers some all-time elos from the old ranked system to the start of a rank
-- (web/lib/toplistsBuild.ts fairRankedElo); those accounts now show this number when it's higher.
-- Kept by a trigger, since ranked_elo drops at every season reset and several scripts write it.
-- Starts from the ranked history (player_rank_snapshots) for tracked players.
--
-- Also remembers the all-time elo of every account it lowers (old_system_elo). Without that, a
-- 9816 from the old system at Masters I would count in full the day the player reaches Masters II.
-- It stays adjusted until the profile shows another all-time elo, i.e. a higher one really reached.
--
-- Apply BEFORE deploying the code: the page selects these columns.
--
-- SAFETY / RE-RUNNABILITY: adds two columns and a trigger; the backfill only ever raises the number.
-- HOW TO APPLY: npx supabase db push --remote

alter table public.toplist_stats add column if not exists peak_ranked_elo int;
alter table public.toplist_stats add column if not exists old_system_elo int;

create or replace function public.toplist_stats_keep_peak_elo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- greatest() ignores nulls.
  if tg_op = 'UPDATE' then
    new.peak_ranked_elo := greatest(old.peak_ranked_elo, new.peak_ranked_elo, new.ranked_elo);
  else
    new.peak_ranked_elo := greatest(new.peak_ranked_elo, new.ranked_elo);
  end if;
  -- At or above the start of the next rank: RANK_FLOOR in web/lib/toplistsBuild.ts.
  if new.highest_ranked_elo >= (case new.highest_ranked_rank
      when 10 then 3500 when 11 then 4000 when 12 then 4500
      when 13 then 5000 when 14 then 5500 when 15 then 6000
      when 16 then 6750 when 17 then 7500 when 18 then 8250
      when 19 then 9250 when 20 then 10250 when 21 then 11250
    end) then
    new.old_system_elo := new.highest_ranked_elo;
  end if;
  return new;
end;
$$;

drop trigger if exists toplist_stats_peak_elo on public.toplist_stats;
create trigger toplist_stats_peak_elo
  before insert or update on public.toplist_stats
  for each row execute function public.toplist_stats_keep_peak_elo();

-- Also runs the trigger on every row, which fills old_system_elo.
update public.toplist_stats t
set peak_ranked_elo = greatest(
  t.peak_ranked_elo,
  t.ranked_elo,
  (select max(s.ranked_elo) from public.player_rank_snapshots s where s.player_tag = t.tag)
);
