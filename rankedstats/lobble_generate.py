"""Generate the daily Lobble puzzle (brawlstarsnorge.com/lobble) into `lobble_puzzles`.

Plan: notes/claude-specs/plans/lobble.md. Migration: supabase/migrations/026_lobble.sql.

    python3 rankedstats/lobble_generate.py              # tomorrow (Europe/Oslo), if missing
    python3 rankedstats/lobble_generate.py --today      # today, if missing (the 00:05 safety net)
    python3 rankedstats/lobble_generate.py --date 2026-12-01 --days 3 --dry-run
    python3 rankedstats/lobble_generate.py --today --replace --seed 2   # testing: a new puzzle

Idempotent: a day that already has a puzzle is left alone (--replace overwrites it, but only
while nobody has played it). The puzzle, answers included, is frozen when it's generated, so
the answers don't move during the day while ingest keeps running. Cron on the droplet's ingest
clone (see rankedstats/README.md "Lobble").

Each day has 5 rounds: 2x "best" (Hvem er best?), 2x "closest" (Nærmest), 1x "brawler" (Gjett
brawleren), shuffled. JSON shapes (rounds[i] is public, answers[i] is only returned by the
database once round i is over):

    best     round:  {type, metric: "winrate"|"sets", category: {kind: "brawler",
                      key, label, icon}, min_sets, options: [{tag, name}]}
             answer: {ranking: [{tag, name, sets, wins, winrate, href}], subject, category_id}
    closest  round:  {type, stat, label, target, options: [{tag, name}]}
             answer: {k, values: {tag: value}, hrefs: {tag: href}, closest: [{tag, name, value,
                      href}] (top 3), subject}
    brawler  round:  {type, players: [{tag, name, icon, sets, winrate}] x3, max_guesses,
                      options: [{id, name, class}]}
             answer: {brawler: {id, name, class}, clues: [{kind, label, value}] x4 (most played
                      mode, class, rarity, most played map: the order they open in), shown: [tag],
                      brawler_id}

Scoring lives in the database (lobble_guess); closest_score / rank_score below mirror it for the
generator's own choices and the tests.
"""

import argparse
import json
import math
import random
import re
import sys
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import requests  # noqa: E402

from rankedstats import supa  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parent.parent
CLASSES_JS = REPO_ROOT / "docs" / "rankedstats" / "brawler_classes.js"
BRAWLAPI_URL = "https://api.brawlapi.com/v1/brawlers"

# Ranked numbers used: None = all time; e.g. timedelta(days=90) for a rolling window. Only sets
# played at Legendary or higher count (filtered in lobble_ranked_rows, migration 033).
RANKED_WINDOW = None

ROUND_TYPES = ["best", "best", "closest", "closest", "brawler"]

BEST_MIN_SETS = 10          # sets in the category to be eligible for Hvem er best?
BEST_MIN_ELIGIBLE = 5       # categories with fewer eligible players aren't used
BRAWLER_MIN_SETS = 15       # sets on the brawler to be shown in Gjett brawleren
BRAWLER_PLAYERS = 3         # players shown in Gjett brawleren
BRAWLER_MAX_GUESSES = 5
CATEGORY_COOLDOWN_DAYS = 14  # two brawlers a day, out of about 40 with enough players
SUBJECT_COOLDOWN_DAYS = 7
BRAWLER_COOLDOWN_DAYS = 30
PLAYER_COOLDOWN_DAYS = 2    # players shown in Gjett brawleren
TARGET_COOLDOWN_DAYS = 21   # Nærmest: keep away from this stat's recent targets
TARGET_GAP = 1.3            # ... by at least this factor (soft: the farthest try wins otherwise)
# Nærmest targets are log-uniform between these percentiles. The bottom quarter scores worst in
# play data, so it's left out, except trophies, where people know both ends. Elo starts at the
# median: not everyone plays ranked, and guessing players who haven't is no fun.
TARGET_RANGE = (0.25, 1.0)
TARGET_RANGES = {"trophies": (0.10, 1.0), "ranked_elo": (0.50, 1.0)}
TARGET_NEAREST = 1.1        # the closest player must be within this factor of the target

HISTORY_DAYS = max(CATEGORY_COOLDOWN_DAYS, SUBJECT_COOLDOWN_DAYS, BRAWLER_COOLDOWN_DAYS, TARGET_COOLDOWN_DAYS)

TAG_RE = re.compile(r"^#[0289PYLQGRJCUV]{3,14}$")

