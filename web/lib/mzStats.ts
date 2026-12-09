"use cache";

import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";
import YAML from "yaml";
import { nameKey, playerIdOf } from "./mzTournaments";
import { DOCS_DIR } from "./paths";

// Match stats from the MZ tournaments on Challonge (docs/_data/tournament_stats.yml, made by
// tournamentfetching/fetch_tournament_stats_once.py). 3v3 tournaments only: the 1v1 isn't in it.

export type MzPlayerStats = {
  player_id: string;
  display_name: string;
  tournaments_played: number;
  matches_played: number;
  match_wins: number;
  match_losses: number;
  match_winrate: number;
  rounds_played: number;
  round_wins: number;
  round_losses: number;
  clutch_factor: number;
  boss_slayer_wins: number;
  underdog_wins: number;
};

export type MzRivalry = {
  player1_name: string;
  player2_name: string;
  player1_wins: number;
  player2_wins: number;
  total_matches: number;
};

export type MzStats = {
  generatedAt: string;
  tournaments: number;
  matches: number;
  rounds: number;
  players: MzPlayerStats[];
  rivalries: MzRivalry[];
};

export async function getMzStats(): Promise<MzStats> {
  cacheLife("hours");
  const raw = YAML.parse(await readFile(path.join(DOCS_DIR, "_data", "tournament_stats.yml"), "utf8"));
  const rows = Object.entries(raw.individual_players as Record<string, Omit<MzPlayerStats, "player_id">>).map(
    ([player_id, p]) => ({ ...p, player_id }),
  );
  const players = mergePlayers(rows);
  const names = new Map(players.map((p) => [playerKey(p.display_name), p.display_name]));
  const shownName = (name: string) => names.get(playerKey(name)) ?? name;
  return {
    generatedAt: raw.generated_at,
    tournaments: raw.tournaments.total_tournaments,
    matches: raw.tournaments.total_matches,
    rounds: raw.tournaments.total_rounds,
    players,
    rivalries: mergeRivalries(raw.individual_leaderboards.rivalry_table, shownName),
  };
}

/** One key per player: the same player under two names on Challonge ("Mais", "Lybx", "Yaarrf") shares it. */
function playerKey(name: string): string {
  return playerIdOf(name) ?? nameKey(name);
}

const SUMMED = [
  "tournaments_played",
  "matches_played",
  "match_wins",
  "match_losses",
  "rounds_played",
  "round_wins",
  "round_losses",
  "boss_slayer_wins",
  "underdog_wins",
] as const;

/** Adds up a player's rows under different names; the name with the most matches is the one shown. */
function mergePlayers(rows: MzPlayerStats[]): MzPlayerStats[] {
  const groups = new Map<string, MzPlayerStats[]>();
  for (const r of rows) {
    const key = playerKey(r.display_name);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()].map((group) => {
    if (group.length === 1) return group[0];
    const main = [...group].sort((a, b) => b.matches_played - a.matches_played)[0];
    const sum = { ...main };
    for (const field of SUMMED) sum[field] = group.reduce((total, r) => total + r[field], 0);
    sum.match_winrate = sum.matches_played ? sum.match_wins / sum.matches_played : 0;
    sum.clutch_factor = sum.matches_played ? (sum.round_wins - sum.round_losses) / sum.matches_played : 0;
    return sum;
  });
}

/** Rivalries between the same two players under other names count as one. */
function mergeRivalries(rows: MzRivalry[], shownName: (name: string) => string): MzRivalry[] {
  const byPair = new Map<string, MzRivalry>();
  for (const raw of rows) {
    const r = { ...raw, player1_name: shownName(raw.player1_name), player2_name: shownName(raw.player2_name) };
    const k1 = playerKey(r.player1_name);
    const k2 = playerKey(r.player2_name);
    if (k1 === k2) continue;
    const flip = k1 > k2;
    const key = flip ? `${k2}|${k1}` : `${k1}|${k2}`;
    const row = flip
      ? { ...r, player1_name: r.player2_name, player2_name: r.player1_name, player1_wins: r.player2_wins, player2_wins: r.player1_wins }
      : r;
    const seen = byPair.get(key);
    byPair.set(
      key,
      seen
        ? {
            ...seen,
            player1_wins: seen.player1_wins + row.player1_wins,
            player2_wins: seen.player2_wins + row.player2_wins,
            total_matches: seen.total_matches + row.total_matches,
          }
        : row,
    );
  }
  return [...byPair.values()].sort((a, b) => b.total_matches - a.total_matches);
}
