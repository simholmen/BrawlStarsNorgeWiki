"use cache";

import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { rankContributors, type AccountContributions, type ContributorRank } from "./contributorRanks";
import { supabaseEnv } from "./env";

/** The top 3 contributors, per person slug (migration 046). Saving a page or adding a player refreshes it. */
export async function getContributors(): Promise<Record<string, ContributorRank>> {
  cacheLife("hours");
  cacheTag("people", "clubs", "ranked_profiles", "toplists");
  const { url, key } = supabaseEnv();
  const { data, error } = await createClient(url, key, { auth: { persistSession: false } }).rpc("wiki_contributors");
  if (error) throw new Error(`contributors: ${error.message}`);
  return rankContributors(data as AccountContributions[]);
}
