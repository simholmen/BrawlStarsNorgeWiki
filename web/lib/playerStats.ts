"use cache";

import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";
import { getToplists } from "./toplists";
import { findPlacings, type Placing } from "./toplistSearch";
import { totalList } from "./toplistTotal";

// The numbers on player and person pages: the player's place in every list on /topplister/
// (without minis), and their rank this season.

export type CurrentRank = { label: string; tier: string; elo: number | null };
export type PlayerStats = { placings: Placing[]; currentRank: CurrentRank | null };

const DAY_MS = 24 * 60 * 60 * 1000;
const TAGS_PER_QUERY = 100;

/** Per tag ("#2GY22JUR"), for everyone on Topplister. Refreshed every 30 min, like ingest. */
export async function getPlayerStats(): Promise<Record<string, PlayerStats>> {
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  cacheTag("toplists", "people", "ranked_profiles", "players");
  const { lists } = await getToplists();
  const all = [totalList(lists), ...lists];
  const tags = all[0].entries.map((e) => e.tag);

  // Only the last day: a player without a rank this season gets no new snapshots, and last
  // season's rank isn't their rank now. Newest first, so the first row per tag is the latest.
  // In chunks: hundreds of tags in one `in` filter make the request URL too long.
  const { url, key } = supabaseEnv();
  const db = createClient(url, key, { auth: { persistSession: false } });
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const chunks = Array.from({ length: Math.ceil(tags.length / TAGS_PER_QUERY) }, (_, i) =>
    tags.slice(i * TAGS_PER_QUERY, (i + 1) * TAGS_PER_QUERY),
  );
  const results = await Promise.all(
    chunks.map((chunk) =>
      db
        .from("v_player_rank_snapshots")
        .select("player_tag,ranked_elo,rank_label,tier_name")
        .in("player_tag", chunk)
        .gte("fetched_at", since)
        .order("fetched_at", { ascending: false })
        .limit(1000),
    ),
  );
  const ranks = new Map<string, CurrentRank>();
  for (const { data, error } of results) {
    if (error) throw new Error(`current ranks: ${error.message}`);
    for (const r of data) {
      if (r.rank_label && !ranks.has(r.player_tag)) {
        ranks.set(r.player_tag, { label: r.rank_label, tier: r.tier_name, elo: r.ranked_elo });
      }
    }
  }

  return Object.fromEntries(
    tags.map((tag) => [tag, { placings: findPlacings(all, tag), currentRank: ranks.get(tag) ?? null }]),
  );
}