# Nærmest: the stats, and how the prompt reads: "så nær {target} {label} som mulig".
CLOSEST_STATS = {
    "trophies": "trofeer",
    "ranked_elo": "ranked-elo",
    "wins_3v3": "3v3-seiere",
    "wins_solo": "solo-seiere",
    "wins_duo": "duo-seiere",
    "exp_level": "i XP-nivå",
}
# Highest ranked elo was taken out: Topplister adjusts it (old-system elo capped by rank), so the
# number to guess wasn't the one players know. Current elo (ranked_elo, migration 035) is the raw
# profile number, as fetched when the puzzle is made.

# A line under the number for stats whose scale isn't obvious, filled with the lowest and highest
# value among the Topplister accounts.
CLOSEST_HINTS = {
    "exp_level": "Laveste XP-nivå i Norge er {lo}, høyeste er {hi}.",
    "ranked_elo": "Elo i ranked nå, ikke høyeste. Laveste er {lo}, høyeste er {hi}.",
}

MODE_NAMES = {
    "gemGrab": "Gem Grab",
    "brawlBall": "Brawl Ball",
    "heist": "Heist",
    "bounty": "Bounty",
    "hotZone": "Hot Zone",
    "knockout": "Knockout",
}

MODE_ICONS = {
    "bounty": "bounty_icon.png",
    "brawlBall": "brawl_ball_icon.png",
    "gemGrab": "gem_grab_icon.png",
    "heist": "heist_icon.png",
    "hotZone": "hot_zone_icon.png",
    "knockout": "knock_out_icon.png",
}

# ---------------------------------------------------------------- small helpers (pure)

def oslo_now() -> datetime:
    """Now in Norway. Windows Pythons often lack the tz database (no `tzdata` package): then the
    EU summer-time rule (last Sunday of March to last Sunday of October, 01:00 UTC) is used."""
    try:
        return datetime.now(ZoneInfo("Europe/Oslo"))
    except ZoneInfoNotFoundError:
        utc = datetime.now(timezone.utc)

        def last_sunday(month):
            d = datetime(utc.year, month, 31 if month in (3, 10) else 30, 1, tzinfo=timezone.utc)
            return d - timedelta(days=(d.weekday() + 1) % 7)

        summer = last_sunday(3) <= utc < last_sunday(10)
        return utc.astimezone(timezone(timedelta(hours=2 if summer else 1)))


def normalize_tag(raw) -> str | None:
    if not raw:
        return None
    tag = "#" + str(raw).strip().lstrip("#").upper()
    return tag if TAG_RE.match(tag) else None


def pretty_brawler(name: str) -> str:
    """'EL PRIMO' -> 'El Primo', '8-BIT' -> '8-Bit', 'MR. P' -> 'Mr. P'."""
    return " ".join(part.capitalize() if "-" not in part else "-".join(p.capitalize() for p in part.split("-"))
                    for part in str(name).split())


def pretty_mode(mode: str) -> str:
    if mode in MODE_NAMES:
        return MODE_NAMES[mode]
    spaced = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", mode or "")
    return spaced[:1].upper() + spaced[1:]


def mode_icon(mode: str) -> str | None:
    f = MODE_ICONS.get(mode)
    return f"/rankedstats/images/gamemodes/{f}" if f else None


def brawler_icon(brawler_id) -> str:
    return f"https://cdn.brawlify.com/brawlers/borders/{brawler_id}.png"


def profile_icon(icon_id) -> str | None:
    return f"https://cdn.brawlify.com/profile-icons/regular/{icon_id}.png" if icon_id else None


def ranked_href(tag: str) -> str:
    return "/rankedstats/stats.html?player=" + tag.replace("#", "%23")


def percentile(values: list, p: float) -> float:
    """Linear-interpolated percentile, p in 0..1."""
    s = sorted(values)
    if not s:
        raise ValueError("empty")
    pos = (len(s) - 1) * p
    lo = math.floor(pos)
    hi = math.ceil(pos)
    return s[lo] + (s[hi] - s[lo]) * (pos - lo)


def tolerance_k(values: list) -> float:
    """Per-stat tolerance: a median player against a p10 target scores ~30. Clamped to 1.4..4."""
    p10 = percentile(values, 0.10)
    p50 = percentile(values, 0.50)
    if p10 <= 0:
        return 4.0
    k = math.exp(math.log(p50 / p10) / 0.7)
    return round(min(4.0, max(1.4, k)), 3)


