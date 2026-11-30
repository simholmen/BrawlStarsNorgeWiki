import LobbleGame from "./LobbleGame";

// /lobble/: today's puzzle. A static shell; the game runs in the browser against the database
// functions of migration 026 (see LobbleGame).

export default function LobblePage() {
  return <LobbleGame />;
}
