"""Dependency-free assert script for rankedstats/lobble_generate.py, run with plain ``python3``:

    python3 rankedstats/test_lobble_generate.py

Only the pure functions (no network, no database), on made-up data.
"""

import random
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from rankedstats.lobble_generate import (  # noqa: E402
    BEST_MIN_SETS,
    ROUND_TYPES,
    best_categories,
    top_place,
    brawler_groups,
    rarity_clue,
    build_puzzle,
    closest_score,
    nice_round,
    parse_classes,
    pretty_brawler,
    pretty_mode,
    puzzle_number,
    rank_eligible,
    rank_score,
    tolerance_k,
    toplist_accounts,
)

TAGS = [f"#{'PYLQGRJCUV'[i // 10]}{'PYLQGRJCUV'[i % 10]}0289" for i in range(30)]


def test_scores_match_plan():
    assert rank_score(1, 5) == 100 and rank_score(2, 5) == 80 and rank_score(5, 5) == 20
    assert rank_score(5, 15) == 73
    assert rank_score(None, 5) == 0 and rank_score(6, 5) == 0
    # ln(3) table from the plan: exact 100, 10 % 91, 25 % 80, 50 % 63, 2x 37, 3x 0
    assert closest_score(5000, 5000, 3) == 100
    assert closest_score(5500, 5000, 3) == 91
    assert closest_score(6250, 5000, 3) == 80
    assert closest_score(7500, 5000, 3) == 63
    assert closest_score(10000, 5000, 3) == 37
    assert closest_score(15000, 5000, 3) == 0
    assert closest_score(None, 5000, 3) == 0


def test_tolerance_k():
    # trophies-like: tightly bunched -> small k; solo wins: spread -> clamped at 4
    assert 1.4 <= tolerance_k([75669] * 11 + [113991] * 40 + [147361] * 49) < 2
    assert tolerance_k([571] * 11 + [1737] * 40 + [4158] * 49) == 4.0
    assert tolerance_k([100] * 20) == 1.4


def test_helpers():
    assert nice_round(4987) == 5000
    assert nice_round(113991) == 110000
    assert nice_round(257) == 260
    assert nice_round(57) == 57
    assert pretty_brawler("EL PRIMO") == "El Primo"
    assert pretty_brawler("8-BIT") == "8-Bit"
    assert pretty_brawler("MR. P") == "Mr. P"
    assert pretty_brawler("LARRY & LAWRIE") == "Larry & Lawrie"
    assert pretty_mode("gemGrab") == "Gem Grab"
    assert pretty_mode("newModeX") == "New Mode X"
    assert parse_classes('const X = {\n  16000000: "Damage Dealer",\n  16000002: "Tank",\n};') == {
        16000000: "Damage Dealer", 16000002: "Tank"}
    assert puzzle_number(date(2026, 12, 5), date(2026, 12, 1)) == 5
    assert puzzle_number(date(2026, 12, 1), None) == 1


def test_toplist_accounts_rules():
    people = [{"slug": "kari", "name": "Kari", "bsid": "PYL0289"}]
    profiles = [
        {"tag": "#PYL0289", "name": "Kari ranked", "active": True, "main_tag": None},
        {"tag": "#QGR0289", "name": "Ola", "active": True, "main_tag": None},
        {"tag": "#JCU0289", "name": "Mini", "active": True, "main_tag": "#QGR0289"},
        {"tag": "#VVV0289", "name": "Borte", "active": False, "main_tag": None},
    ]
    extras = [{"tag": "#LLL0289", "name": "Ekstra", "active": True}, {"tag": "#GGG0289", "name": "X", "active": False}]
    acc = toplist_accounts(people, profiles, extras)
    assert acc == {"#PYL0289": "Kari", "#QGR0289": "Ola", "#LLL0289": "Ekstra"}