def closest_score(value, target, k) -> int:
    """Mirror of lobble_closest_score in the migration."""
    if value is None or value < 0 or target is None or k is None or k <= 1:
        return 0
    err = abs(math.log((value + 1) / (target + 1)))
    return round(100 * max(0.0, 1 - err / math.log(k)))


def rank_score(rank, n) -> int:
    """Mirror of lobble_rank_score: 100 * (1 - (rank - 1) / n)."""
    if rank is None or not n or rank < 1 or rank > n:
        return 0
    return round(100 * (1 - (rank - 1) / n))


def fmt_int(n) -> str:
    """12345 -> "12 345", like the site's numbers."""
    return f"{int(round(n)):,}".replace(",", " ")


def nice_round(x: float) -> int:
    """Two significant digits: 4987 -> 5000, 113991 -> 110000, 257 -> 260, 57 -> 57."""
    if x < 100:
        return int(round(x))
    digits = int(math.floor(math.log10(x))) - 1
    return int(round(x / 10 ** digits) * 10 ** digits)


def parse_classes(js_text: str) -> dict:
    """{brawler_id: class} from docs/rankedstats/brawler_classes.js."""
    return {int(m.group(1)): m.group(2) for m in re.finditer(r"(\d{8}):\s*\"([^\"]+)\"", js_text)}


# ---------------------------------------------------------------- who's who (pure)

def wiki_pages(people: list) -> dict:
    """{tag: '/personer/<slug>/'} for wiki people with a valid tag."""
    out = {}
    for p in people:
        tag = normalize_tag(p.get("bsid"))
        if tag and tag not in out:
            out[tag] = f"/personer/{p['slug']}/"
    return out


def toplist_accounts(people: list, profiles: list, extras: list) -> dict:
    """The accounts on Topplister (minis left out), {tag: name}, first source wins: wiki name,
    then ranked-profile name, then the name an editor gave (same as web/lib/toplistsBuild.ts)."""
    out = {}
    for p in people:
        tag = normalize_tag(p.get("bsid"))
        if tag and tag not in out:
            out[tag] = p["name"]
    for r in profiles:
        tag = normalize_tag(r.get("tag"))
        if tag and r.get("active") and not r.get("main_tag") and tag not in out:
            out[tag] = r["name"]
    for r in extras:
        tag = normalize_tag(r.get("tag"))
        if tag and r.get("active") and tag not in out:
            out[tag] = r["name"]
    return out


def ranked_players(people: list, profiles: list) -> dict:
    """Active main ranked profiles, {tag: name} (wiki name when the tag has a wiki page)."""
    names = {normalize_tag(p.get("bsid")): p["name"] for p in people if normalize_tag(p.get("bsid"))}
    out = {}
    for r in profiles:
        tag = normalize_tag(r.get("tag"))
        if tag and r.get("active") and not r.get("main_tag"):
            out[tag] = names.get(tag) or r["name"]
    return out


def options_of(players: dict) -> list:
    return sorted(({"tag": t, "name": n} for t, n in players.items()), key=lambda o: (o["name"].lower(), o["tag"]))


# ---------------------------------------------------------------- history (pure)

def recent(history: list, day: date, days: int) -> list:
    """Puzzles in the `days` days before `day`."""
    return [h for h in history if day - timedelta(days=days) <= _as_date(h["puzzle_date"]) < day]


def _as_date(v) -> date:
    return v if isinstance(v, date) else date.fromisoformat(str(v)[:10])


def used_values(puzzles: list, key: str) -> set:
    out = set()
    for h in puzzles:
        for a in h.get("answers") or []:
            if a.get(key) is not None:
                out.add(json.dumps(a[key]) if isinstance(a[key], (dict, list)) else str(a[key]))
    return out


# ---------------------------------------------------------------- Hvem er best? (pure)

def best_categories(rows: list, players: dict, hrefs: dict, brawler_names: dict) -> list:
    """Every brawler with at least BEST_MIN_ELIGIBLE players on BEST_MIN_SETS sets.

    Returns [{kind, key, label, icon, eligible: [{tag, name, sets, wins, winrate, href}]}]. `kind`
    is always "brawler"; puzzles before 2026-12-08 also have "map" and "mode".
    """
    agg = defaultdict(lambda: [0, 0])
    for r in rows:
        if r["tag"] in players:
            a = agg[(r["brawler_id"], r["tag"])]
            a[0] += r["sets"]
            a[1] += r["wins"]

    by_brawler = defaultdict(list)
    for (bid, tag), (sets, wins) in agg.items():
        if sets >= BEST_MIN_SETS:
            by_brawler[bid].append({
                "tag": tag, "name": players[tag], "sets": sets, "wins": wins,
                "winrate": round(wins / sets, 4), "href": hrefs.get(tag) or ranked_href(tag),
            })

    out = [{"kind": "brawler", "key": str(bid), "label": pretty_brawler(brawler_names.get(bid, str(bid))),
            "icon": brawler_icon(bid), "eligible": eligible}
           for bid, eligible in by_brawler.items() if len(eligible) >= BEST_MIN_ELIGIBLE]
    out.sort(key=lambda c: c["key"])
    return out


