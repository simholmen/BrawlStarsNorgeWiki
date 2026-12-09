"""Build the data files the Ranked Stats page (docs/rankedstats/stats.html) reads.

    python3 rankedstats/page_data.py

Writes to docs/rankedstats/ (both gitignored):

    data.json    players, elo history and this season's sets
    older.json   every earlier set; the page only loads it when the chosen period needs it

Run by deploy/auto_pull.sh in the droplet's site clone, every 30 minutes. Only reads public data,
so it uses the publishable key and needs no .env. Standard library only.

Everything fetched is kept in a local SQLite file (rankedstats/cache/page_data.sqlite, also
gitignored), so a normal run only asks for what is new: the first run downloads about 30 MB, later
ones well under 1 MB. Deleting the cache is always safe; the next run rebuilds it.
"""

from __future__ import annotations

import json
import os
import re
import sqlite3
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = REPO_ROOT / "docs" / "rankedstats"
CACHE_PATH = REPO_ROOT / "rankedstats" / "cache" / "page_data.sqlite"
CLASSES_CACHE = REPO_ROOT / "rankedstats" / "cache" / "brawler_classes.json"
BRAWLAPI_URL = "https://api.brawlapi.com/v1/brawlers"
CLASSES_MAX_AGE = 6 * 3600

# Publishable key: public by design, row-level security only lets it read.
SUPABASE_URL = "https://pojzifcfobmsnsvrnvob.supabase.co"
SUPABASE_PUBLISHABLE_KEY = "sb_publishable_3WuJOVb5GuP4h6fCBGBV-Q_HjOjfH54"

PAGE_SIZE = 1000
DETAIL_BATCH = 50
EPOCH = "1970-01-01T00:00:00+00:00"
ZERO_ID = "00000000-0000-0000-0000-000000000000"
# Re-read a little before the last seen change, in case ingest was writing during the last run.
OVERLAP = timedelta(minutes=15)
# Sets newer than this are fetched again while some game still lacks stats.
STATS_RETRY_SECONDS = 2 * 86400
ELO_BUCKET_SECONDS = 6 * 3600
SEASON_CLUSTER_SECONDS = 6 * 3600

SET_DETAIL = (
    "id,mode,map,started_at,ended_at,games_played,winning_team_index,team0_wins,team1_wins,ranked_season_id,"
    "set_participants(player_tag,team_index,brawler_id,brawler_name,rank_value,players(name)),"
    "battles(battle_time,duration,winning_team_index,star_player_tag,"
    "battle_player_stats(player_tag,kills,deaths,damage_dealt,healing,damage_taken,mode_stat_value))"
)
STAT_FIELDS = ("kills", "deaths", "damage_dealt", "healing", "damage_taken", "mode_stat_value")


def get(table: str, **params) -> list:
    """One PostgREST GET, retried on network trouble and server errors."""
    url = f"{SUPABASE_URL}/rest/v1/{table}?{urllib.parse.urlencode(params)}"
    request = urllib.request.Request(url, headers={"apikey": SUPABASE_PUBLISHABLE_KEY})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.load(response)
        except urllib.error.HTTPError as exc:
            if exc.code < 500 or attempt == 3:
                raise RuntimeError(f"{table}: HTTP {exc.code}: {exc.read().decode(errors='replace')[:300]}") from exc
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if attempt == 3:
                raise
        time.sleep(2**attempt)
    return []


def unix(value: str) -> int:
    """Postgres timestamp to Unix seconds. Drops fractions, which Python < 3.11 can't always parse."""
    return int(datetime.fromisoformat(re.sub(r"\.\d+", "", value).replace("Z", "+00:00")).timestamp())


def signature(row: dict) -> str:
    """Changes whenever a set's stored result does."""
    keys = ("games_played", "winning_team_index", "team0_wins", "team1_wins", "ranked_season_id", "ended_at")
    return "|".join(str(row[key]) for key in keys)


def or_none_to(value, default):
    return default if value is None else value