def fake_data(seed=1):
    rng = random.Random(seed)
    players = {t: f"Spiller {i}" for i, t in enumerate(TAGS)}
    rows = []
    modes = ["gemGrab", "brawlBall", "heist", "bounty", "hotZone", "knockout"]
    for i, t in enumerate(TAGS):
        for b in range(12):
            for m in range(6):
                sets = rng.randint(0, 6 + (30 - i))
                if sets:
                    rows.append({"tag": t, "brawler_id": 16000000 + b, "brawler_name": f"BRAWLER {b}",
                                 "mode": modes[m], "map": f"Kart {m}-{b % 3}", "sets": sets,
                                 "wins": rng.randint(0, sets)})
    stats = [{"tag": t, "trophies": rng.randint(50000, 150000), "wins_3v3": rng.randint(3000, 40000),
              "wins_solo": rng.randint(300, 6000), "wins_duo": rng.randint(300, 7000),
              "exp_level": rng.randint(150, 400), "ranked_elo": rng.randint(1500, 9000)} for t in TAGS]
    stats[0]["wins_duo"] = 0  # skipped as a subject
    options = [{"id": 16000000 + b, "name": f"Brawler {b}", "class": "Tank" if b % 2 else "Support"} for b in range(14)]
    return {
        "hrefs": {TAGS[0]: "/personer/spiller-0/"},
        "ranked_players": players,
        "toplist_accounts": players,
        "toplist_stats": stats,
        "ranked_rows": rows,
        "brawler_names": {16000000 + b: f"BRAWLER {b}" for b in range(12)},
        "brawler_options": options,
        "icons": {},
    }


def test_best_categories_and_ranking():
    data = fake_data()
    cats = best_categories(data["ranked_rows"], data["ranked_players"], data["hrefs"], data["brawler_names"])
    assert cats, "no categories"
    for c in cats:
        assert len(c["eligible"]) >= 5
        assert all(e["sets"] >= BEST_MIN_SETS for e in c["eligible"])
    ranked = rank_eligible([
        {"tag": "a", "name": "a", "sets": 10, "wins": 5, "winrate": 0.5},
        {"tag": "b", "name": "b", "sets": 20, "wins": 10, "winrate": 0.5},
        {"tag": "c", "name": "c", "sets": 10, "wins": 9, "winrate": 0.9},
    ], "winrate")
    assert [e["tag"] for e in ranked] == ["c", "b", "a"]  # tie on win rate: more sets first


def test_build_puzzle():
    data = fake_data()
    day = date(2026, 12, 1)
    rounds, answers = build_puzzle(day, data, [])
    assert sorted(r["type"] for r in rounds) == sorted(ROUND_TYPES)
    assert len(answers) == len(rounds)
    # Deterministic per day.
    assert build_puzzle(day, data, [])[0] == rounds
    # A seed gives another puzzle for the same day (for testing), deterministically.
    seeded = build_puzzle(day, data, [], "2")[0]
    assert seeded != rounds and seeded == build_puzzle(day, data, [], "2")[0]
    # No subject twice in a day; the two Nærmest rounds use different stats.
    subjects = [a["subject"] for a in answers if "subject" in a]
    assert len(set(subjects)) == len(subjects), subjects
    stats = [r["stat"] for r in rounds if r["type"] == "closest"]
    assert len(set(stats)) == 2
    for r, a in zip(rounds, answers):
        if r["type"] == "closest":
            assert a["closest"][0]["score"] >= a["closest"][-1]["score"]
            assert all(v > 0 for v in a["values"].values())
            assert {o["tag"] for o in r["options"]} >= set(a["values"])
            assert r["stat"] != "highest_ranked_elo"
            if r["stat"] == "exp_level":
                vals = a["values"].values()
                assert r["hint"] == f"Laveste XP-nivå i Norge er {min(vals)}, høyeste er {max(vals)}."
            elif r["stat"] == "ranked_elo":
                assert r["hint"].startswith("Elo i ranked nå, ikke høyeste.")
            else:
                assert "hint" not in r
        if r["type"] == "best":
            assert {o["tag"] for o in r["options"]} >= {e["tag"] for e in a["ranking"]}
            assert r["category"]["kind"] == "brawler"
            # Never the brawler to guess in the same puzzle.
            assert r["category"]["key"] not in {x.get("brawler_id") for x in answers}
        if r["type"] == "brawler":
            assert any(o["id"] == a["brawler"]["id"] for o in r["options"])
            assert len(a["clues"]) == 4
            assert len({p["tag"] for p in r["players"]}) == 3 and all(p["sets"] >= 15 for p in r["players"])
            kinds = [c["kind"] for c in a["clues"]]
            assert kinds[:2] == ["mode", "class"] and kinds[3] == "map"
            assert kinds[2] in ("rarity", "players")
        # Answers never leak into the public round.
        assert "ranking" not in r and "values" not in r and "brawler" not in r

    # The next day avoids yesterday's subjects and categories where it can.
    history = [{"puzzle_date": day.isoformat(), "answers": answers}]
    rounds2, answers2 = build_puzzle(date(2026, 12, 2), data, history)
    cats1 = {a.get("category_id") for a in answers} - {None}
    cats2 = {a.get("category_id") for a in answers2} - {None}
    assert not (cats1 & cats2)