def rank_eligible(eligible: list, metric: str) -> list:
    if metric == "winrate":  # ties: more sets ranks higher
        return sorted(eligible, key=lambda e: (-e["winrate"], -e["sets"], e["name"].lower()))
    return sorted(eligible, key=lambda e: (-e["sets"], -e["winrate"], e["name"].lower()))


def top_grinders(rows: list, players: dict, n: int = 3) -> set:
    totals = defaultdict(int)
    for r in rows:
        if r["tag"] in players:
            totals[r["tag"]] += r["sets"]
    return set(sorted(totals, key=lambda t: -totals[t])[:n])


def build_best_round(rng, categories, grinders, options, avoid_categories, avoid_subjects, taken_subjects,
                     taken_categories):
    """Pick a category + metric. Win rate most of the time; "most sets" only when its #1 isn't one
    of the overall top-3 grinders. Hard: no category or subject twice in one day. Soft: avoid
    categories from the last 14 days first, then subjects from the last 7."""
    candidates = []
    for c in categories:
        cid = f"{c['kind']}:{c['key']}"
        if cid in taken_categories:
            continue
        for metric in ("winrate", "sets"):
            ranking = rank_eligible(c["eligible"], metric)
            subject = ranking[0]["tag"]
            if subject in taken_subjects:
                continue
            if metric == "sets" and subject in grinders:
                continue
            weight = 3 if metric == "winrate" else 1
            staleness = 2 * (cid in avoid_categories) + (subject in avoid_subjects)
            candidates.append((staleness, weight, c, metric, ranking))
    if not candidates:
        return None
    least = min(x[0] for x in candidates)
    fresh = [x for x in candidates if x[0] == least]
    _, _, c, metric, ranking = rng.choices(fresh, weights=[x[1] for x in fresh], k=1)[0]
    rnd = {
        "type": "best",
        "metric": metric,
        "category": {"kind": c["kind"], "key": c["key"], "label": c["label"], "icon": c["icon"]},
        "min_sets": BEST_MIN_SETS,
        "options": options,
    }
    ans = {"ranking": ranking, "subject": ranking[0]["tag"], "category_id": f"{c['kind']}:{c['key']}"}
    return rnd, ans


# ---------------------------------------------------------------- Nærmest (pure)

def stat_values(stats: list, accounts: dict, stat: str) -> dict:
    """{tag: value} for the Topplister accounts with a usable (non-null, > 0) value of `stat`."""
    out = {}
    for s in stats:
        tag = s.get("tag")
        if tag not in accounts:
            continue
        v = s.get(stat)
        if v is not None and v > 0:
            out[tag] = v
    return out


def log_gap(a, b) -> float:
    return abs(math.log((a + 1) / (b + 1)))


def recent_targets(puzzles: list) -> dict:
    """{stat: [target, ...]} from the Nærmest rounds of `puzzles`."""
    out = defaultdict(list)
    for h in puzzles:
        for r in h.get("rounds") or []:
            if r.get("type") == "closest" and r.get("target") is not None:
                out[r["stat"]].append(r["target"])
    return out


