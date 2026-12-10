"use cache";

import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

// Screenshots of the local leaderboard for the timeline on /wiki/ (migration 051). Editors add them
// on /wiki/skjermbilder/; that calls updateTag("leaderboard-screenshots") so the timeline shows them at once.

export type LeaderboardShot = {
  id: number;
  /** "2023-08-05": the timeline's order, year and (without a label) the date shown. */
  date: string;
  label: string | null;
  caption: string | null;
  image: string;
};

export async function getLeaderboardShots(): Promise<LeaderboardShot[]> {
  cacheLife("hours");
  cacheTag("leaderboard-screenshots");
  const { url, key } = supabaseEnv();
  const { data, error } = await createClient(url, key, { auth: { persistSession: false } })
    .from("leaderboard_screenshots")
    .select("id, taken_on, label, caption, image_url")
    .order("taken_on")
    .order("id");
  if (error) throw new Error(`leaderboard screenshots: ${error.message}`);
  return data.map((r) => ({ id: r.id, date: r.taken_on, label: r.label, caption: r.caption, image: r.image_url }));
}
