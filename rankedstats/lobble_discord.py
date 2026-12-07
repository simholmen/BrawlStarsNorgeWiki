"""Post Lobble results and the daily recap in Discord (plan: notes/claude-specs/plans/lobble-discord.md).

    python3 rankedstats/lobble_discord.py --results            # every minute (cron)
    python3 rankedstats/lobble_discord.py --recap              # just after midnight (cron)
    python3 rankedstats/lobble_discord.py --results --dry-run  # print, post nothing, mark nothing

Configuration (environment or the repo root `.env`, like the other keys):

    DISCORD_BOT_TOKEN=...                          # the Lobble application's bot token (secret)
    LOBBLE_DISCORD_SERVERS=<server id>:<#lobble channel id>[,<server id>:<channel id>...]

The bot needs View Channel, Send Messages and Embed Links in #lobble, nothing else (no privileged
intents: it only looks up one member at a time).

--results: finished Lobbles by logged-in players (last 2 days) that haven't been handled for a
server yet. For each server: is the player a member (GET /guilds/{id}/members/{user})? Yes: post
their result in the server's channel. No: skip. Either way it's recorded in
lobble_announcements (migration 029), so it's never checked or posted twice. Anonymous players
are never posted, and nobody is posted in a server they aren't in.

--recap: for each server, yesterday's top 5 among the results posted there, then a link to the
new Lobble. Recorded in lobble_recaps, so a rerun doesn't post it twice; a day without a Lobble
gets no recap. The droplet runs in UTC without CRON_TZ, so cron calls it at both 22:01 and 23:01
UTC (00:01 in Norway in summer / winter); the other run finds it already posted.

Without DISCORD_BOT_TOKEN, --dry-run still works: it prints what would be posted, assuming
everyone is a member.
"""

import argparse
import sys
import time
from datetime import timedelta
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from rankedstats import supa  # noqa: E402
from rankedstats.lobble_generate import oslo_now  # noqa: E402

API = "https://discord.com/api/v10"
SITE = "https://brawlstarsnorge.com"
LOBBLE_URL = f"{SITE}/lobble/"
LOBBLE_ICON = "https://brawlstarsnorge.com/images/lobble.png"  # Discord can't show SVG
USER_AGENT = "DiscordBot (https://brawlstarsnorge.com/lobble, 1.0)"
POST_GAP_SECONDS = 1.0     # between posts in one run (Discord allows ~5 per 5 s per channel)
MAX_RETRIES = 3

GOOD, OK, BAD = 0x36D15A, 0xFFC21A, 0xFF4B55


# ---------------------------------------------------------------- config

def env(key: str) -> str:
    import os
    return os.environ.get(key, "").strip() or supa._read_env_file_value(key)


def parse_servers(raw: str) -> list:
    """'111:222,333:444' -> [('111', '222'), ('333', '444')]. Skips malformed entries."""
    out = []
    for part in (raw or "").split(","):
        guild, _, channel = part.strip().partition(":")
        if guild.strip().isdigit() and channel.strip().isdigit():
            out.append((guild.strip(), channel.strip()))
    return out


# ---------------------------------------------------------------- messages (pure)

def square(score: int) -> str:
    return "🟩" if score >= 80 else "🟨" if score >= 40 else "🟥"


def colour(total: int, max_total: int) -> int:
    pct = 100 * total / max_total if max_total else 0
    return GOOD if pct >= 80 else OK if pct >= 40 else BAD


def escape_md(text: str) -> str:
    """Discord markdown characters in a name shown as-is ('_x_' doesn't turn italic)."""
    out = str(text)
    for ch in "\\*_~`|":
        out = out.replace(ch, "\\" + ch)
    return out