def build_closest_round(rng, stat, values, accounts, hrefs, taken_subjects, avoid_subjects, avoid_targets=()):
    """A target picked evenly on a log scale within the stat's TARGET_RANGES, so low, middle and
    high numbers come up about as often (picking by percentile kept landing where most players
    are). Rounded to two significant digits. Tries a few targets for one with a player within
    TARGET_NEAREST of it (the thin top has gaps), whose best answer isn't already a subject today
    (or, softly, this week) and that is at least TARGET_GAP from this stat's recent targets;
    failing that, the best try in that order."""
    pool = list(values.values())
    if len(pool) < 10:
        return None
    k = tolerance_k(pool)
    p_lo, p_hi = TARGET_RANGES.get(stat, TARGET_RANGE)
    lo = math.log(max(0.0, percentile(pool, p_lo)) + 1)
    hi = math.log(max(0.0, percentile(pool, p_hi)) + 1)
    want_gap = math.log(TARGET_GAP)
    near = math.log(TARGET_NEAREST)
    best, best_key = None, None
    for attempt in range(60):
        target = nice_round(math.exp(rng.uniform(lo, hi)) - 1)
        ranked = sorted(values, key=lambda t: (log_gap(values[t], target), accounts[t].lower()))
        subject = ranked[0]
        if subject in taken_subjects:
            continue
        gap = min((log_gap(target, t) for t in avoid_targets), default=want_gap)
        key = (log_gap(values[subject], target) <= near, subject not in avoid_subjects, min(gap, want_gap))
        if best_key is None or key > best_key:
            best, best_key = (target, ranked), key
        if key == (True, True, want_gap):
            break
    if best is None:
        return None
    target, ranked = best
    rnd = {
        "type": "closest",
        "stat": stat,
        "label": CLOSEST_STATS[stat],
        "target": target,
        "options": options_of(accounts),
    }
    if stat in CLOSEST_HINTS:
        rnd["hint"] = CLOSEST_HINTS[stat].format(lo=fmt_int(min(pool)), hi=fmt_int(max(pool)))
    ans = {
        "k": k,
        "values": values,
        "hrefs": {t: hrefs[t] for t in values if t in hrefs},
        "closest": [
            {"tag": t, "name": accounts[t], "value": values[t], "href": hrefs.get(t) or "/topplister/",
             "score": closest_score(values[t], target, k)}
            for t in ranked[:3]
        ],
        "subject": ranked[0],
    }
    return rnd, ans


# ---------------------------------------------------------------- Gjett brawleren (pure)

def brawler_groups(rows: list, players: dict) -> dict:
    """{brawler_id: {tag: {sets, wins}}}: the players with at least BRAWLER_MIN_SETS sets on it, for
    brawlers with at least BRAWLER_PLAYERS of them."""
    per = defaultdict(lambda: defaultdict(lambda: {"sets": 0, "wins": 0}))
    for r in rows:
        if r["tag"] in players:
            p = per[r["brawler_id"]][r["tag"]]
            p["sets"] += r["sets"]
            p["wins"] += r["wins"]
    out = {}
    for bid, by_tag in per.items():
        keep = {t: v for t, v in by_tag.items() if v["sets"] >= BRAWLER_MIN_SETS}
        if len(keep) >= BRAWLER_PLAYERS:
            out[bid] = keep
    return out


def top_place(rows: list, bid, field: str) -> str:
    """The brawler's most played mode or map (`field`): most sets over everyone's sets; ties go
    to the higher win rate, then the name."""
    places = defaultdict(lambda: [0, 0])
    for r in rows:
        if r["brawler_id"] == bid:
            places[r[field]][0] += r["sets"]
            places[r[field]][1] += r["wins"]
    return min(places, key=lambda p: (-places[p][0], -places[p][1] / places[p][0], p))


def brawler_player_counts(rows: list, players: dict) -> dict:
    """{brawler_id: how many followed (main) players have played it in ranked}."""
    seen = defaultdict(set)
    for r in rows:
        if r["tag"] in players and r["sets"] > 0:
            seen[r["brawler_id"]].add(r["tag"])
    return {b: len(t) for b, t in seen.items()}


def rarity_clue(bid, rarities: dict, player_counts: dict) -> dict:
    """The 3rd clue: the brawler's rarity (BrawlAPI); if BrawlAPI was down when the puzzle was
    made, how many of the followed players have played it. Both say something about the brawler,
    unlike the player's own total (which the round already gives away)."""
    if rarities.get(bid):
        return {"kind": "rarity", "label": "Rarity", "value": rarities[bid]}
    n = player_counts.get(bid, 0)
    return {"kind": "players", "label": "Spilt i ranked av", "value": f"{n} {'spiller' if n == 1 else 'spillere'} her"}


