"""Dependency-free assert script for rankedstats/lobble_discord.py, run with plain ``python3``:

    python3 rankedstats/test_lobble_discord.py

Only the pure functions (no network, no database), plus run_results with fakes for Discord and
the database, so the rules (members only, each play once per server) are checked end to end.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from rankedstats import lobble_discord as ld  # noqa: E402

PLAY = {
    "play_id": "p1", "number": 12, "name": "Zimma", "discord_id": "111111111111111111",
    "avatar_url": "https://cdn.discordapp.com/a.png", "total": 387, "max": 500,
    "scores": [100, 85, 60, 20, 100], "streak": 5, "pending_guilds": ["900000000000000001"],
}


def test_parse_servers():
    assert ld.parse_servers("111:222, 333:444") == [("111", "222"), ("333", "444")]
    assert ld.parse_servers("111:222,bad,:5,6:") == [("111", "222")]
    assert ld.parse_servers("") == []


def test_result_message():
    msg = ld.result_message(PLAY)
    e = msg["embeds"][0]
    assert e["title"] == "Zimma spilte Lobble #12 – 387/500"
    assert e["description"].startswith("🟩🟩🟨🟥🟩   🔥 5 dager på rad\n")
    assert ld.LOBBLE_URL in e["description"] and e["url"] == ld.LOBBLE_URL
    assert e["thumbnail"]["url"] == PLAY["avatar_url"]
    assert e["color"] == ld.OK                      # 387/500 = 77 %
    assert msg["allowed_mentions"] == {"parse": []}  # never pings anyone
    # Streak of 1 and no avatar: no streak text, no thumbnail.
    msg = ld.result_message({**PLAY, "streak": 1, "avatar_url": None, "total": 450})
    assert "dager på rad" not in msg["embeds"][0]["description"]
    assert "thumbnail" not in msg["embeds"][0]
    assert msg["embeds"][0]["color"] == ld.GOOD


def test_recap_message():
    recap = {"number": 12, "players": 7, "average": 301, "top": [
        {"place": 1, "name": "Zimma", "total": 412},
        {"place": 2, "name": "k_a_r_i", "total": 398},
        {"place": 2, "name": "Ola", "total": 398},
        {"place": 4, "name": "X", "total": 300},
    ]}
    msg = ld.recap_message(recap, 13)
    assert msg["content"].startswith("**Lobble #13 er ute nå**")
    d = msg["embeds"][0]["description"]
    assert d.splitlines()[0] == "🥇 Zimma – 412"
    assert "🥈 k\\_a\\_r\\_i – 398" in d and "🥈 Ola – 398" in d  # ties share a place; names escaped
    assert "4. X – 300" in d
    assert d.endswith("7 spillere fra serveren · snitt 301")
    assert msg["embeds"][0]["title"] == "Lobble #12 er ferdig! 🏆"
    # Nobody from the server played: just the link.
    msg = ld.recap_message({"number": 12, "players": 0, "average": None, "top": []}, 13)
    assert "embeds" not in msg and "Lobble #13" in msg["content"]


class FakeDiscord:
    def __init__(self, members):
        self.members = members
        self.posts = []

    def is_member(self, guild, user):
        return (guild, user) in self.members

    def post(self, channel, message):
        self.posts.append((channel, message))
        return str(len(self.posts))


def test_run_results_members_only(monkeypatch=None):
    g1, g2 = "900000000000000001", "900000000000000002"
    plays = [
        {**PLAY, "play_id": "p1", "pending_guilds": [g1, g2]},
        {**PLAY, "play_id": "p2", "discord_id": "222222222222222222", "pending_guilds": [g1]},
        {**PLAY, "play_id": "p3", "discord_id": None, "pending_guilds": [g1]},
    ]
    marked = []

    def rpc(fn, args):
        if fn == "lobble_unannounced":
            return plays
        if fn == "lobble_mark_announced":
            marked.extend(args["p_rows"])
            return len(args["p_rows"])
        raise AssertionError(fn)

    real_rpc, real_sleep = ld.supa.rpc, ld.time.sleep
    ld.supa.rpc, ld.time.sleep = rpc, (lambda s: None)
    try:
        discord = FakeDiscord({(g1, PLAY["discord_id"])})  # only p1's player, only in server 1
        posted = ld.run_results([(g1, "c1"), (g2, "c2")], discord, dry_run=False)
    finally:
        ld.supa.rpc, ld.time.sleep = real_rpc, real_sleep

    assert posted == 1 and discord.posts[0][0] == "c1"
    status = {(m["play_id"], m["guild_id"]): m["status"] for m in marked}
    assert status == {
        ("p1", g1): "posted", ("p1", g2): "not_member",
        ("p2", g1): "not_member", ("p3", g1): "not_member",
    }

    # Dry run: nothing posted, nothing marked.
    marked.clear()
    ld.supa.rpc, ld.time.sleep = rpc, (lambda s: None)
    try:
        discord = FakeDiscord({(g1, PLAY["discord_id"])})
        ld.run_results([(g1, "c1")], discord, dry_run=True)
    finally:
        ld.supa.rpc, ld.time.sleep = real_rpc, real_sleep
    assert discord.posts == [] and marked == []


def test_one_broken_server_does_not_stop_the_others():
    g1, g2 = "900000000000000001", "900000000000000002"
    marked = []

    def rpc(fn, args):
        if fn == "lobble_unannounced":
            return [{**PLAY, "play_id": "p1", "pending_guilds": [g1, g2]},
                    {**PLAY, "play_id": "p2", "pending_guilds": [g1, g2]}]
        marked.extend(args["p_rows"])
        return 1

    class Broken(FakeDiscord):
        def is_member(self, guild, user):
            if guild == g1:
                raise ld.BotAccessError("kicked")
            return True

    real_rpc, real_sleep = ld.supa.rpc, ld.time.sleep
    ld.supa.rpc, ld.time.sleep = rpc, (lambda s: None)
    try:
        broken = set()
        discord = Broken(set())
        posted = ld.run_results([(g1, "c1"), (g2, "c2")], discord, False, broken)
    finally:
        ld.supa.rpc, ld.time.sleep = real_rpc, real_sleep
    assert broken == {g1} and posted == 2
    assert {(m["play_id"], m["guild_id"]) for m in marked} == {("p1", g2), ("p2", g2)}  # g1 retried next run


def test_recap_skips_day_without_lobble():
    posts = []

    def rpc(fn, args):
        assert fn == "lobble_recap"
        return {"number": None, "players": 0, "top": [], "already_posted": False}

    class D:
        def post(self, channel, message):
            posts.append(message)
            return "1"

    real = (ld.supa.rpc, ld.supa.select)
    ld.supa.rpc, ld.supa.select = rpc, (lambda t, p: [{"number": 1}])
    try:
        ld.run_recap([("900000000000000001", "c1")], D(), dry_run=False)
    finally:
        ld.supa.rpc, ld.supa.select = real
    assert posts == []


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok", name)
    print("all ok")
