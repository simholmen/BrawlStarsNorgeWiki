"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addPlayer } from "@/app/topplister/actions";
import { track } from "@/lib/analytics";
import { isEditor, useViewer } from "@/lib/useViewer";

/**
 * On a player page, for editors: turns it into a wiki page (/personer/<slug>/) with the player's
 * tag and name, then opens it in the editor. Asks once first, as it makes a page for everyone.
 */
export default function MakeWikiPage({ tag, name }: { tag: string; name: string }) {
  const viewer = useViewer();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!isEditor(viewer)) return null;

  function create() {
    setError(null);
    start(async () => {
      const r = await addPlayer(tag, name, { wiki: true, ranked: false });
      if (!r.url) {
        setError(r.message);
        return;
      }
      track("page_created", { kind: "person", url: r.url, via: "spillerside" });
      router.push(`${r.url}?rediger=1`);
    });
  }

  return (
    <div className="make-wiki">
      {asking ? (
        <>
          <span>
            Lage en wiki-side for {name}? Badges og tall blir med, og denne siden sender videre dit.
          </span>
          <button type="button" className="auth-button" onClick={create} disabled={pending}>
            {pending ? "Lager siden …" : "Ja, lag wiki-side"}
          </button>
          <button type="button" className="auth-button secondary" onClick={() => setAsking(false)} disabled={pending}>
            Avbryt
          </button>
        </>
      ) : (
        <button type="button" className="auth-button" onClick={() => setAsking(true)}>
          Gjør om til wiki-side
        </button>
      )}
      {error && <p className="auth-error">{error}</p>}
    </div>
  );
}