def compact_set(row: dict) -> dict | None:
    """One set as stored in the cache, or None if ingest hasn't stored all six players yet."""
    parts = sorted(row["set_participants"], key=lambda p: (p["team_index"], p["player_tag"]))
    if len(parts) != 6 or not row["battles"]:
        return None
    tags = [p["player_tag"] for p in parts]
    games = []
    for battle in sorted(row["battles"], key=lambda b: b["battle_time"]):
        stats = {s["player_tag"]: s for s in battle["battle_player_stats"]}
        lines = [[stats[t][f] for f in STAT_FIELDS] for t in tags] if all(t in stats for t in tags) else 0
        # A line without the basic numbers can't be added up.
        if lines and any(v is None for line in lines for v in line[:5]):
            lines = 0
        star = tags.index(battle["star_player_tag"]) if battle["star_player_tag"] in tags else -1
        games.append([battle["duration"] or 0, or_none_to(battle["winning_team_index"], -1), star, lines])
    return {
        "mode": row["mode"],
        "map": row["map"],
        "score": [or_none_to(row["winning_team_index"], -1), row["team0_wins"], row["team1_wins"]],
        "parts": [
            [p["player_tag"], (p["players"] or {}).get("name") or p["player_tag"], p["team_index"], p["brawler_id"], p["rank_value"] or 0]
            for p in parts
        ],
        "brawlers": {str(p["brawler_id"]): p["brawler_name"] for p in parts},
        "games": games,
    }


def season_starts(rows: list) -> list:
    """[(season id, start)] from (season id, started_at) rows, oldest first.

    ranked_season_id is the player's season when the set was fetched, so sets from just before a
    reset can carry the new id. A season therefore starts at its first 3 sets within 6 hours,
    counting only sets after the last one of the season before.
    """
    by_season: dict = {}
    for season, started in rows:
        if season:
            by_season.setdefault(season, []).append(started)
    result, floor = [], 0
    for season in sorted(by_season):
        times = sorted(t for t in by_season[season] if t > floor)
        if times:
            cluster = (a for a, c in zip(times, times[2:]) if c - a <= SEASON_CLUSTER_SECONDS)
            result.append((season, next(cluster, times[0])))
        floor = max(floor, max(by_season[season]))
    return result


