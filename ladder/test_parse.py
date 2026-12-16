"""Tests for ladder/parse.py, run with plain python3 (no network, no database):

    python3 ladder/test_parse.py

The games are shortened copies of real battlelog entries, with made-up tags.
"""

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from ladder.parse import battle_time, game_row, is_ladder_type, possible_gap  # noqa: E402

ME, MATE, RIVAL = "#2GY", "#8PL", "#9QR"


def player(tag, trophies=1136, stats=None):
    p = {"tag": tag, "name": "X", "brawler": {"id": 16000000, "name": "SHELLY", "power": 11, "trophies": trophies}}
    return p | ({"stats": stats} if stats else {})


def game(battle, mode="brawlBall", event_id=15001378, map_name="Human Nature", at="20261215T185213.000Z"):
    return {
        "battleTime": at,
        "event": {"id": event_id, "mode": mode, "modeId": 5, "map": map_name},
        "battle": {"type": "ranked", **battle},
    }


STATS = {
    "kills": 7, "deaths": 0, "damageDealt": 40509, "healing": 9189, "damageTaken": 15507,
    "modeStat": {"type": "goals", "value": 2},
}


def test_3v3_win():
    teams = [[player(RIVAL)], [player(ME, stats=STATS), player(MATE), player("#8PP")]]
    row = game_row(game({"mode": "brawlBall", "result": "victory", "duration": 71, "trophyChange": 15,
                         "starPlayer": {"tag": ME}, "teams": teams}), ME)
    assert (row["kind"], row["trophy_change"], row["result"]) == ("trophy", 15, "win")
    assert row["is_star_player"] is True and row["duration"] == 71
    assert (row["kills"], row["damage_dealt"], row["mode_stat_type"], row["mode_stat_value"]) == (7, 40509, "goals", 2)
    assert row["teammates"] == [MATE, "#8PP"]
    assert row["place"] is None and row["team_count"] is None
    assert row["battle_time"] == "2026-12-15T18:52:13+00:00"


def test_other_team_sizes():
    for size in (2, 5):
        teams = [[player(f"#{side}{i}") for i in range(size)] for side in (8, 9)]
        teams[0][0] = player(ME)
        row = game_row(game({"mode": "knockout", "result": "defeat", "trophyChange": -8, "teams": teams}), ME)
        assert row["result"] == "loss" and len(row["teammates"]) == size - 1


def test_no_trophy_change_is_not_zero():
    for result in ("victory", "defeat", "draw"):
        row = game_row(game({"mode": "knockout", "result": result, "teams": [[player(ME, 1000)], [player(RIVAL)]]}), ME)
        assert (row["kind"], row["trophy_change"]) == ("none", None), result


def test_solo_showdown():
    players = [player(ME)] + [player(f"#8{i}") for i in range(9)]
    row = game_row(game({"mode": "soloShowdown", "rank": 1, "trophyChange": 15, "players": players}, mode="soloShowdown"), ME)
    assert (row["place"], row["team_count"], row["result"], row["teammates"]) == (1, 10, None, [])
    assert row["duration"] is None and row["is_star_player"] is None and row["kills"] is None


def test_trio_showdown_uses_the_event_mode():
    teams = [[player(f"#{t}{i}") for i in range(3)] for t in (8, 9, 2)] + [[player(ME), player(MATE), player("#8PP")]]
    row = game_row(game({"mode": "duoShowdown", "rank": 2, "trophyChange": 6, "teams": teams}, mode="trioShowdown"), ME)
    assert (row["mode"], row["place"], row["team_count"], len(row["teammates"])) == ("trioShowdown", 2, 4, 2)


def duel(*changes):
    brawlers = [{"id": 16000000 + i, "name": "B", "power": 11, "trophies": 900} | ({} if c is None else {"trophyChange": c})
                for i, c in enumerate(changes)]
    players = [{"tag": RIVAL, "name": "X", "brawlers": []}, {"tag": ME, "name": "X", "brawlers": brawlers}]
    return game_row(game({"mode": "duels", "result": "defeat", "duration": 52, "players": players}, mode="tagTeam"), ME)


def test_duels_adds_up_the_brawlers():
    row = duel(-4, -4, None)
    assert (row["kind"], row["trophy_change"], row["result"]) == ("trophy", -8, "loss")
    assert row["brawler_id"] is None and len(row["duel_brawlers"]) == 3
    assert (duel(None, None)["kind"], duel(None, None)["trophy_change"]) == ("none", None)


def test_player_made_map():
    row = game_row(game({"mode": "brawlBall", "result": "victory", "teams": [[player(ME)], [player(RIVAL)]]}, event_id=0, map_name=None), ME)
    assert row["event_id"] is None and row["map"] is None


def test_player_not_in_the_game():
    try:
        game_row(game({"mode": "brawlBall", "result": "victory", "teams": [[player(RIVAL)]]}), ME)
    except ValueError:
        return
    raise AssertionError("expected ValueError")


def test_only_the_ladder_type():
    assert is_ladder_type(game({}))
    for other in ("soloRanked", "friendly", "challenge", "tournament", None):
        assert not is_ladder_type({"battle": {"type": other}}), other
    assert not is_ladder_type({"battle": {}})


def test_possible_gap():
    start = datetime(2026, 12, 15, 12, tzinfo=timezone.utc)
    items = [game({}, at=(start + timedelta(minutes=2 * i)).strftime("%Y%m%dT%H%M%S.000Z")) for i in range(25)]
    assert battle_time(items[0]) == start
    assert possible_gap(items, start - timedelta(minutes=1))
    assert not possible_gap(items, start)  # the oldest one is the newest from last time
    assert not possible_gap(items, None)  # first check
    assert not possible_gap(items[:24], start - timedelta(days=1))  # not full: nothing fell out


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print(f"PASS: {name}")
    print("\nALL PASSED")
