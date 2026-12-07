"use cache";

import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";
import { getToplists } from "./toplists";
import { findPlacings, type Placing } from "./toplistSearch";
import { totalList } from "./toplistTotal";

// The numbers on person pages: the person's place in every list on /topplister/ (without minis),
// and their rank this season.

export type CurrentRank = { label: string; tier: string; elo: number | null };
export type PlayerStats = { placings: Placing[]; currentRank: CurrentRank | null };

const DAY_MS = 24 * 60 * 60 * 1000;

/** Per tag ("#2GY22JUR"), for everyone with a wiki page. Refreshed every 30 min, like ingest. */
export async function getPlayerStats(): Promise<Record<string, PlayerStats>> {
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  cacheTag("toplists", "people", "ranked_profiles", "players");
  const { lists } = await getToplists();
  const all = [totalList(lists), ...lists];
  const tags = all[0].entries.filter((e) => e.href).map((e) => e.tag);

  // Only the last day: a player without a rank this season gets no new snapshots, and last
  // season's rank isn't their rank now. Newest first, so the first row per tag is the latest.
  const { url, key } = supabaseEnv();
  const { data, error } = await createClient(url, key, { auth: { persistSession: false } })
    .from("v_player_rank_snapshots")
    .select("player_tag,ranked_elo,rank_label,tier_name")
    .in("player_tag", tags)
    .gte("fetched_at", new Date(Date.now() - DAY_MS).toISOString())
    .order("fetched_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(`current ranks: ${error.message}`);
  const ranks = new Map<string, CurrentRank>();
  for (const r of data) {
    if (r.rank_label && !ranks.has(r.player_tag)) {
      ranks.set(r.player_tag, { label: r.rank_label, tier: r.tier_name, elo: r.ranked_elo });
    }
  }

  return Object.fromEntries(
    tags.map((tag) => [tag, { placings: findPlacings(all, tag), currentRank: ranks.get(tag) ?? null }]),
  );
}
