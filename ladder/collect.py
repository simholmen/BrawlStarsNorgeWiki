"""Save new ladder games for everyone on Topplister. Run every 15 minutes by cron on the droplet.

    python3 ladder/collect.py

One run:
  1. Once an hour: copy the player list and today's trophies from Supabase. If Supabase is down, the
     run goes on with the players it already has.
  2. Save the current event rotation.
  3. Fetch every battlelog, a few at a time.
  4. Save all new games in one transaction, add them to the raw files, and sort out which of the
     games without a trophyChange were trophy games (classify_ladder_games in 001_init.sql).

Saving a game twice does nothing, so a run can always be repeated.
"""

from __future__ import annotations

import gzip
import json
import os
import re
import sys
import threading
import time
import urllib.parse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import requests
from psycopg.types.json import Jsonb

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from ladder.db import connect  # noqa: E402
from ladder.parse import battle_time, game_row, is_ladder_type, possible_gap  # noqa: E402
from rankedstats import supa  # noqa: E402
from rankedstats.bs_api import load_api_key  # noqa: E402
from rankedstats.toplists import collect_tags, normalize_tag  # noqa: E402

API = "https://api.brawlstars.com/v1"
RAW_DIR = Path(os.environ.get("LADDER_RAW_DIR", "/var/lib/ladder/raw"))
WORKERS = 4
ATTEMPTS = 3
RETRY_STATUS = {429, 500, 502, 503, 504, 520}
SYNC_EVERY = timedelta(minutes=55)
# The API is down or in maintenance: stop instead of retrying hundreds of players.
GIVE_UP_AFTER, GIVE_UP_SHARE = 20, 0.8
LOCK_ID = 7214001
OSLO = ZoneInfo("Europe/Oslo")


class ApiDown(Exception):
    pass


class Api:
    """Brawl Stars API calls from several threads, with a shared count of how it's going."""

    def __init__(self):
        key = load_api_key()
        if not key:
            raise RuntimeError("Missing BRAWLSTARS_API_KEY")
        self.headers = {"Authorization": f"Bearer {key}", "Accept": "application/json"}
        self.local = threading.local()
        self.lock = threading.Lock()
        self.down = threading.Event()
        self.ok = self.failed = self.rate_limited = 0

    def get(self, path: str) -> dict | None:
        """The answer as JSON, None for a 404. Raises requests.RequestException or ApiDown."""
        if not hasattr(self.local, "session"):
            self.local.session = requests.Session()
            self.local.session.headers.update(self.headers)
        for attempt in range(1, ATTEMPTS + 1):
            if self.down.is_set():
                raise ApiDown()
            try:
                response = self.local.session.get(API + path, timeout=20)
            except requests.RequestException:
                if attempt == ATTEMPTS:
                    raise
            else:
                if response.status_code == 404:
                    return None
                if response.status_code == 429:
                    with self.lock:
                        self.rate_limited += 1
                if response.status_code == 403:
                    self.down.set()
                if response.status_code not in RETRY_STATUS or attempt == ATTEMPTS:
                    response.raise_for_status()
                    return response.json()
            time.sleep(2 ** attempt)
        raise AssertionError("unreachable")

    def battlelog(self, tag: str) -> list | None | Exception:
        """The player's games, None if there is no battlelog, or what went wrong."""
        try:
            answer = self.get(f"/players/{urllib.parse.quote(tag, safe='')}/battlelog")
        except (requests.RequestException, ApiDown) as exc:
            with self.lock:
                self.failed += 1
                total = self.ok + self.failed
                if total >= GIVE_UP_AFTER and self.failed / total >= GIVE_UP_SHARE:
                    self.down.set()
            return exc
        with self.lock:
            self.ok += 1
        return None if answer is None else answer["items"]


