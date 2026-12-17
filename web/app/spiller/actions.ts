"use server";

import { createClient } from "@/lib/supabase/server";
import { isValidTag, normalizeTag } from "@/lib/rankedTag";

// The request form on the Sideoversikt (/diverse/oversikt/) and /hvem-er-med/: anyone can ask for a player to be added, logged in or not. The
// database function (migrations 049 and 053) fills in who asked when logged in, and holds the limits.

export type PlayerRequestResult = { ok: boolean; message: string };

/** `trap`: a field hidden from people. Bots fill in every field, so a filled one is quietly dropped. */
export async function sendPlayerRequest(
  rawTag: string,
  rawName: string,
  rawMessage: string,
  ranked: boolean,
  /** For a mini account: the main's tag. */
  rawMainTag: string | null,
  trap = "",
): Promise<PlayerRequestResult> {
  const tag = normalizeTag(String(rawTag ?? ""));
  if (!isValidTag(tag)) {
    return { ok: false, message: "Ugyldig tag. Brawl Stars-tagger bruker bare 0289PYLQGRJCUV, f.eks. #2GY22JUR." };
  }
  const mainTag = rawMainTag === null ? null : normalizeTag(String(rawMainTag));
  if (mainTag && !isValidTag(mainTag)) return { ok: false, message: "Taggen til hovedkontoen er ugyldig." };
  const name = String(rawName ?? "").trim();
  if (name.length < 1 || name.length > 60) return { ok: false, message: "Skriv et navn (1–60 tegn)." };
  const message = String(rawMessage ?? "").trim();
  if (message.length > 300) return { ok: false, message: "Meldingen kan være maks 300 tegn." };

  const sent = { ok: true, message: `Sendt! En admin ser på det, og ${name} kommer på ${ranked || mainTag ? "Ranked Stats" : "siden"} når det er godkjent.` };
  if (trap) return sent;

  const supabase = await createClient();
  const { error } = await supabase.rpc("request_player", { p_tag: tag, p_name: name, p_message: message, p_ranked: ranked === true, p_main_tag: mainTag });
  if (error) {
    if (error.code === "P0001") return { ok: false, message: error.message };
    if (error.code === "23505") return { ok: false, message: `Noen har allerede bedt om ${tag}. En admin ser på det.` };
    return { ok: false, message: "Kunne ikke sende forespørselen. Prøv igjen senere." };
  }
  return sent;
}
