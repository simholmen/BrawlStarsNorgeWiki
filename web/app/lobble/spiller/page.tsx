import type { Metadata } from "next";
import { Suspense } from "react";
import PlayerProfile from "./PlayerProfile";

export const metadata: Metadata = { title: "Spiller" };

// /lobble/spiller/: your own Lobble profile; /lobble/spiller/?id=<discord id>: someone else's
// (lobble_profile in migration 031). Loaded in the browser, like the leaderboard.

export default function LobblePlayerPage() {
  return (
    <Suspense
      fallback={
        <div className="lb-stage">
          <div className="lb-card">
            <p className="lb-center lb-dim">Laster …</p>
          </div>
        </div>
      }
    >
      <PlayerProfile />
    </Suspense>
  );
}
