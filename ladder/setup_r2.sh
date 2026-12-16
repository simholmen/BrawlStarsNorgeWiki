#!/usr/bin/env bash
# Connect this machine to the Cloudflare R2 bucket for backups. Run once, as root, in a terminal.
# The keys are typed in here, not shown, and only saved in rclone's own settings file.

set -euo pipefail

BUCKET="bsnorge-backup"

echo "From Cloudflare: R2 > Manage API tokens, after creating the token."
read -rp "S3 endpoint (https://....r2.cloudflarestorage.com): " endpoint
read -rsp "Access Key ID (not shown while you paste): " key_id; echo
read -rsp "Secret Access Key (not shown while you paste): " secret; echo

# Some pages show the endpoint with the bucket name at the end; rclone wants it without.
endpoint="$(sed -E 's#^(https://[^/]+).*#\1#' <<<"${endpoint// /}")"
if ! [[ "$endpoint" =~ ^https://[0-9a-z.]+\.r2\.cloudflarestorage\.com$ ]]; then
    echo "That doesn't look like an R2 endpoint. Nothing was saved."
    exit 1
fi

config="$(rclone config file | tail -n 1)"
mkdir -p "$(dirname "$config")"
touch "$config"
chmod 600 "$config"
# no_head: after an upload, Ubuntu's rclone (1.60) makes a check that R2 answers with "501 Not
# Implemented", though the file is saved. backup.sh compares checksums instead.
# Replace an earlier [r2] section, keep everything else.
rest="$(awk '/^\[/ { skip = ($0 == "[r2]") } !skip' "$config")"
{
    [ -z "$rest" ] || printf '%s\n\n' "$rest"
    printf '[r2]\ntype = s3\nprovider = Cloudflare\naccess_key_id = %s\nsecret_access_key = %s\nendpoint = %s\nacl = private\nno_check_bucket = true\nno_head = true\n' \
        "${key_id// /}" "${secret// /}" "$endpoint"
} >"$config"

echo "Testing..."
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
probe="connection-test-$(date +%s).txt"
echo ok >"$work/$probe"
if rclone copy "$work" "r2:$BUCKET/" && [ "$(rclone cat "r2:$BUCKET/$probe")" = "ok" ] && rclone deletefile "r2:$BUCKET/$probe"; then
    echo "It works: this machine can save to, read from and delete in $BUCKET."
else
    echo "It didn't work. Check the bucket name ($BUCKET), the keys, and that the token has Object Read & Write."
    exit 1
fi
