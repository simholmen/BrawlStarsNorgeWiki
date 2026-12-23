"""Build the data files the Ladder page (docs/ladder/) reads.

    python3 ladder/page_data.py

Writes to docs/ladder/ (gitignored), or to the folder in LADDER_PAGE_DIR:

    data.json            all players, brawlers and modes, added up per period, and the records
    players/<TAG>.json   one player's games from the last 30 days (or this month, if longer), and their best in
                         each record since Ladder started; loaded when their page is opened

Run by cron in the droplet's site clone, a minute after each collect.py. Changes nothing in the database.

The files are public, so they say which day a game was played and never the time.
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
from collections import defaultdict
from datetime import datetime, timedelta
from itertools import groupby
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from ladder.db import connect  # noqa: E402

OUT_DIR = Path(os.environ.get("LADDER_PAGE_DIR", Path(__file__).resolve().parent.parent / "docs" / "ladder"))
OSLO = ZoneInfo("Europe/Oslo")
# Norwegian calendar days, today included.
PERIODS = {"day": 1, "week": 7, "month": 30}
# Plus "thisMonth": from the 1st of the month in Norway.
FORM_GAMES = 10
TOP = 5
# Every page can also be shown for games played at these brawler trophies or more.
LEVELS = (1000, 2000)

DAY = "(battle_time at time zone 'Europe/Oslo')::date"

# Read once into temporary tables, which is far quicker than going through all games for every record.
# all_games.level: the brawler's trophies before the game; in Duels, the highest of the three.
PREPARE_ALL = f"""
create temp table all_games on commit drop as
  select g.player_tag, g.battle_time, {DAY} as day, g.mode, g.map, g.trophy_change, g.result, g.place,
         g.is_star_player, g.brawler_id, g.brawler_name, g.brawler_trophies, g.duel_brawlers,
         g.kills, g.deaths, g.damage_dealt, g.healing,
         coalesce(g.brawler_trophies,
                  (select max((b->>'trophies')::int) from jsonb_array_elements(g.duel_brawlers) b)) as level
    from ladder_games g join ladder_players p on p.tag = g.player_tag
   where p.active and g.kind <> 'none'
   order by g.player_tag, g.battle_time;
"""

# games, played and days: all games (level 0), or those at `level` trophies or more. The record
# queries only read these three, so the same queries give the records at every level.
PREPARE_LEVEL = """
drop table if exists games, played, days;
create temp table games on commit drop as
  select * from all_games where {level} = 0 or level >= {level} order by player_tag, battle_time;
create temp table played on commit drop as  -- one row per brawler: three for a Duels game
  select player_tag, battle_time, day, brawler_id, brawler_name, brawler_trophies + trophy_change as trophies
    from games where brawler_id is not null
  union all
  select player_tag, battle_time, day, (b->>'id')::int, b->>'name',
         (b->>'trophies')::int + coalesce((b->>'trophyChange')::int, 0)
    from games, jsonb_array_elements(duel_brawlers) b where duel_brawlers is not null;
create temp table days on commit drop as
  select player_tag, day, sum(trophy_change)::int as change, count(*)::int as n from games group by 1, 2;
