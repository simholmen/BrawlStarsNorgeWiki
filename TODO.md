# Ideas for later

Written down 7 December 2026. Not started.

1. **Lobble questions from the in-game stats:** use the stats now shown in Ranked Stats (kills, damage and so on) as new questions.
2. **Discord server for adding people:** people could add players just by typing there. Not decided yet.
3. **Add the bot from the website:** let people set up the bot on their own Discord server from the site.
4. **Badges for the ranked snapshots.**
5. **Clubs / active communities:** do something with them. Open idea.

## Lobble, Gjett brawleren: if it's still too hard

Added 22 December 2026. The first hint (mode) now shows from the start, the order is mode, class,
rarity, map, and brawlers that don't fit are greyed out. If the round still scores clearly lowest:

6. **Feedback on every wrong guess:** besides class match (already sent as `class_match`), show
   rarity higher/lower and release year higher/lower, so each guess teaches something.
7. **Pick more recognizable brawlers:** favour brawlers that more of the followed players have
   played (`brawler_player_counts` in `rankedstats/lobble_generate.py`), so obscure picks are rare.
