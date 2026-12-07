"use cache";

import "server-only";
import { cacheLife } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";
import { buildToplists, type Toplists, type ToplistsInput } from "./toplistsBuild";

// The yearly archive of Topplister (migration 044): rankedstats/toplists.py saves the rows behind
// the page every 31 December, and the lists are built from them like on the live page.

function client() {
  const { url, key } = supabaseEnv();
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Years with a snapshot, newest first. */
export async function getArchiveYears(): Promise<Array<{ year: number; takenAt: string }>> {
  cacheLife("hours");
  const { data, error } = await client()
    .from("toplist_snapshots")
    .select("year,taken_at")
    .order("year", { ascending: false });
  if (error) throw new Error(`toplist archive: ${error.message}`);
  return data.map((r) => ({ year: r.year, takenAt: r.taken_at }));
}

export async function getArchivedToplists(year: number): Promise<{ takenAt: string; toplists: Toplists } | null> {
  cacheLife("hours");
  const { data, error } = await client()
    .from("toplist_snapshots")
    .select("taken_at,data")
    .eq("year", year)
    .maybeSingle();
  if (error) throw new Error(`toplist archive ${year}: ${error.message}`);
  return data && { takenAt: data.taken_at, toplists: buildToplists(data.data as ToplistsInput) };
}
