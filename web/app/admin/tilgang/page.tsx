import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser, getRole, type AccessRequest, type PlayerRequest } from "@/lib/auth";
import { getSitePlayers } from "@/lib/sitePlayers";
import { createClient } from "@/lib/supabase/server";
import { SITE_TITLE } from "@/lib/slug";
import { Avatar, formatDate } from "@/components/AuthBits";
import ActionButton from "./ActionButton";
import { approvePlayerRequest, approveRequest, denyPlayerRequest, denyRequest, revokeEditor } from "./actions";

export const metadata: Metadata = { title: `Tilgang - ${SITE_TITLE}`, robots: { index: false } };

type Editor = { user_id: string; role: "admin" | "editor"; display_name: string | null; added_at: string };

export default function AccessAdminPage() {
  return (
    <div className="auth-panel wide">
      <h2>Forespørsler og tilgang</h2>
      <Suspense fallback={<p className="auth-small">Laster …</p>}>
        <AccessAdmin />
      </Suspense>
    </div>
  );
}

async function AccessAdmin() {
  const user = await getCurrentUser();
  if (!user) redirect("/logg-inn/?next=/admin/tilgang/");
  // Non-admins get the ordinary not-found page; the data below would be empty for them anyway
  // (RLS), and the actions would be refused by the database.
  if ((await getRole(user.id)) !== "admin") notFound();

  const supabase = await createClient();
  const [pendingRes, recentRes, editorsRes, playersRes] = await Promise.all([
    supabase.from("access_requests").select("*").eq("status", "pending").order("created_at"),
    supabase
      .from("access_requests")
      .select("*")
      .neq("status", "pending")
      .order("reviewed_at", { ascending: false })
      .limit(20),
    supabase.from("editors").select("user_id,role,display_name,added_at").order("added_at"),
    supabase.from("player_requests").select("*").eq("status", "pending").order("created_at"),
  ]);
  const players = (playersRes.data ?? []) as PlayerRequest[];
  const onSite = new Map((await getSitePlayers()).map((p) => [p.tag, p.name]));
  const pending = (pendingRes.data ?? []) as AccessRequest[];
  const recent = (recentRes.data ?? []) as AccessRequest[];
  const editors = (editorsRes.data ?? []) as Editor[];

  return (
    <>
      <h3>Ventende forespørsler ({pending.length})</h3>
      {pending.length === 0 && <p className="auth-small">Ingen forespørsler venter.</p>}
      <ul className="auth-list">
        {pending.map((r) => (
          <li key={r.id}>
            <div className="auth-user">
              <Avatar url={r.avatar_url} name={r.display_name ?? "?"} />
              <div>
                <strong>{r.display_name ?? "Ukjent"}</strong>
                {r.discord_username && <span className="auth-small"> @{r.discord_username}</span>}
                <div className="auth-small">{formatDate(r.created_at)}</div>
              </div>
            </div>
            <p className="auth-message">{r.message}</p>
            <div className="auth-actions">
              <ActionButton action={approveRequest} fields={{ id: r.id }} label="Godkjenn" />
              <ActionButton action={denyRequest} fields={{ id: r.id }} label="Avslå" variant="secondary" />
            </div>
          </li>
        ))}
      </ul>

      <h3 id="spillere">Spillere som vil bli lagt til ({players.length})</h3>
      <p className="auth-small">
        Fra <Link href="/hvem-er-med/">Hvem er med?</Link> og <Link href="/diverse/oversikt/#mangler">Sideoversikt</Link>. Godkjent kommer spilleren på Topplister og får en spillerside, og følges på Ranked Stats hvis det er bedt om.
      </p>
      {players.length === 0 && <p className="auth-small">Ingen forespørsler venter.</p>}
      <ul className="auth-list">
        {players.map((r) => (
          <li key={r.id}>
            <div>
              <strong>{r.name}</strong>{" "}
              <a className="auth-small" href={`https://brawlace.com/players/%23${r.tag.slice(1)}`}>
                {r.tag}
              </a>
              {r.main_tag ? (
                <strong className="auth-small">
                  {" "}
                  · mini-konto av {onSite.get(r.main_tag) ?? "ukjent"} ({r.main_tag})
                </strong>
              ) : (
                r.ranked && <strong className="auth-small"> · vil følges på Ranked Stats</strong>
              )}
            </div>
            <div className="auth-small">
              Spurt av {r.display_name ?? "Ukjent"}
              {r.discord_username && ` (@${r.discord_username})`} · {formatDate(r.created_at)}
            </div>
            {r.message && <p className="auth-message">{r.message}</p>}
            <div className="auth-actions">
              <ActionButton action={approvePlayerRequest} fields={{ id: r.id }} label={r.main_tag ? "Godkjenn som mini" : r.ranked ? "Godkjenn med ranked" : "Godkjenn"} />
              {r.ranked && !r.main_tag && !onSite.has(r.tag) && (
                <ActionButton action={approvePlayerRequest} fields={{ id: r.id, ranked: "false" }} label="Uten ranked" variant="secondary" />
              )}
              <ActionButton action={denyPlayerRequest} fields={{ id: r.id }} label="Avslå" variant="secondary" />
            </div>
          </li>
        ))}
      </ul>

      <h3>Redaktører ({editors.length})</h3>
      <ul className="auth-list">
        {editors.map((e) => (
          <li key={e.user_id} className="auth-row">
            <div>
              <strong>{e.display_name ?? "Ukjent"}</strong>{" "}
              <span className="auth-small">
                {e.role === "admin" ? "administrator" : "redaktør"} · siden {formatDate(e.added_at)}
              </span>
            </div>
            {e.user_id !== user.id && (
              <ActionButton
                action={revokeEditor}
                fields={{ user_id: e.user_id }}
                label="Fjern"
                confirm={`Ja, fjern ${e.display_name ?? "tilgangen"}`}
                variant="danger"
              />
            )}
          </li>
        ))}
      </ul>

      {recent.length > 0 && (
        <>
          <h3>Siste avgjørelser</h3>
          <ul className="auth-list compact">
            {recent.map((r) => (
              <li key={r.id}>
                <strong>{r.display_name ?? "Ukjent"}</strong>{" "}
                <span className={r.status === "approved" ? "auth-ok" : "auth-error"}>
                  {r.status === "approved" ? "godkjent" : "avslått"}
                </span>{" "}
                <span className="auth-small">{r.reviewed_at && formatDate(r.reviewed_at)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
