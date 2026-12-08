"""Dependency-free tests for the pure parts of page_data.py. No network, no files.

    python3 rankedstats/test_page_data.py
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from rankedstats.page_data import compact_set, elo_summary, season_starts, unix  # noqa: E402

failures = 0
HOUR = 3600


def check(description: str, actual, expected) -> None:
    global failures
    if actual == expected:
        print(f"PASS: {description}")
    else:
        failures += 1
        print(f"FAIL: {description}\n  expected={expected!r}\n  actual={actual!r}")


def detail(stats_for: int = 6, players: int = 6) -> dict:
    tags = [f"#P{i}" for i in range(players)]
    stat = {"kills": 1, "deaths": 2, "damage_dealt": 3, "healing": 4, "damage_taken": 5, "mode_stat_value": None}
    return {
        "mode": "knockout", "map": "M", "winning_team_index": None, "team0_wins": 1, "team1_wins": 1,
        "set_participants": [
            {"player_tag": t, "team_index": i % 2, "brawler_id": 1, "brawler_name": "B", "rank_value": 16, "players": {"name": t}}
            for i, t in enumerate(tags)
        ],
        "battles": [{
            "battle_time": "2026-12-01T10:00:00+00:00", "duration": 60, "winning_team_index": 1, "star_player_tag": "#P0",
            "battle_player_stats": [{"player_tag": t, **stat} for t in tags[:stats_for]],
        }],
    }


def main() -> None:
    check("odd fraction lengths parse", unix("2026-12-08T12:13:03.83325+00:00") - unix("2026-12-08T12:13:00+00:00"), 3)

    # Season 2's id on a set from before season 1's last set (fetched late) must not move the start.
    day = 24 * HOUR
    rows = [(1, day), (1, day + 1), (1, day + 2), (1, 10 * day), (2, 5 * day), (2, 11 * day), (2, 12 * day), (2, 12 * day + 1), (2, 12 * day + 2), (None, 3)]
    check("season starts at its first cluster", season_starts(rows), [(1, day), (2, 12 * day)])
    check("a brand new season with one set", season_starts([(1, 10), (2, 20)]), [(1, 10), (2, 20)])

    # Followed through a reset: the 0 rows are skipped and the new season's start is the real one.
    followed = [(0, 1, 18, 7625), (HOUR, 0, 0, 0), (2 * HOUR, 2, 16, 6000), (3 * HOUR, 2, 16, 6100)]
    result = elo_summary(followed)
    check("reset: zeros skipped, first value kept", result["elo"], [[0, 7625, 1], [2 * HOUR, 6000, 2], [3 * HOUR, 6100, 2]])
    check("reset: season 2 is complete, season 1 (added mid-season) is not", result["full"], [2])
    check("rank survives a reset row", elo_summary(followed[:2])["rank"], 18)
    check("not followed for days before: not complete", elo_summary([(0, 1, 1, 750), (9 * day, 2, 1, 900)])["full"], [])
    check("no snapshots", elo_summary([]), {"rank": None, "elo": [], "full": []})

    full = compact_set(detail())
    check("teams in order", [p[2] for p in full["parts"]], [0, 0, 0, 1, 1, 1])
    check("draw is -1", full["score"], [-1, 1, 1])
    check("stats in page order", full["games"][0][3][0], [1, 2, 3, 4, 5, None])
    check("star player points at #P0", full["parts"][full["games"][0][2]][0], "#P0")
    check("stats for only some players count as none", compact_set(detail(stats_for=5))["games"][0][3], 0)
    check("half-stored set is left for the next run", compact_set(detail(players=5)), None)

    print(f"\n{'ALL PASSED' if failures == 0 else f'{failures} FAILED'}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