def build_brawler_round(rng, groups, rows, players, icons, options, avoid_players, avoid_brawlers,
                        brawler_names, rarities=None, player_counts=None):
    """A brawler, and BRAWLER_PLAYERS of the players who have played it enough (those not shown in
    the last days first, so the few heavy players aren't in every round)."""
    ids = sorted(groups)
    if not ids:
        return None
    bid = rng.choice([b for b in ids if str(b) not in avoid_brawlers] or ids)
    group = groups[bid]
    tags = sorted(group)
    rng.shuffle(tags)
    tags.sort(key=lambda t: t in avoid_players)  # stable: keeps the shuffle
    shown = sorted(tags[:BRAWLER_PLAYERS], key=lambda t: (-group[t]["sets"], t))

    opt = next((o for o in options if o["id"] == bid), None)
    if opt is None:  # not in the catalogue (yet): add it so it can be guessed
        opt = {"id": bid, "name": pretty_brawler(brawler_names.get(bid, str(bid))), "class": "Unclassified"}
        options = sorted(options + [opt], key=lambda o: o["name"].lower())
    top_mode = top_place(rows, bid, "mode")
    rnd = {
        "type": "brawler",
        "players": [{"tag": t, "name": players[t], "icon": profile_icon(icons.get(t)), "sets": group[t]["sets"],
                     "winrate": round(group[t]["wins"] / group[t]["sets"], 4)} for t in shown],
        "max_guesses": BRAWLER_MAX_GUESSES,
        "options": options,
    }
    ans = {
        "brawler": {"id": bid, "name": opt["name"], "class": opt["class"], "icon": brawler_icon(bid)},
        "clues": [
            {"kind": "mode", "label": "Mest spilte mode", "value": pretty_mode(top_mode), "icon": mode_icon(top_mode)},
            {"kind": "class", "label": "Class", "value": opt["class"]},
            rarity_clue(bid, rarities or {}, player_counts or {}),
            {"kind": "map", "label": "Mest spilte map", "value": top_place(rows, bid, "map")},
        ],
        "shown": shown,
        "brawler_id": str(bid),
    }
    return rnd, ans


# ---------------------------------------------------------------- one puzzle (pure)

def build_puzzle(day: date, data: dict, history: list, seed: str | None = None) -> tuple:
    """(rounds, answers) for `day`. Deterministic for a given day, data and seed (no seed: the
    day alone, which is what cron uses; a seed gives a different puzzle for testing)."""
    rng = random.Random(f"lobble-{day.isoformat()}" + (f"-{seed}" if seed else ""))
    week = recent(history, day, SUBJECT_COOLDOWN_DAYS)
    month = recent(history, day, CATEGORY_COOLDOWN_DAYS)
    avoid_subjects = used_values(week, "subject")
    avoid_categories = used_values(month, "category_id")
    avoid_brawlers = used_values(recent(history, day, BRAWLER_COOLDOWN_DAYS), "brawler_id")
    avoid_stats = used_values(recent(history, day, 1), "stat")
    old_targets = recent_targets(recent(history, day, TARGET_COOLDOWN_DAYS))

    ranked = data["ranked_players"]
    hrefs = data["hrefs"]
    taken_subjects: set = set()
    taken_categories: set = set()
    made = {}

    # Most constrained first.
    shown_lately = {t for h in recent(history, day, PLAYER_COOLDOWN_DAYS) for a in h.get("answers") or []
                    for t in a.get("shown") or []}
    br = build_brawler_round(rng, brawler_groups(data["ranked_rows"], ranked), data["ranked_rows"], ranked,
                             data["icons"], data["brawler_options"], shown_lately, avoid_brawlers,
                             data["brawler_names"], data.get("rarities"),
                             brawler_player_counts(data["ranked_rows"], ranked))
    if br is None:
        raise RuntimeError("Fant ingen brawler for Gjett brawleren")
    made["brawler"] = [br]
    # Hvem er best? about the same brawler would show its players and numbers: the answer.
    taken_categories.add(f"brawler:{br[1]['brawler_id']}")

    categories = best_categories(data["ranked_rows"], ranked, hrefs, data["brawler_names"])
    grinders = top_grinders(data["ranked_rows"], ranked)
    ranked_options = options_of(ranked)
    made["best"] = []
    for _ in range(ROUND_TYPES.count("best")):
        b = build_best_round(rng, categories, grinders, ranked_options, avoid_categories, avoid_subjects,
                             taken_subjects, taken_categories)
        if b is None:
            raise RuntimeError("Fant ikke nok kategorier til Hvem er best?")
        made["best"].append(b)
        taken_subjects.add(b[1]["subject"])
        taken_categories.add(b[1]["category_id"])

    accounts = data["toplist_accounts"]
    stats = [s for s in CLOSEST_STATS if len(stat_values(data["toplist_stats"], accounts, s)) >= 10]
    rng.shuffle(stats)
    stats.sort(key=lambda s: s in avoid_stats)  # yesterday's stats last (stable sort keeps the shuffle)
    made["closest"] = []
    for stat in stats:
        if len(made["closest"]) == ROUND_TYPES.count("closest"):
            break
        values = stat_values(data["toplist_stats"], accounts, stat)
        c = build_closest_round(rng, stat, values, accounts, hrefs, taken_subjects, avoid_subjects,
                                old_targets[stat])
        if c is None:
            continue
        c[1]["stat"] = stat
        made["closest"].append(c)
        taken_subjects.add(c[1]["subject"])
    if len(made["closest"]) < ROUND_TYPES.count("closest"):
        raise RuntimeError("Fant ikke nok tall til Nærmest")

    order = ROUND_TYPES[:]
    rng.shuffle(order)
    rounds, answers = [], []
    for t in order:
        rnd, ans = made[t].pop(0)
        rounds.append(rnd)
        answers.append(ans)
    return rounds, answers