def elo_summary(rows: list) -> dict:
    """A player's snapshots [(time, season, rank, elo)], oldest first, as the page wants them.

    elo:  [time, elo, season], the last value per 6 hours and only when it changed, plus the first
          of every season. After a reset the API reports 0 until the player opens ranked; skipped.
    full: seasons whose first elo is the real starting elo, i.e. we already followed the player
          right before it (they were not added mid-season).
    """
    points, starts, full, rank, previous = {}, {}, [], None, None
    for at, season, ranked_rank, elo in rows:
        rank = ranked_rank or rank
        if elo and season:
            if season not in starts:
                starts[season] = (at, elo, season)
                if previous is not None and at - previous < 86400:
                    full.append(season)
            points[season, at // ELO_BUCKET_SECONDS] = (at, elo, season)
        previous = at
    series = sorted(set(points.values()) | set(starts.values()))
    last = len(series) - 1
    kept = [list(p) for i, p in enumerate(series) if i in (0, last) or p[1:] != series[i - 1][1:]]
    return {"rank": rank, "elo": kept, "full": full}


def open_cache() -> sqlite3.Connection:
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(CACHE_PATH)
    db.executescript(
        """
        create table if not exists sets (
          id text primary key, signature text, season int, started int, ended int, has_stats int, data text
        );
        create index if not exists sets_ended on sets (ended);
        create table if not exists snapshots (
          tag text, fetched_at text, at int, season int, rank int, elo int, primary key (tag, fetched_at)
        );
        create table if not exists state (key text primary key, value text);
        """
    )
    return db


def sync_sets(db: sqlite3.Connection) -> int:
    """Fetch every set that changed since the last run. Returns how many were stored."""
    saved = db.execute("select value from state where key = 'sets_cursor'").fetchone()
    cursor_at, cursor_id = EPOCH, ZERO_ID
    if saved:
        base = datetime.fromtimestamp(unix(saved[0]), timezone.utc)
        cursor_at = (base - OVERLAP).isoformat()

    stored = 0
    while True:
        # Pages continue from the last row seen, so rows ingest touches meanwhile are never skipped.
        rows = get(
            "ranked_sets",
            select="id,updated_at,games_played,winning_team_index,team0_wins,team1_wins,ranked_season_id,ended_at",
            **{"or": f'(updated_at.gt."{cursor_at}",and(updated_at.eq."{cursor_at}",id.gt.{cursor_id}))'},
            order="updated_at,id",
            limit=PAGE_SIZE,
        )
        wanted = []
        for row in rows:
            known = db.execute("select signature, has_stats, ended from sets where id = ?", (row["id"],)).fetchone()
            retry = known and not known[1] and known[2] > time.time() - STATS_RETRY_SECONDS
            if not known or known[0] != signature(row) or retry:
                wanted.append(row["id"])
        for i in range(0, len(wanted), DETAIL_BATCH):
            batch = get("ranked_sets", select=SET_DETAIL, id=f"in.({','.join(wanted[i:i + DETAIL_BATCH])})")
            for row in batch:
                data = compact_set(row)
                if data is None:
                    continue
                db.execute(
                    "insert or replace into sets values (?, ?, ?, ?, ?, ?, ?)",
                    (
                        row["id"], signature(row), row["ranked_season_id"], unix(row["started_at"]), unix(row["ended_at"]),
                        int(all(game[3] for game in data["games"])),
                        json.dumps(data, ensure_ascii=False, separators=(",", ":")),
                    ),
                )
                stored += 1
        if rows:
            cursor_at, cursor_id = rows[-1]["updated_at"], rows[-1]["id"]
            db.execute("insert or replace into state values ('sets_cursor', ?)", (cursor_at,))
        db.commit()
        if len(rows) < PAGE_SIZE:
            return stored


def sync_snapshots(db: sqlite3.Connection, tag: str) -> None:
    """Fetch this player's elo snapshots newer than the ones in the cache."""
    while True:
        last = db.execute("select max(fetched_at) from snapshots where tag = ?", (tag,)).fetchone()[0] or EPOCH
        rows = get(
            "player_rank_snapshots",
            select="fetched_at,ranked_season_id,ranked_rank,ranked_elo",
            player_tag=f"eq.{tag}",
            fetched_at=f"gt.{last}",
            order="fetched_at",
            limit=PAGE_SIZE,
        )
        db.executemany(
            "insert or ignore into snapshots values (?, ?, ?, ?, ?, ?)",
            [(tag, r["fetched_at"], unix(r["fetched_at"]), r["ranked_season_id"], r["ranked_rank"], r["ranked_elo"]) for r in rows],
        )
        db.commit()
        if len(rows) < PAGE_SIZE:
            return


def add_to_baseline(sums: dict, data: dict) -> None:
    for game in data["games"]:
        if game[3]:
            acc = sums.setdefault(data["mode"], [0] * 7)
            for line in game[3]:
                acc[6] += 1
                for i, value in enumerate(line):
                    acc[i] += value or 0


def build_sets(db: sqlite3.Connection, where: str, args: tuple, tracked: set, baseline: dict) -> dict:
    """Sets matching `where`, newest first, with the lookup lists their numbers point into.

    A player number below len(tracked) points into `tracked` (tags), the rest into `others` (names).
    """
    tags = sorted(tracked)
    index = {tag: i for i, tag in enumerate(tags)}
    others, maps, brawlers, sets = [], {}, {}, []
    for ended, raw in db.execute(f"select ended, data from sets where {where} order by ended desc, id", args):
        data = json.loads(raw)
        add_to_baseline(baseline, data)
        brawlers.update(data["brawlers"])
        parts = []
        for tag, name, team, brawler, rank in data["parts"]:
            if tag not in index:
                index[tag] = len(index)
                others.append(name)
            parts.append([index[tag], team, brawler, rank])
        row = [ended, maps.setdefault((data["mode"], data["map"]), len(maps)), *data["score"], parts, data["games"]]
        # Kept as text: far less memory than nested lists on the droplet (458 MB RAM).
        sets.append(json.dumps(row, separators=(",", ":")))
    return {"tracked": tags, "others": others, "brawlers": brawlers, "maps": list(maps), "sets": sets}


def class_map(brawlers: list) -> dict:
    """{brawler_id (str): class} from BrawlAPI's list, leaving out the classes it doesn't know yet."""
    return {str(b["id"]): b["class"]["name"] for b in brawlers
            if b.get("id") and (b.get("class") or {}).get("name") not in (None, "", "Unknown")}


def brawler_classes() -> dict:
    """Brawler classes from BrawlAPI, so new brawlers get theirs without a code change. Fetched at
    most every CLASSES_MAX_AGE; when BrawlAPI is down, the last copy is used, and with none at all
    the page falls back to brawler_classes.js."""
    cached = {}
    if CLASSES_CACHE.exists():
        cached = json.loads(CLASSES_CACHE.read_text(encoding="utf-8"))
        if time.time() - CLASSES_CACHE.stat().st_mtime < CLASSES_MAX_AGE:
            return cached
    try:
        request = urllib.request.Request(BRAWLAPI_URL, headers={"User-Agent": "bsnorge-rankedstats"})
        with urllib.request.urlopen(request, timeout=30) as response:
            classes = class_map(json.load(response).get("list", []))
    except (urllib.error.URLError, OSError, ValueError, AttributeError) as e:
        print(f"WARNING: BrawlAPI unavailable ({e}); using the last brawler classes")
        return cached
    if classes:
        CLASSES_CACHE.parent.mkdir(parents=True, exist_ok=True)
        CLASSES_CACHE.write_text(json.dumps(classes, sort_keys=True), encoding="utf-8")
    return classes or cached


def write_json(path: Path, payload: dict, chunk: dict) -> None:
    """Write payload + chunk as one JSON object. Atomic, and leaves an unchanged file alone so
    browsers can keep their copy."""
    head = {**payload, **{k: v for k, v in chunk.items() if k != "sets"}}
    text = json.dumps(head, ensure_ascii=False, separators=(",", ":"))[:-1] + ',"sets":[' + ",".join(chunk["sets"]) + "]}"
    data = text.encode()
    if path.exists() and path.stat().st_size == len(data) and path.read_bytes() == data:
        return
    temporary = path.with_suffix(".tmp")
    temporary.write_bytes(data)
    os.chmod(temporary, 0o644)
    os.replace(temporary, path)


def main() -> int:
    started = time.time()
    tracked = get("players", select="tag,name,icon_id", is_tracked="eq.true", order="tag", limit=PAGE_SIZE)
    if not tracked:
        print("ERROR: no tracked players returned; keeping the old files")
        return 1
    profiles = {p["tag"]: p for p in get("ranked_profiles", select="tag,name,main_tag", active="eq.true", limit=PAGE_SIZE)}
    tiers = get("rank_tiers", select="value,tier_name,label", order="value")

    db = open_cache()
    changed = sync_sets(db)
    players = []
    for player in tracked:
        tag = player["tag"]
        sync_snapshots(db, tag)
        profile = profiles.get(tag, {})
        snapshots = db.execute("select at, season, rank, elo from snapshots where tag = ? order by at", (tag,)).fetchall()
        players.append({
            "tag": tag, "name": player["name"] or tag, "alias": profile.get("name"), "icon": player["icon_id"],
            "main": profile.get("main_tag"), **elo_summary(snapshots),
        })

    seasons = season_starts(db.execute("select season, started from sets").fetchall())
    if not seasons:
        print("ERROR: no seasons found; keeping the old files")
        return 1
    current = seasons[-1][1]
    tags, sums = {p["tag"] for p in players}, {}
    older = build_sets(db, "ended < ?", (current,), tags, sums)
    write_json(OUT_DIR / "older.json", {}, older)
    older_count = len(older["sets"])
    del older
    newest = build_sets(db, "ended >= ?", (current,), tags, sums)
    write_json(
        OUT_DIR / "data.json",
        {
            "generated": int(time.time()),
            "tiers": tiers,
            "classes": brawler_classes(),
            "seasons": [{"id": season, "start": start} for season, start in seasons],
            "players": players,
            "baseline": {mode: [round(v / acc[6], 4) for v in acc[:6]] for mode, acc in sums.items()},
        },
        newest,
    )
    print(f"OK: {changed} sets fetched, {len(newest['sets'])} this season, {older_count} older, {time.time() - started:.0f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
