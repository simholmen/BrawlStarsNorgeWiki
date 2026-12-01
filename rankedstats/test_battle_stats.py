"""Dependency-free assert script for per-player battle stats, run with plain ``python3``.

    python3 rankedstats/test_battle_stats.py

Builds its own battlelog items (no fixture files, no network, no database) and checks
``sets.player_stats`` / ``group_into_sets`` and ``ingest.battle_player_stats_rows``.
"""

from __future__ import annotations

import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT))

from rankedstats.ingest import battle_player_stats_rows  # noqa: E402
from rankedstats.sets import canonical_teams, dedupe_key, group_into_sets, player_stats  # noqa: E402

failures = 0


def check(description: str, actual, expected) -> None:
    global failures
    if actual == expected:
        print(f"PASS: {description}")
    else:
        failures += 1
        print(f"FAIL: {description}\n  expected={expected!r}\n  actual={actual!r}")


TEAM_A = ["#AAA", "#BBB", "#CCC"]  # sorts first -> canonical team 0
TEAM_B = ["#XXX", "#YYY", "#ZZZ"]


def player(tag: str, n: int, mode_stat=None, with_stats=True) -> dict:
    p = {"tag": tag, "name": tag.lstrip("#"), "brawler": {"id": 16000000 + n, "name": f"B{n}", "power": 11, "trophies": 18}}
    if with_stats:
        stats = {"kills": n, "deaths": 10 - n, "damageDealt": 1000 * n, "healing": 0, "damageTaken": 500 * n}
        if mode_stat is not None:
            stats["modeStat"] = mode_stat
        p["stats"] = stats
    return p


def item(battle_time: str, owner_first: bool, mode: str, mode_stat=None, with_stats=True, result="victory") -> dict:
    team_a = [player(t, i + 1, mode_stat, with_stats) for i, t in enumerate(TEAM_A)]
    team_b = [player(t, i + 4, mode_stat, with_stats) for i, t in enumerate(TEAM_B)]
    # The API lists the log owner's team first, so a game from team B's log has teams swapped.
    teams = [team_a, team_b] if owner_first else [team_b, team_a]
    return {
        "battleTime": battle_time,
        "event": {"id": 15000001, "mode": mode, "map": "Test Map"},
        "battle": {"mode": mode, "type": "soloRanked", "result": result, "duration": 100, "teams": teams},
    }


def main() -> None:
    goals = {"type": "goals", "value": 2}

    # Same game seen from both sides: stats (incl. canonical team_index) must be identical.
    from_a = item("20261201T100000.000Z", owner_first=True, mode="brawlBall", mode_stat=goals)
    from_b = item("20261201T100000.000Z", owner_first=False, mode="brawlBall", mode_stat=goals, result="defeat")
    stats_a = player_stats(from_a["battle"]["teams"], canonical_teams(from_a["battle"]["teams"]))
    stats_b = player_stats(from_b["battle"]["teams"], canonical_teams(from_b["battle"]["teams"]))
    check("same stats from either player's log", stats_a, stats_b)
    check("six players", len(stats_a), 6)
    check("team A is canonical team 0", {stats_a[t]["team_index"] for t in TEAM_A}, {0})
    check("team B is canonical team 1", {stats_b[t]["team_index"] for t in TEAM_B}, {1})
    check(
        "row fields for #AAA",
        stats_a["#AAA"],
        {
            "team_index": 0, "brawler_id": 16000001, "brawler_name": "B1", "kills": 1, "deaths": 9,
            "damage_dealt": 1000, "healing": 0, "damage_taken": 500,
            "mode_stat_type": "goals", "mode_stat_value": 2,
        },
    )

    # Knockout has no modeStat.
    ko = item("20261201T100000.000Z", True, "knockout")
    ko_stats = player_stats(ko["battle"]["teams"], canonical_teams(ko["battle"]["teams"]))
    check("knockout: mode stat is null", (ko_stats["#ZZZ"]["mode_stat_type"], ko_stats["#ZZZ"]["mode_stat_value"]), (None, None))
    check("knockout: kills still stored", ko_stats["#ZZZ"]["kills"], 6)

    # Old game without stats -> nothing.
    old = item("20261001T100000.000Z", True, "gemGrab", with_stats=False)
    check("game without stats gives {}", player_stats(old["battle"]["teams"], canonical_teams(old["battle"]["teams"])), {})

    # Through group_into_sets + row building: a 2-game set, game 1 stored, game 2 not yet.
    items = [
        item("20261201T100000.000Z", True, "brawlBall", goals),
        item("20261201T100300.000Z", True, "brawlBall", goals),
    ]
    groups = group_into_sets(items, owner_tag="#AAA")
    check("one set", len(groups), 1)
    games = groups[0]["games"]
    check("both games carry stats", [len(g.player_stats) for g in games], [6, 6])

    all_tags = TEAM_A + TEAM_B
    keys = [dedupe_key(g.battle_time_raw, all_tags) for g in games]
    rows = battle_player_stats_rows({"games": games}, keys, {keys[0]: "battle-1"})
    check("rows only for the stored battle", {r["battle_id"] for r in rows}, {"battle-1"})
    check("six rows", len(rows), 6)
    check("every row has the same keys", len({tuple(sorted(r)) for r in rows}), 1)

    # Old set without stats -> no rows.
    old_groups = group_into_sets([old], owner_tag="#AAA")
    old_key = dedupe_key(old_groups[0]["games"][0].battle_time_raw, all_tags)
    check("no rows for an old set", battle_player_stats_rows({"games": old_groups[0]["games"]}, [old_key], {old_key: "b"}), [])

    print(f"\n{'ALL PASSED' if failures == 0 else f'{failures} FAILED'}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