def result_message(play: dict) -> dict:
    """The message for one finished Lobble. No answers, only score + squares (like the share text)."""
    streak = play.get("streak") or 0
    lines = ["".join(square(s) for s in play.get("scores") or [])]
    if streak >= 2:
        lines[0] += f"   🔥 {streak} dager på rad"
    lines.append(f"[Spill dagens Lobble selv →]({LOBBLE_URL})")
    embed = {
        "title": f"{play['name']} spilte Lobble #{play['number']} – {play['total']}/{play['max']}",
        "url": LOBBLE_URL,
        "description": "\n".join(lines),
        "color": colour(play["total"], play["max"]),
    }
    if play.get("avatar_url"):
        embed["thumbnail"] = {"url": play["avatar_url"]}
    return {"embeds": [embed], "allowed_mentions": {"parse": []}}


MEDALS = {1: "🥇", 2: "🥈", 3: "🥉"}


def recap_message(recap: dict, today_number) -> dict:
    """Yesterday's top 5 in this server, then the link to the new Lobble."""
    new = f"**Lobble #{today_number} er ute nå** → {LOBBLE_URL}" if today_number else f"Ny Lobble er ute nå → {LOBBLE_URL}"
    if not recap.get("players"):
        return {"content": new, "allowed_mentions": {"parse": []}}
    top = "\n".join(
        f"{MEDALS.get(e['place'], str(e['place']) + '.')} {escape_md(e['name'])} – {e['total']}" for e in recap["top"]
    )
    players = recap["players"]
    embed = {
        "title": f"Lobble #{recap['number']} er ferdig! 🏆",
        "description": f"{top}\n\n{players} {'spiller' if players == 1 else 'spillere'} fra serveren · snitt {recap['average']}",
        "color": GOOD,
        "thumbnail": {"url": LOBBLE_ICON},
    }
    return {"content": new, "embeds": [embed], "allowed_mentions": {"parse": []}}


# ---------------------------------------------------------------- Discord REST

class BotAccessError(RuntimeError):
    """The bot can't see the server or channel (kicked, missing permission): stop, mark nothing."""


class Discord:
    def __init__(self, token: str):
        self.s = requests.Session()
        self.s.headers.update({"Authorization": f"Bot {token}", "User-Agent": USER_AGENT})

    def _call(self, method: str, path: str, **kw) -> requests.Response:
        for _ in range(MAX_RETRIES):
            r = self.s.request(method, API + path, timeout=20, **kw)
            if r.status_code == 429:
                wait = float((r.json() if r.content else {}).get("retry_after", 2))
                time.sleep(min(wait, 30) + 0.2)
                continue
            return r
        return r

    def is_member(self, guild: str, user: str) -> bool:
        r = self._call("GET", f"/guilds/{guild}/members/{user}")
        if r.status_code == 200:
            return True
        if r.status_code == 404:  # Unknown Member / Unknown User
            return False
        if r.status_code in (401, 403):
            raise BotAccessError(f"ingen tilgang til server {guild} ({r.status_code}): {r.text[:200]}")
        r.raise_for_status()
        return False

    def post(self, channel: str, message: dict) -> str:
        r = self._call("POST", f"/channels/{channel}/messages", json=message)
        if r.status_code in (401, 403, 404):
            raise BotAccessError(f"kan ikke poste i kanal {channel} ({r.status_code}): {r.text[:200]}")
        r.raise_for_status()
        return r.json()["id"]


# ---------------------------------------------------------------- runs

def run_results(servers: list, discord, dry_run: bool, broken: set | None = None) -> int:
    """Posts new results; returns how many. A server the bot can't reach is added to `broken` and
    skipped for the rest of the run (nothing marked, so it's retried next run); the others go on."""
    channels = dict(servers)
    broken = set() if broken is None else broken
    plays = supa.rpc("lobble_unannounced", {"p_guilds": [g for g, _ in servers]})
    posted = 0
    for play in plays:
        for guild in play.get("pending_guilds") or []:
            if guild in broken:
                continue
            try:
                posted += _handle(play, guild, channels, discord, dry_run)
            except BotAccessError as e:
                print(f"  Discord: {e}")
                broken.add(guild)
    return posted