def puzzle_number(day: date, first_day: date | None) -> int:
    """Lobble #N: days since the first puzzle + 1."""
    if first_day is None or day < first_day:
        return 1
    return (day - first_day).days + 1


def describe(rounds: list, answers: list) -> str:
    lines = []
    for i, (r, a) in enumerate(zip(rounds, answers), 1):
        if r["type"] == "best":
            c = r["category"]
            top = ", ".join(f"{e['name']} ({e['winrate']:.0%}, {e['sets']})" for e in a["ranking"][:3])
            lines.append(f"  {i}. Hvem er best? {r['metric']} {c['kind']} {c['label']} "
                         f"[{len(a['ranking'])} med]: {top}")
        elif r["type"] == "closest":
            top = ", ".join(f"{e['name']} {e['value']}" for e in a["closest"])
            lines.append(f"  {i}. Nærmest {r['target']} {r['label']} (k={a['k']}): {top}")
        else:
            who = ", ".join(f"{p['name']} {p['sets']} sett {p['winrate']:.0%}" for p in r["players"])
            hints = ", ".join(c["value"] for c in a["clues"])
            lines.append(f"  {i}. Gjett brawleren: {who} -> {a['brawler']['name']} ({hints})")
    return "\n".join(lines)


# ---------------------------------------------------------------- database

def fetch_brawlapi() -> tuple:
    """({brawler_id: rarity name}, {brawler_id: class}) from BrawlAPI (keyless). Classes it
    doesn't know yet ("Unknown") are left out, so brawler_classes.js fills them in. Both empty
    when it can't be reached: the brawler round then uses the fallback rarity clue."""
    try:
        resp = requests.get(BRAWLAPI_URL, timeout=15)
        resp.raise_for_status()
        brawlers = [b for b in resp.json().get("list", []) if b.get("id")]
    except Exception as e:  # noqa: BLE001 - any failure just means no rarity clue
        print(f"BrawlAPI utilgjengelig ({e}); bruker reserve-hint i stedet for rarity")
        return {}, {}
    rarities = {b["id"]: b["rarity"]["name"] for b in brawlers if (b.get("rarity") or {}).get("name")}
    classes = {b["id"]: b["class"]["name"] for b in brawlers
               if (b.get("class") or {}).get("name") not in (None, "", "Unknown")}
    return rarities, classes


def brawler_options(catalogue: list, classes: dict, rarities: dict) -> list:
    """The Gjett brawleren picker: every released brawler with its class, and its rarity when
    BrawlAPI knew it (the picker can sort by both). Sorted by name."""
    out = []
    for b in catalogue:
        if b.get("released") is False:
            continue
        o = {"id": b["brawler_id"], "name": pretty_brawler(b["name"]),
             "class": classes.get(b["brawler_id"], "Unclassified")}
        if rarities.get(b["brawler_id"]):
            o["rarity"] = rarities[b["brawler_id"]]
        out.append(o)
    return sorted(out, key=lambda o: o["name"].lower())


