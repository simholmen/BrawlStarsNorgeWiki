# Ladder

Saves every trophy game for everyone on Topplister. The plan, and why things are the way they are:
`plans/ladder.md`.

Runs on the droplet, with its own Postgres database there (not Supabase). Players and daily trophy
counts are copied from Supabase once an hour.

## Files

- `collect.py` – fetches all battlelogs and saves new games. Takes 10-20 seconds.
- `parse.py` – turns a battlelog entry into a row. No network or database. Tests: `test_parse.py`.
- `migrations/` and `migrate.py` – the database tables. Never edit a file that has been applied; add
  a new one and run `python3 ladder/migrate.py`.
- `page_data.py` – makes the files the page (`docs/ladder/`, `/ladder/`) reads. The files are public, so
  they only say which day a game was played, never the time.
- `backup.sh` – nightly backup. `setup_r2.sh` connects the droplet to Cloudflare R2, once.
- `db.py` – the database connection.

## Which games count

Games without trophies (free play, Mega Pig, events) can have the same type as ladder games. Each
row has a `kind`: `trophy`, `zero` (a trophy game worth 0) or `none`. **Always leave out
`kind = 'none'` when showing ladder numbers.** The rule is `classify_ladder_games` in
`migrations/001_init.sql`.

## On the droplet

- Database `ladder`, only reachable from the droplet. `root` owns it, `wiki` can only read. No
  passwords: Postgres trusts the Linux user.
- Settings: `/etc/postgresql/16/main/conf.d/bsnorge.conf`
- Raw games: `/var/lib/ladder/raw/<day>.jsonl.gz`
- Backups: `/var/backups/ladder/` (3 days), and the R2 bucket `bsnorge-backup`

Cron (root, UTC):

```cron
14,29,44,59 * * * * cd /root/BrawlStarsNorgeWiki && /usr/bin/python3 ladder/collect.py >> /var/log/ladder-collect.log 2>&1
50 4 * * * /root/BrawlStarsNorgeWiki/ladder/backup.sh >> /var/log/ladder-backup.log 2>&1
```

Cron (wiki, UTC), a minute after each `collect.py`, in the site clone:

```cron
0,15,30,45 * * * * cd /srv/bsnorge-wiki && nice /usr/bin/python3 ladder/page_data.py >> ladder/page_data.log 2>&1
```

How the last runs went (`possible_gaps` should be 0, otherwise games may have been lost):

```bash
psql -d ladder -c "select * from ladder_runs order by id desc limit 10"
```

## Setting it up on a new machine

```bash
apt install postgresql python3-psycopg rclone
sudo -u postgres createuser root; sudo -u postgres createuser wiki; sudo -u postgres createdb -O root ladder
python3 ladder/migrate.py
```

To restore a backup, create the empty database as above, but run this instead of `migrate.py`:

```bash
pg_restore -d ladder --no-owner ladder-<day>.dump
```
