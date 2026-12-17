"use client";

import { useState, useTransition } from "react";
import TagInput from "@/components/TagInput";
import { sendPlayerRequest, type PlayerRequestResult } from "@/app/spiller/actions";
import { track } from "@/lib/analytics";
import { useViewer } from "@/lib/useViewer";

/**
 * The request form on the Sideoversikt and "Hvem er med?": anyone can ask for a player to be added, no login needed; an admin
 * approves it on /admin/tilgang/. Logged in, the admin also sees who asked.
 */
export default function RequestPlayer({
  via,
  initialTag = "",
  initialName = "",
  initialRanked = false,
  initialMainTag,
}: {
  /** Which page it's on, for analytics. */
  via: "sideoversikt" | "hvem-er-med";
  initialTag?: string;
  initialName?: string;
  initialRanked?: boolean;
  /** Set: the request is for a mini account of this player. */
  initialMainTag?: string;
}) {
  const viewer = useViewer();
  const [tag, setTag] = useState(initialTag);
  const [name, setName] = useState(initialName);
  const [ranked, setRanked] = useState(initialRanked);
  const [mini, setMini] = useState(initialMainTag !== undefined);
  const [mainTag, setMainTag] = useState(initialMainTag ?? "");
  const [message, setMessage] = useState("");
  const [trap, setTrap] = useState("");
  const [result, setResult] = useState<PlayerRequestResult | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="auth-form rp-add"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await sendPlayerRequest(tag, name, message, ranked, mini ? mainTag : null, trap);
          setResult(r);
          if (r.ok) {
            track("player_requested", { via, ranked: ranked || mini, mini, logged_in: viewer.status === "in" });
            setTag("");
            setName("");
            setRanked(false);
            setMini(false);
            setMainTag("");
            setMessage("");
          }
        });
      }}
    >
      <div className="rp-add-row">
        <label>
          Tag
          <TagInput value={tag} onChange={setTag} required />
        </label>
        <label>
          Navn
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Navnet som vises"
            maxLength={60}
            required
          />
        </label>
      </div>
      <div className="player-add-options">
        {/* A mini is always followed on Ranked Stats, under its main. */}
        {!mini && (
          <label>
            <input type="checkbox" checked={ranked} onChange={(e) => setRanked(e.target.checked)} />
            Følg på Ranked Stats også
          </label>
        )}
        <label>
          <input type="checkbox" checked={mini} onChange={(e) => setMini(e.target.checked)} />
          Dette er en mini-konto
        </label>
      </div>
      {mini && (
        <label>
          Taggen til hovedkontoen (må være med på Ranked Stats)
          <TagInput value={mainTag} onChange={setMainTag} required />
        </label>
      )}
      <label>
        Melding til admin (valgfritt)
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="F.eks. hvem det er, eller hvorfor de bør være med"
          maxLength={300}
          rows={2}
        />
      </label>
      {/* Hidden from people; see sendPlayerRequest. */}
      <input
        className="request-trap"
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={trap}
        onChange={(e) => setTrap(e.target.value)}
      />
      <div>
        <button type="submit" className="auth-button" disabled={pending}>
          {pending ? "Sender …" : "Send forespørsel"}
        </button>
      </div>
      {result && <p className={result.ok ? "auth-ok" : "auth-error"}>{result.message}</p>}
    </form>
  );
}
