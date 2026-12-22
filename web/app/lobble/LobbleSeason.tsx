"use client";

import { useEffect, useRef } from "react";
import { useSeason } from "./useSeason";

/** Puts data-season on .lobble-root (lobble.css styles the holiday looks from it), and the falling
 *  snow at Christmas or the fireworks and confetti at New Year. */
export default function LobbleSeason() {
  const season = useSeason();
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = marker.current?.closest<HTMLElement>(".lobble-root");
    if (!root) return;
    if (season) root.dataset.season = season;
    else delete root.dataset.season;
  }, [season]);
  return (
    <>
      <span ref={marker} hidden />
      {season === "jul" && <div className="lb-snow" aria-hidden />}
      {season === "nyttar" && (
        <div className="lb-fireworks" aria-hidden>
          <span />
          <span />
          <span />
          <span />
        </div>
      )}
    </>
  );
}
