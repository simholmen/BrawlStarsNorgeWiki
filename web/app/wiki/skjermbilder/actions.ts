"use server";

import { updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseEntries } from "@/lib/leaderboardHistory";
import { isWikiImageUrl } from "@/lib/uploads";

// Writes for leaderboard_screenshots (migration 051). Runs as the logged-in visitor, so RLS decides
// (editors only); the checks here only give clear Norwegian messages.

export type ShotResult = { ok: boolean; message: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function clean(text: unknown, max: number): string | null {
  const t = String(text ?? "").trim().replace(/\s+/g, " ");
  return t ? t.slice(0, max) : null;
}

export type ShotFields = { date: string; label?: string; caption?: string; entries?: string };

function checkDate(date: string): string | null {
  if (!DATE_RE.test(date)) return "Velg datoen bildet er fra.";
  if (date < "2017-01-01" || date > new Date().toISOString().slice(0, 10)) return "Datoen må være mellom 2017 og i dag.";
  return null;
}

function row(input: ShotFields) {
  return {
    taken_on: input.date,
    label: clean(input.label, 40),
    caption: clean(input.caption, 200),
    // Only when given: the forms don't show the players for now, and editing must keep them.
    ...(input.entries !== undefined && { entries: parseEntries(input.entries).slice(0, 200) }),
  };
}

export async function addLeaderboardShot(input: ShotFields & { image: string }): Promise<ShotResult> {
  const bad = checkDate(input.date);
  if (bad) return { ok: false, message: bad };
  if (!isWikiImageUrl(input.image)) return { ok: false, message: "Bildet ble ikke lastet opp riktig. Prøv igjen." };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { ok: false, message: "Du er ikke logget inn lenger. Logg inn på nytt." };

  const { error } = await supabase.from("leaderboard_screenshots").insert({ ...row(input), image_url: input.image });
  if (error) {
    return {
      ok: false,
      message: error.code === "42501" ? "Du har ikke redigeringstilgang." : "Kunne ikke lagre. Prøv igjen.",
    };
  }
  updateTag("leaderboard-screenshots");
  return { ok: true, message: "Lagt til på tidslinja." };
}

/** Change a screenshot's date and texts (not the picture). Its players stay unless given. */
export async function updateLeaderboardShot(id: number, input: ShotFields): Promise<ShotResult> {
  const bad = checkDate(input.date);
  if (bad) return { ok: false, message: bad };
  const supabase = await createClient();
  const { data, error } = await supabase.from("leaderboard_screenshots").update(row(input)).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, message: "Kunne ikke lagre (har du redigeringstilgang?)." };
  updateTag("leaderboard-screenshots");
  return { ok: true, message: "Lagret." };
}

export async function deleteLeaderboardShot(id: number): Promise<ShotResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("leaderboard_screenshots").delete().eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, message: "Kunne ikke fjerne bildet (har du redigeringstilgang?)." };
  updateTag("leaderboard-screenshots");
  return { ok: true, message: "Fjernet." };
}
