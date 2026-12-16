#!/usr/bin/env bash
# Nightly backup of the ladder database and the raw game files. Run by cron as root.
#
#   ladder/backup.sh
#
# Keeps 3 days on this machine. With Cloudflare R2 set up (ladder/setup_r2.sh) it also copies to the
# bucket: daily/ (14 days), monthly/ (about 6 months, made on the 1st) and raw/ (never deleted).

set -euo pipefail

DATABASE="${LADDER_DB:-ladder}"
BACKUP_DIR="${LADDER_BACKUP_DIR:-/var/backups/ladder}"
RAW_DIR="${LADDER_RAW_DIR:-/var/lib/ladder/raw}"
REMOTE="${LADDER_REMOTE:-r2:bsnorge-backup}"
TODAY="$(date -u +%F)"
FILE="$BACKUP_DIR/ladder-$TODAY.dump"

log() { echo "$(date -u '+%Y-%m-%d %H:%M:%S') $*"; }

umask 077
mkdir -p "$BACKUP_DIR"
pg_dump --format=custom --file="$FILE.tmp" "$DATABASE"
pg_restore --list "$FILE.tmp" >/dev/null  # readable from start to end of its contents list
mv "$FILE.tmp" "$FILE"
find "$BACKUP_DIR" -name 'ladder-*.dump' -mtime +3 -delete
log "Saved $FILE ($(du -h "$FILE" | cut -f1))"

if ! rclone listremotes 2>/dev/null | grep -qx "${REMOTE%%:*}:"; then
    log "WARN: R2 is not set up, so this backup is only on this machine (run ladder/setup_r2.sh)"
    exit 0
fi

# Copy a folder or file, then compare checksums; a difference stops the script.
save() { rclone copy "$1" "$2" "${@:3}" && rclone check "$1" "$2" --one-way --quiet "${@:3}"; }

NAME="$(basename "$FILE")"
save "$BACKUP_DIR" "$REMOTE/daily/" --include "$NAME"
if [ "$(date -u +%d)" = "01" ]; then save "$BACKUP_DIR" "$REMOTE/monthly/" --include "$NAME"; fi
if [ -d "$RAW_DIR" ]; then save "$RAW_DIR" "$REMOTE/raw/"; fi
# Only after a successful copy, so old backups are never removed without a new one in place.
rclone delete --min-age 14d "$REMOTE/daily/"
if rclone lsf "$REMOTE/monthly/" 2>/dev/null | grep -q .; then rclone delete --min-age 190d "$REMOTE/monthly/"; fi
log "Copied to $REMOTE"