def test_rarity_clue_is_about_the_brawler():
    assert rarity_clue(1, {1: "Mythic"}, {1: 4}) == {"kind": "rarity", "label": "Rarity", "value": "Mythic"}
    # BrawlAPI down: how many followed players have played it.
    assert rarity_clue(1, {}, {1: 4})["value"] == "4 spillere her"
    assert rarity_clue(1, {}, {1: 1})["value"] == "1 spiller her"


def test_brawler_groups_min_sets_and_players():
    def row(tag, bid, sets):
        return {"tag": tag, "brawler_id": bid, "mode": "heist", "map": "N", "sets": sets, "wins": 5}
    players = {"#A": "A", "#B": "B", "#C": "C"}
    groups = brawler_groups([
        row("#A", 1, 10), row("#A", 1, 6), row("#B", 1, 15), row("#C", 1, 20),
        row("#A", 2, 30), row("#B", 2, 30), row("#C", 2, 14),  # only two with enough sets
        row("#X", 2, 99),  # not a followed player
    ], players)
    assert list(groups) == [1]
    assert groups[1]["#A"] == {"sets": 16, "wins": 10}


def test_top_place_is_the_most_played():
    rows = [
        {"tag": "#A", "brawler_id": 1, "mode": "heist", "map": "N", "sets": 60, "wins": 20},
        {"tag": "#B", "brawler_id": 1, "mode": "bounty", "map": "O", "sets": 40, "wins": 35},  # better win rate
        {"tag": "#B", "brawler_id": 1, "mode": "bounty", "map": "Q", "sets": 30, "wins": 10},
        {"tag": "#C", "brawler_id": 2, "mode": "gemGrab", "map": "P", "sets": 900, "wins": 9},  # another brawler
    ]
    assert top_place(rows, 1, "mode") == "bounty"  # 70 sets over two maps
    assert top_place(rows, 1, "map") == "N"
    tie = [
        {"tag": "#A", "brawler_id": 1, "mode": "heist", "map": "N", "sets": 10, "wins": 4},
        {"tag": "#B", "brawler_id": 1, "mode": "bounty", "map": "O", "sets": 10, "wins": 6},
    ]
    assert top_place(tie, 1, "mode") == "bounty"  # same sets: higher win rate


def test_xp_hint():
    from lobble_generate import build_closest_round
    import random
    accounts = {f"#T{i}": f"P{i}" for i in range(20)}
    values = {t: 135 + i * 18 for i, t in enumerate(accounts)}
    rnd, _ = build_closest_round(random.Random(1), "exp_level", values, accounts, {}, set(), set())
    assert rnd["hint"] == "Laveste XP-nivå i Norge er 135, høyeste er 477."
    assert "highest_ranked_elo" not in __import__("lobble_generate").CLOSEST_STATS


