#!/bin/bash
set -euo pipefail
umask 077
cd /opt/belkhi
exec 8>/run/belkhi-backup.lock
flock -n 8
temp=$(mktemp -d)
trap 'rm -rf -- "$temp"' EXIT
bel exec -T db pg_dump -U postgres -Fc postgres >"$temp/pilot.dump"
bel exec -T db pg_restore -l <"$temp/pilot.dump" >/dev/null
tar -c -C "$temp" pilot.dump -C / etc/belkhi var/lib/belkhi-invites | age -r "$(cat /etc/belkhi/backup.pub)" -o "$temp/backup.age"
python3 infra/pilot/archive.py "$temp/backup.age" > "$temp/receipt"
install -m 600 "$temp/backup.age" /var/backups/belkhi-last.age
install -m 600 "$temp/receipt" /var/backups/belkhi-last.receipt
cat "$temp/receipt"
