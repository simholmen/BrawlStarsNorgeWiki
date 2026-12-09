"use cache";

import "server-only";
import { cacheLife } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { PERSON_BY_ACCOUNT } from "./accounts";
import { supabaseEnv } from "./env";
import type { LobbleStats } from "./lobbleBadges";

/** Lobble points, #1 days and months won, per player (wiki slug or tag, lib/accounts.ts; migration 047). Finished days only. */
export async function getLobbleStats(): Promise<Record<string, LobbleStats>> {
  cacheLife("hours");
  const { url, key } = supabaseEnv();
  const { data, error } = await createClient(url, key, { auth: { persistSession: false } }).rpc("lobble_badge_stats");
  if (error) throw new Error(`lobble stats: ${error.message}`);
  const people: Record<string, LobbleStats> = {};
  for (const row of data as Array<LobbleStats & { user_id: string }>) {
    const slug = PERSON_BY_ACCOUNT[row.user_id];
    if (!slug) continue;
    const sum = people[slug] ?? { points: 0, wins: 0, months: [] };
    people[slug] = {
      points: sum.points + row.points,
      wins: sum.wins + row.wins,
      months: [...sum.months, ...row.months],
    };
  }
  return people;
}