def test_ranked_elo_closest():
    from lobble_generate import CLOSEST_STATS, build_closest_round
    import random
    assert CLOSEST_STATS["ranked_elo"] == "ranked-elo"
    assert CLOSEST_STATS["trophies"] == "trofeer"
    accounts = {f"#T{i}": f"P{i}" for i in range(20)}
    values = {t: 2000 + i * 400 for i, t in enumerate(accounts)}
    rnd, ans = build_closest_round(random.Random(1), "ranked_elo", values, accounts, {}, set(), set())
    assert rnd["label"] == "ranked-elo"
    assert rnd["hint"] == "Elo i ranked nå, ikke høyeste. Laveste er 2 000, høyeste er 9 600."
    import math
    nearest = min(values.values(), key=lambda v: abs(math.log((v + 1) / (rnd["target"] + 1))))
    assert ans["closest"][0]["value"] == nearest


def test_brawler_options_rarity():
    from lobble_generate import brawler_options
    catalogue = [{"brawler_id": 2, "name": "COLT", "released": True},
                 {"brawler_id": 1, "name": "SHELLY"},
                 {"brawler_id": 3, "name": "NEW ONE", "released": False}]
    opts = brawler_options(catalogue, {1: "Damage Dealer"}, {1: "Common"})
    assert [o["name"] for o in opts] == ["Colt", "Shelly"]
    assert opts[1] == {"id": 1, "name": "Shelly", "class": "Damage Dealer", "rarity": "Common"}
    assert "rarity" not in opts[0] and opts[0]["class"] == "Unclassified"


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok", name)
    print("all ok")


def test_closest_target_spread_and_gap():
    from lobble_generate import build_closest_round, log_gap, recent_targets
    import random
    accounts = {f"#T{i}": f"P{i}" for i in range(100)}
    # Bunched like duo wins: most players low, a long tail.
    values = {t: int(100 * 1.05 ** i) for i, t in enumerate(accounts)}
    targets = [build_closest_round(random.Random(s), "wins_duo", values, accounts, {}, set(), set())[0]["target"]
               for s in range(300)]
    low = sum(t < 600 for t in targets)
    high = sum(t > 3000 for t in targets)
    assert low > 30 and high > 40  # both ends come up, not just the middle
    assert min(targets) >= 330  # nothing from the bottom quarter (p25 is about 338)
    # Recent targets for the stat are kept at a distance.
    for s in range(50):
        rnd, _ = build_closest_round(random.Random(s), "wins_duo", values, accounts, {}, set(), set(), [1000])
        assert log_gap(rnd["target"], 1000) >= __import__("math").log(1.3) - 0.05
    hist = [{"rounds": [{"type": "closest", "stat": "wins_duo", "target": 1800}, {"type": "best"}]}]
    assert recent_targets(hist) == {"wins_duo": [1800]}


def test_closest_target_ranges_and_nearest_guard():
    from lobble_generate import build_closest_round, log_gap
    import math
    import random
    accounts = {f"#T{i}": f"P{i}" for i in range(60)}
    # A dense bunch and a thin top with a big gap: 1000..1590, then 5000 and 20000.
    values = {t: 1000 + 10 * i for i, t in enumerate(accounts)}
    values["#T58"], values["#T59"] = 5000, 20000
    for s in range(100):
        rnd, ans = build_closest_round(random.Random(s), "wins_duo", values, accounts, {}, set(), set())
        assert log_gap(ans["closest"][0]["value"], rnd["target"]) <= math.log(1.1) + 1e-9
    # Elo starts at the median.
    elo = {t: 100 * (i + 1) for i, t in enumerate(accounts)}
    targets = [build_closest_round(random.Random(s), "ranked_elo", elo, accounts, {}, set(), set())[0]["target"]
               for s in range(100)]
    assert min(targets) >= 3000 and max(targets) > 5000
