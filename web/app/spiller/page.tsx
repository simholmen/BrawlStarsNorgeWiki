import { permanentRedirect } from "next/navigation";

// The player list is part of the Sideoversikt.
export default function PlayerList() {
  permanentRedirect("/diverse/oversikt/#spillere");
}
