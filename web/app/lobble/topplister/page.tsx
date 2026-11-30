import type { Metadata } from "next";
import Leaderboard from "./Leaderboard";

export const metadata: Metadata = { title: "Topplista" };

// /lobble/topplister/: logged-in players' scores today, this week and this month
// (lobble_leaderboard in migration 026). Loaded in the browser so "deg" can be marked.

export default function LobbleLeaderboardPage() {
  return <Leaderboard />;
}