def _handle(play: dict, guild: str, channels: dict, discord, dry_run: bool) -> int:
    """One play in one server: post or skip, then record it. Returns 1 if posted."""
    posted = 0
    who = f"{play['name']} (Lobble #{play['number']}, {play['total']})"
    if not play.get("discord_id"):
        status, message_id = "not_member", None
        print(f"  {who}: ingen Discord-id, hopper over")
    elif discord is None:
        status, message_id = "posted", None
        print(f"  [dry-run, uten token] ville postet i {guild}: {result_message(play)['embeds'][0]['title']}")
    elif not discord.is_member(guild, play["discord_id"]):
        status, message_id = "not_member", None
        print(f"  {who}: ikke med i server {guild}")
    elif dry_run:
        status, message_id = "posted", None
        print(f"  [dry-run] ville postet i {guild}: {result_message(play)['embeds'][0]['title']}")
    else:
        message_id = discord.post(channels[guild], result_message(play))
        status = "posted"
        posted += 1
        print(f"  {who}: postet i {guild}")
        time.sleep(POST_GAP_SECONDS)
    if not dry_run:
        supa.rpc("lobble_mark_announced", {"p_rows": [
            {"play_id": play["play_id"], "guild_id": guild, "status": status, "message_id": message_id}
        ]})
    return posted


def run_recap(servers: list, discord, dry_run: bool, broken: set | None = None) -> None:
    """Posts each server's recap. A server the bot can't reach goes into `broken`; the others go on."""
    broken = set() if broken is None else broken
    today = oslo_now().date()
    yesterday = today - timedelta(days=1)
    todays = supa.select("lobble_puzzles", {"select": "number", "puzzle_date": f"eq.{today.isoformat()}"})
    today_number = todays[0]["number"] if todays else None
    for guild, channel in servers:
        recap = supa.rpc("lobble_recap", {"p_guild": guild, "p_date": yesterday.isoformat()})
        if recap.get("already_posted"):
            print(f"  {guild}: oppsummering for {yesterday} er allerede postet")
            continue
        if recap.get("number") is None:
            # No Lobble that day (e.g. the night before launch): nothing to sum up, post nothing.
            print(f"  {guild}: ingen Lobble {yesterday}, ingen oppsummering")
            continue
        message = recap_message(recap, today_number)
        if dry_run or discord is None:
            print(f"  [dry-run] {guild}: {message}")
            continue
        try:
            message_id = discord.post(channel, message)
        except BotAccessError as e:
            print(f"  Discord: {e}")
            broken.add(guild)
            continue
        supa.rpc("lobble_mark_recap", {"p_guild": guild, "p_date": yesterday.isoformat(), "p_message_id": message_id})
        print(f"  {guild}: oppsummering postet")


def main(argv: list) -> int:
    ap = argparse.ArgumentParser(description="Post Lobble results and the daily recap in Discord.")
    what = ap.add_mutually_exclusive_group(required=True)
    what.add_argument("--results", action="store_true", help="post newly finished Lobbles")
    what.add_argument("--recap", action="store_true", help="post yesterday's top 5 + today's link")
    ap.add_argument("--dry-run", action="store_true", help="print, don't post or mark anything")
    args = ap.parse_args(argv)

    servers = parse_servers(env("LOBBLE_DISCORD_SERVERS"))
    if not servers:
        print("LOBBLE_DISCORD_SERVERS mangler (f.eks. <server-id>:<kanal-id>)")
        return 1
    token = env("DISCORD_BOT_TOKEN")
    if not token and not args.dry_run:
        print("DISCORD_BOT_TOKEN mangler")
        return 1
    discord = Discord(token) if token else None

    broken: set = set()
    if args.results:
        run_results(servers, discord, args.dry_run, broken)
    else:
        run_recap(servers, discord, args.dry_run, broken)
    # Exit 2 when a server couldn't be reached (kicked, permission removed), so it shows in the log.
    return 2 if broken else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