def sync_from_supabase(conn) -> None:
    """Copy the player list with names and icons, and everyone's trophies for trophy_days."""
    people = supa.select("people", {"select": "bsid,name", "bsid": "not.is.null"})
    ranked = supa.select("ranked_profiles", {"select": "tag,name,active"})
    extras = supa.select("toplist_players", {"select": "tag,name,active"})
    stats = supa.select("toplist_stats", {"select": "tag,profile_name,icon_id,trophies,fetched_at"})
    tags = collect_tags(people, ranked, extras)
    if not tags:
        raise RuntimeError("Supabase returned no players")

    # The wiki name wins, then the ranked list, then Topplister.
    names = {}
    for tag, name in (
        [(r["tag"], r["name"]) for r in extras]
        + [(r["tag"], r["name"]) for r in ranked]
        + [(r["bsid"], r["name"]) for r in people]
    ):
        names[normalize_tag(tag)] = name
    profiles = {row["tag"]: row for row in stats}
    on_ranked = {normalize_tag(r["tag"]) for r in ranked if r["active"]}

    def player_row(tag: str) -> tuple:
        profile = profiles.get(tag, {})
        # Names can hold colour codes: "<c8>VOiD</c>".
        ingame = re.sub(r"</?c[^>]*>", "", profile.get("profile_name") or "") or None
        return tag, names.get(tag) or ingame or tag, profile.get("icon_id"), ingame, tag in on_ranked

    with conn.transaction(), conn.cursor() as cur:
        cur.executemany(
            "insert into ladder_players (tag, name, icon_id, ingame_name, on_ranked) values (%s, %s, %s, %s, %s) "
            "on conflict (tag) do update set name = excluded.name, icon_id = excluded.icon_id, "
            "ingame_name = excluded.ingame_name, on_ranked = excluded.on_ranked, active = true",
            [player_row(tag) for tag in tags],
        )
        cur.execute("update ladder_players set active = false where active and not tag = any(%s)", (tags,))
        known = set(tags)
        rows = []
        for row in stats:
            if row["tag"] in known and row["trophies"] is not None:
                fetched_at = datetime.fromisoformat(row["fetched_at"].replace("Z", "+00:00"))
                rows.append((row["tag"], fetched_at.astimezone(OSLO).date(), row["trophies"], fetched_at))
        cur.executemany(
            "insert into trophy_days (player_tag, day, trophies, fetched_at) values (%s, %s, %s, %s) "
            "on conflict (player_tag, day) do update "
            "set trophies = excluded.trophies, fetched_at = excluded.fetched_at "
            "where excluded.fetched_at > trophy_days.fetched_at",
            rows,
        )
        cur.execute(
            "insert into ladder_state (key, at) values ('supabase_sync', now()) "
            "on conflict (key) do update set at = excluded.at"
        )
    print(f"Synced {len(tags)} players and {len(rows)} trophy counts from Supabase")


def sync_due(conn) -> bool:
    row = conn.execute("select at from ladder_state where key = 'supabase_sync'").fetchone()
    return row is None or datetime.now(timezone.utc) - row[0] >= SYNC_EVERY


def save_rotation(conn, api: Api) -> None:
    time_of = lambda text: datetime.strptime(text, "%Y%m%dT%H%M%S.%fZ").replace(tzinfo=timezone.utc)  # noqa: E731
    rows = [
        (e["event"]["id"], e["event"]["mode"], e["event"].get("map"), e["slotId"], time_of(e["startTime"]), time_of(e["endTime"]))
        for e in api.get("/events/rotation") or []
    ]
    with conn.transaction(), conn.cursor() as cur:
        cur.executemany(
            "insert into event_rotation (event_id, mode, map, slot_id, starts_at, ends_at) "
            "values (%s, %s, %s, %s, %s, %s) on conflict do nothing",
            rows,
        )


def append_raw(games: list[tuple[str, dict]]) -> None:
    """Add games to the day's raw file. Gzip files can be added to: readers see one long file."""
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    day = datetime.now(timezone.utc).date().isoformat()
    with gzip.open(RAW_DIR / f"{day}.jsonl.gz", "at", encoding="utf-8") as f:
        for tag, item in games:
            f.write(json.dumps({"player": tag, "item": item}, ensure_ascii=False, separators=(",", ":")) + "\n")


