"""Turn battlelog entries into ladder_games rows. No network, no database."""

from __future__ import annotations

from datetime import datetime, timezone

RESULTS = {"victory": "win", "defeat": "loss", "draw": "draw"}


def battle_time(item: dict) -> datetime:
    return datetime.strptime(item["battleTime"], "%Y%m%dT%H%M%S.%fZ").replace(tzinfo=timezone.utc)


def is_ladder_type(item: dict) -> bool:
    """The trophy ladder's type is "ranked" (Ranked itself is "soloRanked"). Free play, Mega Pig and
    other events without trophies can have it too; see classify_ladder_games in 001_init.sql."""
    return (item.get("battle") or {}).get("type") == "ranked"


def _int(value) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def game_row(item: dict, tag: str) -> dict:
    """One player's row for one game. `kind` is 'trophy' or 'none'; the database finds the 'zero' ones.

    Raises ValueError if the player isn't in the game.
    """
    battle, event = item["battle"], item.get("event") or {}
    teams = battle.get("teams") or [[player] for player in battle.get("players") or []]
    team = next((team for team in teams if any(p.get("tag") == tag for p in team)), None)
    if team is None:
        raise ValueError(f"{tag} is not in their own game from {item['battleTime']}")
    me = next(p for p in team if p.get("tag") == tag)
    brawler = me.get("brawler") or {}
    stats = me.get("stats") or {}
    mode_stat = stats.get("modeStat") or {}

    # Duels: several brawlers, each with its own trophyChange, and none on the game itself.
    duel = me.get("brawlers")
    change = _int(battle.get("trophyChange"))
    if change is None and duel:
        changes = [_int(b.get("trophyChange")) for b in duel]
        if any(c is not None for c in changes):
            change = sum(c or 0 for c in changes)

    star = battle.get("starPlayer")
    place = _int(battle.get("rank"))
    return {
        "player_tag": tag,
        "battle_time": battle_time(item).isoformat(),
        "event_id": event.get("id") or None,
        "mode": event.get("mode") or battle.get("mode") or "unknown",
        "map": event.get("map"),
        "kind": "none" if change is None else "trophy",
        "trophy_change": change,
        "result": RESULTS.get(battle.get("result")),
        "place": place,
        "team_count": len(teams) if place is not None else None,
        "duration": _int(battle.get("duration")),
        "is_star_player": star.get("tag") == tag if isinstance(star, dict) else None,
        "brawler_id": brawler.get("id"),
        "brawler_name": brawler.get("name"),
        "brawler_power": _int(brawler.get("power")),
        "brawler_trophies": _int(brawler.get("trophies")),
        "kills": _int(stats.get("kills")),
        "deaths": _int(stats.get("deaths")),
        "damage_dealt": _int(stats.get("damageDealt")),
        "healing": _int(stats.get("healing")),
        "damage_taken": _int(stats.get("damageTaken")),
        "mode_stat_type": mode_stat.get("type"),
        "mode_stat_value": _int(mode_stat.get("value")),
        "teammates": [p["tag"] for p in team if p.get("tag") and p["tag"] != tag],
        "duel_brawlers": duel or None,
    }


def possible_gap(items: list, last_battle_at: datetime | None) -> bool:
    """Whether games may have been lost since the last check: the battlelog is full (25 games) and
    all of it is newer than the newest game seen then."""
    if last_battle_at is None or len(items) < 25:
        return False
    return min(battle_time(item) for item in items) > last_battle_at
