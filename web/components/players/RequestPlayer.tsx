"use client";

import { useState, useTransition } from "react";
import TagInput from "@/components/TagInput";
import { sendPlayerRequest, type PlayerRequestResult } from "@/app/spiller/actions";
import { track } from "@/lib/analytics";
import { useViewer } from "@/lib/useViewer";

/**
 * "Mangler du?" on the Sideoversikt: anyone can ask for a player to be added, no login needed; an admin
 * approves it on /admin/tilgang/. Logged in, the admin also sees who asked.
 */
export default function RequestPlayer() {
  const viewer = useViewer();
  const [tag, setTag] = useState("");
  const [name, setName] = useState("");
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
          const r = await sendPlayerRequest(tag, name, message, trap);
          setResult(r);
          if (r.ok) {
            track("player_requested", { via: "sideoversikt", logged_in: viewer.status === "in" });
            setTag("");
            setName("");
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