def save_games(conn, logs: dict[str, list]) -> int:
    """Save every game we don't have. `logs`: battlelog per player tag. Returns how many were new."""
    rows, raw = [], {}
    for tag, items in logs.items():
        for item in items:
            if not is_ladder_type(item):
                continue
            try:
                row = game_row(item, tag)
            except (KeyError, TypeError, ValueError, AttributeError) as exc:
                print(f"WARN: skipped a game for {tag}: {exc!r}")
                continue
            rows.append(row)
            raw[(tag, battle_time(item))] = item

    with conn.transaction():
        new = conn.execute(
            "insert into ladder_games select * from jsonb_populate_recordset(null::ladder_games, %s) "
            "on conflict do nothing returning player_tag, battle_time, mode",
            (Jsonb(rows),),
        ).fetchall()
        with conn.cursor() as cur:
            cur.executemany(
                "update ladder_players set last_polled_at = now(), "
                "last_battle_at = greatest(last_battle_at, %s) where tag = %s",
                [(max((battle_time(i) for i in items), default=None), tag) for tag, items in logs.items()],
            )
        if new:
            # Games from now can settle earlier ones, so look a little further back.
            since = min(at for _, at, _ in new) - timedelta(hours=6)
            conn.execute("select classify_ladder_games(%s)", (since,))
            counts = Counter(mode for _, _, mode in new)
            for mode, total in conn.execute(
                "select mode, count(*) from ladder_games where mode = any(%s) group by mode", (list(counts),)
            ):
                if total == counts[mode]:
                    print(f"First time seeing the mode {mode}")
            # Before the commit: if the file can't be written, the next run tries these games again.
            append_raw([(tag, raw[(tag, at.astimezone(timezone.utc))]) for tag, at, _ in new])
    return len(new)


def main() -> int:
    started = time.monotonic()
    with connect(autocommit=True) as conn:
        if not conn.execute("select pg_try_advisory_lock(%s)", (LOCK_ID,)).fetchone()[0]:
            print("Another run is still going; skipping this one")
            return 0
        run_id = conn.execute("insert into ladder_runs default values returning id").fetchone()[0]

        if sync_due(conn):
            try:
                sync_from_supabase(conn)
            except Exception as exc:
                print(f"WARN: could not sync from Supabase, using the players from last time: {exc}")
        api = Api()
        try:
            save_rotation(conn, api)
        except Exception as exc:
            print(f"WARN: could not save the event rotation: {exc}")

        players = dict(conn.execute("select tag, last_battle_at from ladder_players where active order by tag").fetchall())
        if not players:
            print("ERROR: no players to check")
            return 1
        with ThreadPoolExecutor(WORKERS) as pool:
            answers = dict(zip(players, pool.map(api.battlelog, players)))

        logs, no_battles, errors, gaps = {}, 0, Counter(), []
        for tag, answer in answers.items():
            if isinstance(answer, Exception):
                status = getattr(getattr(answer, "response", None), "status_code", None)
                errors[str(status or type(answer).__name__)] += 1
            elif answer is None:
                no_battles += 1
            else:
                logs[tag] = answer
                if possible_gap(answer, players[tag]):
                    gaps.append(tag)
        new_games = save_games(conn, logs)

        conn.execute(
            "update ladder_runs set finished_at = now(), players = %s, no_battles = %s, errors = %s, "
            "rate_limited = %s, new_games = %s, possible_gaps = %s where id = %s",
            (len(logs), no_battles, errors.total(), api.rate_limited, new_games, len(gaps), run_id),
        )
    if errors:
        print("Errors: " + ", ".join(f"{count} x {name}" for name, count in errors.most_common()))
    if gaps:
        print("Games may be missing for " + ", ".join(gaps))
    print(
        f"TOTALS: players={len(logs)} no_battles={no_battles} errors={errors.total()} "
        f"rate_limited={api.rate_limited} new_games={new_games} possible_gaps={len(gaps)} "
        f"seconds={time.monotonic() - started:.0f}"
    )
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