analyze games; analyze played; analyze days;
"""


def streak(hit: str, among: str, per: str = "player_tag") -> str:
    """Rows of games in a row where `hit` is true, looking only at the games in `among`.

    `per` "player_tag, brawler_id" counts each brawler for itself: games with others in between don't break it.
    """
    return f"""
    with marked as (
      select player_tag, battle_time, day, brawler_id, mode, ({hit}) as hit from games where {among}
    ), grouped as (
      select *, count(*) filter (where not hit) over (partition by {per} order by battle_time) as run from marked
    ), runs as (
      select player_tag, count(*)::int as value, max(day) as day, max(battle_time) as battle_time,
             (array_agg(brawler_id order by battle_time desc))[1] as brawler,
             mode() within group (order by mode) as mode  -- the mode most of the games were in
        from grouped where hit group by {per}, run
    )
    select player_tag as tag, value, day, brawler, mode, battle_time as at from runs"""


def single_game(column: str, where: str = "true") -> str:
    return f"""
    select player_tag as tag, {column} as value, day, brawler_id as brawler, mode, map, battle_time as at
      from games where {column} is not null and brawler_id is not null and {where}"""


WIN = "result is not distinct from 'win' or place is not distinct from 1"
# A draw doesn't end a win streak in the game: the next win still gets the streak bonus.
NO_DRAW = "result is distinct from 'draw'"
# Brawl Arena has far higher damage and healing than every other mode.
NORMAL = "mode <> 'brawlArena'"
# name: (query giving tag, value, day and what else the page shows, best first)
# The same player can hold several places: every result counts, not just each player's best.
RECORDS = {
    "dayClimb": ("select player_tag as tag, change as value, day, n, day as at from days where change > 0", "value desc"),
    "winStreak": (streak(WIN, NO_DRAW), "value desc"),
    # Duels is left out: it's played with three brawlers.
    "brawlerWinStreak": (streak(WIN, f"brawler_id is not null and {NO_DRAW}", "player_tag, brawler_id"), "value desc"),
    "topBrawler": ("select player_tag as tag, trophies as value, day, brawler_id as brawler, battle_time as at from played", "value desc"),
    "dayGames": ("select player_tag as tag, n as value, day, change, day as at from days", "value desc"),
    "dayBrawlers": (
        "select player_tag as tag, count(distinct brawler_id)::int as value, day, max(d.n) as n, day as at "
        "from played join days d using (player_tag, day) group by player_tag, day", "value desc"),
    "dayFall": ("select player_tag as tag, change as value, day, n, day as at from days where change < 0", "value"),
    "kills": (single_game("kills"), "value desc"),
    "kd": (
        "select player_tag as tag, round(kills::numeric / greatest(deaths, 1), 4)::float as value, kills, deaths, day, "
        "brawler_id as brawler, mode, map, battle_time as at from games "
        "where kills is not null and deaths is not null and brawler_id is not null", "value desc, kills desc"),
    "starStreak": (streak("is_star_player", "result is not null and is_star_player is not null"), "value desc"),
    "damage": (single_game("damage_dealt", NORMAL), "value desc"),
    "healing": (single_game("healing", f"{NORMAL} and healing > 0"), "value desc"),
    "deaths": (single_game("deaths"), "value desc"),
}


# Records where one result per group is kept, so they aren't filled by the same thing over and over:
# Høyeste brawler would otherwise be one brawler's last few games.
ONE_PER = {"topBrawler": "tag, brawler"}


def records(conn) -> dict:
    """The five best results per record; one player can have several. Equal results: the first one wins."""
    out = {}
    for name, (query, order) in RECORDS.items():
        per = ONE_PER.get(name)
        best = f"select distinct on ({per}) * from found order by {per}, {order}, at" if per else "select * from found"
        cursor = conn.execute(
            f"with found as ({query}), best as ({best}) "
            f"select * from best order by {order}, at, tag limit {TOP}"
        )
        names = [column.name for column in cursor.description]
        rows = [dict(zip(names, row)) for row in cursor]
        for row in rows:
            del row["at"]
            row["day"] = row["day"].isoformat()
        out[name] = rows
    return out


def personal_sql(query: str, order: str) -> str:
    """Each player's best result in one record, its place among all players (equal results share it)
    and how many players have one."""
    return (
        f"with found as ({query}), "
        f"best as (select distinct on (tag) * from found order by tag, {order}, at) "
        f"select *, rank() over (order by {order})::int as rank, count(*) over ()::int as of from best"
    )


def personal_records(conn) -> dict:
    """{tag: {record: the player's best, with rank and of}}, over all games (level 0). In a savepoint,
    so a failure here leaves the rest of the page as it was, without them."""
    out = defaultdict(dict)
    try:
        with conn.transaction():
            for name, (query, order) in RECORDS.items():
                cursor = conn.execute(personal_sql(query, order))
                names = [column.name for column in cursor.description]
                for row in cursor:
                    row = dict(zip(names, row))
                    del row["at"]
                    row["day"] = row["day"].isoformat()
                    out[row.pop("tag")][name] = row
    except Exception as error:  # noqa: BLE001 - the records are extra; the page must still be built
        print(f"WARNING: personal records failed: {error}")
        return {}
    return out


def records_at_levels(conn) -> dict:
    """{level: the records counting only games at that many trophies or more}. Leaves games, played and
    days at the last level: call it after everything else that reads them."""
    out = {}
    for level in LEVELS:
        # Several statements in one go can't take parameters; level is always one of LEVELS.
        conn.execute(PREPARE_LEVEL.format(level=int(level)))
        out[str(level)] = records(conn)
    return out


def outcome(result: str | None, place: int | None) -> str | int | None:
    """What a game ended with: "w", "l" or "d", or the place in Showdown."""
    return place if result is None else result[0]


def brawlers_of(brawler_id, trophies, change, duel) -> list:
    """[[brawler, trophies before, change]]: one, or three in Duels."""
    if duel:
        return [[b["id"], b["trophies"], b.get("trophyChange") or 0] for b in duel]
    return [[brawler_id, trophies, change]]


def player_stats(games: list) -> list:
    """[climbed, games, wins, games with a winner, average place in Showdown, the last games]."""
    places = [g[3] for g in games if isinstance(g[3], int)]
    results = [g[3] for g in games if isinstance(g[3], str)]
    form = "".join("w" if g[2] > 0 else "l" if g[2] < 0 else "0" for g in games[-FORM_GAMES:])
    average = round(sum(places) / len(places), 2) if places else None
    return [sum(g[2] for g in games), len(games), results.count("w"), len(results), average, form]


def add_brawlers(sums: dict, tag: str, games: list) -> None:
    for game in games:
        for brawler, trophies, change in game[4]:
            s = sums[brawler]
            s["change"] += change
            s["games"] += 1
            s["wins"] += game[3] == "w"
            s["decided"] += isinstance(game[3], str)
            s["players"].add(tag)
            s["highest"] = max(s["highest"], (trophies or 0) + change)


def add_modes(sums: dict, tag: str, games: list, maps: list) -> None:
    """Per mode: one count per game, also in Duels (three brawlers, one game)."""
    for game in games:
        s = sums[maps[game[1]][0] or "unknown"]
        s["change"] += game[2]
        s["games"] += 1
        s["wins"] += game[3] == "w"
        s["decided"] += isinstance(game[3], str)
        s["players"].add(tag)
        if isinstance(game[3], int):
            s["places"].append(game[3])
        s["maps"].add(maps[game[1]][1])


def mode_stats(s: dict) -> list:
    """[climbed, games, wins, games with a winner, players, average Showdown place, maps]."""
    average = round(sum(s["places"]) / len(s["places"]), 2) if s["places"] else None
    return [s["change"], s["games"], s["wins"], s["decided"], len(s["players"]), average, len(s["maps"])]


def game_level(game: list) -> int | None:
    """The brawler's trophies before the game; in Duels, the highest of the three."""
    known = [trophies for _, trophies, _ in game[4] if trophies is not None]
    return max(known) if known else None


def stats_key(period: str, level: int) -> str:
    """The key in every "stats": "week" for all games, "week@1000" for those at 1000+."""
    return f"{period}@{level}" if level else period


def add_player(tag: str, player: dict, games: list, maps: list, first: dict, sums: dict, mode_sums: dict) -> None:
    """Adds one player's games to their own stats and to the brawler and mode sums, for every
    period and trophy level that has games."""
    for period, start in first.items():
        chosen = [g for g in games if g[0] >= start]
        for level in (0, *LEVELS):
            if level:
                chosen = [g for g in chosen if (game_level(g) or 0) >= level]
            if not chosen:
                break
            key = stats_key(period, level)
            player["stats"][key] = player_stats(chosen)
            add_brawlers(sums[key], tag, chosen)
            add_modes(mode_sums[key], tag, chosen, maps)


def write_json(path: Path, payload: dict) -> bool:
    """Write the file in one step. An unchanged file is left alone, so browsers can keep their copy."""
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
    if path.exists() and path.read_bytes() == data:
        return False
    temporary = path.with_suffix(".tmp")
    temporary.write_bytes(data)
    os.chmod(temporary, 0o644)
    os.replace(temporary, path)
    return True


def build(conn, now: datetime) -> tuple[dict, dict]:
    """(data.json, {tag: the player's file})."""
    conn.execute(PREPARE_ALL)
    conn.execute(PREPARE_LEVEL.format(level=0))
    today = now.astimezone(OSLO).date()
    first = {name: (today - timedelta(days=days - 1)).isoformat() for name, days in PERIODS.items()}
    first["thisMonth"] = today.replace(day=1).isoformat()

    players = [
        {"tag": tag, "name": name, "ingame": ingame if ingame != name else None, "icon": icon, "ranked": ranked,
         "trophies": trophies, "last": last and last.isoformat(), "since": since.isoformat(), "stats": {}}
        for tag, name, ingame, icon, ranked, trophies, last, since in conn.execute("""
            select tag, name, ingame_name, icon_id, on_ranked,
                   -- The last count copied from Supabase (up to 1.5 hours old), plus the games since.
                   (select t.trophies + coalesce((select sum(trophy_change) from all_games g
                                                   where g.player_tag = tag and g.battle_time > t.fetched_at), 0)::int
                      from trophy_days t where t.player_tag = tag order by t.day desc limit 1),
                   (select max(day) from days where player_tag = tag),
                   -- When Ladder started following them: the first sync that had them.
                   (created_at at time zone 'Europe/Oslo')::date
              from ladder_players where active order by tag""")
    ]
    by_tag = {player["tag"]: player for player in players}
    names = dict(conn.execute("select brawler_id, max(brawler_name) from played group by 1"))

    sums = defaultdict(lambda: defaultdict(lambda: dict(change=0, games=0, wins=0, decided=0, players=set(), highest=0)))
    mode_sums = defaultdict(lambda: defaultdict(
        lambda: dict(change=0, games=0, wins=0, decided=0, players=set(), places=[], maps=set())))
    files = {tag: {"maps": [], "games": []} for tag in by_tag}
    rows = conn.execute("""
        select player_tag, day, mode, map, trophy_change, result, place,
               brawler_id, brawler_trophies, duel_brawlers
          from games where day >= %s order by player_tag, battle_time""", (min(first.values()),))
    for tag, group in groupby(rows, key=lambda row: row[0]):
        maps, games = {}, []
        for _, day, mode, map_name, change, result, place, *brawler in group:
            number = maps.setdefault((mode, map_name), len(maps))
            games.append([day.isoformat(), number, change, outcome(result, place),
                          brawlers_of(*brawler[:2], change, brawler[2])])
        files[tag] = {"maps": list(maps), "games": games}
        add_player(tag, by_tag[tag], games, list(maps), first, sums, mode_sums)

    brawlers = {str(b): {"name": name, "stats": {}} for b, name in sorted(names.items())}
    for name, by_brawler in sums.items():
        for brawler, s in by_brawler.items():
            brawlers[str(brawler)]["stats"][name] = [
                s["change"], s["games"], s["wins"], s["decided"], len(s["players"]), s["highest"]]

    modes = defaultdict(lambda: {"stats": {}})
    for name, by_mode in mode_sums.items():
        for mode, s in by_mode.items():
            modes[mode]["stats"][name] = mode_stats(s)

    # Before records_at_levels, which leaves games, played and days at the last level.
    personal = personal_records(conn)
    for tag, payload in files.items():
        payload["records"] = personal.get(tag, {})

    since = conn.execute("select min(started_at) from ladder_runs").fetchone()[0]
    since = since.astimezone(OSLO).date() if since else today
    # A longer period says nothing new until the games from before the tracking are out of the one before.
    periods = ["day", "week", "thisMonth"] + (["month"] if since <= today - timedelta(days=PERIODS["week"]) else [])
    data = {
        "generated": int(now.timestamp()), "today": today.isoformat(), "since": since.isoformat(),
        "periods": {name: first[name] for name in periods},
        "players": players, "brawlers": brawlers, "modes": dict(sorted(modes.items())),
        "records": records(conn), "levels": list(LEVELS), "recordsAt": records_at_levels(conn),
    }
    return data, files


def main() -> int:
    started = time.monotonic()
    with connect() as conn:
        # One view of the database for all the queries, also while collect.py is saving.
        conn.execute("set transaction isolation level repeatable read")
        data, files = build(conn, datetime.now(OSLO))
    if not data["players"]:
        print("ERROR: no players; keeping the old files")
        return 1

    folder = OUT_DIR / "players"
    folder.mkdir(parents=True, exist_ok=True)
    wanted = {}
    for tag, payload in files.items():
        if not re.fullmatch(r"#[0-9A-Z]+", tag):
            raise ValueError(f"unexpected tag {tag!r}")
        wanted[f"{tag[1:]}.json"] = payload
    # Player files first, so data.json never points to one that isn't there.
    changed = sum(write_json(folder / name, payload) for name, payload in wanted.items())
    for old in folder.glob("*.json"):
        if old.name not in wanted:
            old.unlink()
    write_json(OUT_DIR / "data.json", data)
    games = sum(len(payload["games"]) for payload in files.values())
    print(f"OK: {len(files)} players ({changed} changed), {games} games, {time.monotonic() - started:.1f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