def load_data() -> dict:
    people = supa.select("people", {"select": "slug,name,bsid", "bsid": "not.is.null"})
    profiles = supa.select("ranked_profiles", {"select": "tag,name,active,main_tag"})
    extras = supa.select("toplist_players", {"select": "tag,name,active"})
    stats = supa.select("toplist_stats", {"select": "tag,icon_id,trophies,wins_3v3,wins_solo,wins_duo,"
                                                     "exp_level,ranked_elo"})
    catalogue = supa.select("brawler_catalogue", {"select": "brawler_id,name,released"})
    since = (oslo_now() - RANKED_WINDOW).isoformat() if RANKED_WINDOW else None
    rows = supa.rpc("lobble_ranked_rows", {"p_since": since})
    icons_ranked = supa.select("players", {"select": "tag,icon_id", "is_tracked": "eq.true"})

    classes = parse_classes(CLASSES_JS.read_text(encoding="utf-8")) if CLASSES_JS.exists() else {}
    brawler_names = {b["brawler_id"]: b["name"] for b in catalogue}
    for r in rows:
        brawler_names.setdefault(r["brawler_id"], r.get("brawler_name") or str(r["brawler_id"]))
    rarities, live_classes = fetch_brawlapi()
    classes.update(live_classes)
    options = brawler_options(catalogue, classes, rarities)
    icons = {r["tag"]: r["icon_id"] for r in icons_ranked if r.get("icon_id")}
    icons.update({s["tag"]: s["icon_id"] for s in stats if s.get("icon_id")})
    return {
        "hrefs": wiki_pages(people),
        "ranked_players": ranked_players(people, profiles),
        "toplist_accounts": toplist_accounts(people, profiles, extras),
        "toplist_stats": stats,
        "ranked_rows": rows,
        "brawler_names": brawler_names,
        "brawler_options": options,
        "icons": icons,
        "rarities": rarities,
    }


def load_history(before: date) -> tuple:
    """(puzzles in the HISTORY_DAYS days before `before`, the first puzzle's date or None)."""
    since = before - timedelta(days=HISTORY_DAYS)
    history = supa.select("lobble_puzzles", {
        "select": "puzzle_date,rounds,answers",
        "puzzle_date": f"gte.{since.isoformat()}",
        "order": "puzzle_date",
    })
    first = supa.select("lobble_puzzles", {"select": "puzzle_date", "order": "puzzle_date", "limit": "1"})
    return history, (_as_date(first[0]["puzzle_date"]) if first else None)


def exists(day: date) -> bool:
    return bool(supa.select("lobble_puzzles", {"select": "puzzle_date", "puzzle_date": f"eq.{day.isoformat()}"}))


def main(argv: list) -> int:
    ap = argparse.ArgumentParser(description="Generate the daily Lobble puzzle.")
    when = ap.add_mutually_exclusive_group()
    when.add_argument("--date", help="YYYY-MM-DD (default: tomorrow in Norway)")
    when.add_argument("--today", action="store_true", help="today in Norway (safety net run)")
    ap.add_argument("--days", type=int, default=1, help="generate this many days from the date")
    ap.add_argument("--dry-run", action="store_true", help="print, don't write")
    ap.add_argument("--json", action="store_true", help="with --dry-run: print the full JSON")
    ap.add_argument("--replace", action="store_true", help="overwrite an existing day nobody has played")
    ap.add_argument("--seed", help="testing: a different puzzle for the same day (e.g. --replace --seed 2)")
    args = ap.parse_args(argv)

    today = oslo_now().date()
    start = date.fromisoformat(args.date) if args.date else today if args.today else today + timedelta(days=1)

    data = None
    history, first_day = load_history(start)
    for offset in range(args.days):
        day = start + timedelta(days=offset)
        if exists(day):
            if not args.replace:
                print(f"{day}: finnes allerede, hopper over")
                continue
            if supa.select("lobble_plays", {"select": "id", "puzzle_date": f"eq.{day.isoformat()}", "is_test": "eq.false", "limit": "1"}):
                print(f"{day}: noen har allerede spilt den, lar den være")
                continue
        if data is None:
            data = load_data()
        rounds, answers = build_puzzle(day, data, history, args.seed)
        if first_day is None or day < first_day:
            first_day = day
        number = puzzle_number(day, first_day)
        print(f"{day}: Lobble #{number}")
        print(describe(rounds, answers))
        if args.dry_run:
            if args.json:
                print(json.dumps({"rounds": rounds, "answers": answers}, ensure_ascii=False, indent=1))
        else:
            if args.replace:
                supa.delete("lobble_puzzles", {"puzzle_date": f"eq.{day.isoformat()}"})
            supa.upsert("lobble_puzzles", [{
                "puzzle_date": day.isoformat(),
                "number": number,
                "rounds": rounds,
                "answers": answers,
            }], on_conflict="puzzle_date", ignore_duplicates=True)
        history.append({"puzzle_date": day.isoformat(), "rounds": rounds, "answers": answers})
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
