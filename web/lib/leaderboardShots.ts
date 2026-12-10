"use cache";

import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";
import type { ShotEntry } from "./leaderboardHistory";

// Screenshots of the local leaderboard for the timeline on /wiki/ and /topplister/historie/ (migrations 051, 052). Editors add them
// on /wiki/skjermbilder/; that calls updateTag("leaderboard-screenshots") so the timeline shows them at once.

export type LeaderboardShot = {
  id: number;
  /** "2023-08-05": the timeline's order, year and (without a label) the date shown. */
  date: string;
  label: string | null;
  caption: string | null;
  image: string;
  /** The players on it, typed in from the picture (migration 052). */
  entries: ShotEntry[];
};

export async function getLeaderboardShots(): Promise<LeaderboardShot[]> {
  cacheLife("hours");
  cacheTag("leaderboard-screenshots");
  const { url, key } = supabaseEnv();
  const { data, error } = await createClient(url, key, { auth: { persistSession: false } })
    .from("leaderboard_screenshots")
    .select("id, taken_on, label, caption, image_url, entries")
    .order("taken_on")
    .order("id");
  if (error) throw new Error(`leaderboard screenshots: ${error.message}`);
  return data.map((r) => ({ id: r.id, date: r.taken_on, label: r.label, caption: r.caption, image: r.image_url, entries: (r.entries ?? []) as ShotEntry[] }));
}

/** Today ("2026-12-10"), where the #1 band ends. Cached so the page can be prerendered. */
export async function getToday(): Promise<string> {
  cacheLife("hours");
  return new Date().toISOString().slice(0, 10);
}
