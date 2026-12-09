"use cache";

import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";
import { plainName } from "./playerPages";
import { buildPlayerDirectory, type DirectoryPlayer, type ExtraRow, type PersonRow, type RankedRow } from "./playerDirectory";

// Every player on the site, one per tag, minis under their main: what /spillere/ lists, for the
// public side (badges, player pages).

export async function getSitePlayers(): Promise<DirectoryPlayer[]> {
  cacheLife("hours");
  cacheTag("people", "ranked_profiles", "toplists");
  const { url, key } = supabaseEnv();
  const db = createClient(url, key, { auth: { persistSession: false } });
  const [people, ranked, extras] = await Promise.all([
    db.from("people").select("slug,name,bsid,created_at").not("bsid", "is", null),
    db.from("ranked_profiles").select("tag,name,active,main_tag,created_at,created_by_name,updated_at,updated_by_name"),
    db.from("toplist_players").select("tag,name,active,created_at,created_by_name,updated_at,updated_by_name"),
  ]);
  for (const [label, r] of Object.entries({ people, ranked, extras })) {
    if (r.error) throw new Error(`site players ${label}: ${r.error.message}`);
  }
  return buildPlayerDirectory({
    people: people.data as PersonRow[],
    ranked: ranked.data as RankedRow[],
    extras: extras.data as ExtraRow[],
  }).players;
}

export type PlayerProfile = { name: string | null; club: string | null; iconId: number | null; fetchedAt: string | null };

/** In-game name, club and icon per tag, from the daily Topplister run (toplist_stats), without colour codes. */
export async function getPlayerProfiles(): Promise<Record<string, PlayerProfile>> {
  cacheLife("hours");
  cacheTag("toplists");
  const { url, key } = supabaseEnv();
  const { data, error } = await createClient(url, key, { auth: { persistSession: false } })
    .from("toplist_stats")
    .select("tag,profile_name,club_name,icon_id,fetched_at");
  if (error) throw new Error(`player profiles: ${error.message}`);
  return Object.fromEntries(
    data.map((s) => [
      s.tag,
      {
        name: s.profile_name && plainName(s.profile_name),
        club: s.club_name && plainName(s.club_name),
        iconId: s.icon_id,
        fetchedAt: s.fetched_at,
      },
    ]),
  );
}
