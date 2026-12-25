#!/bin/bash
set -euo pipefail
cd /opt/belkhi
source /etc/belkhi/pilot.env
# Only the pilot block belongs to this release. Keep all other sites.
stage=$(mktemp -d /etc/caddy/pilot.XXXXXXXX)
trap 'rm -f "$stage/Belkhi" "$stage/Caddyfile" "$stage/original"; rmdir "$stage"' EXIT
sed "s/PILOT_DOMAIN/$DOMAIN/" infra/pilot/Caddyfile >"$stage/Belkhi"
if test -f /etc/caddy/Belkhi; then
  cp /etc/caddy/Caddyfile "$stage/original"
  size=$(wc -c </etc/caddy/Belkhi)
  test "$size" -gt 0
  cmp -n "$size" /etc/caddy/Belkhi "$stage/original"
  tail -c "+$((size + 1))" "$stage/original" | cat "$stage/Belkhi" - >"$stage/Caddyfile"
else
  test ! -s /etc/caddy/Caddyfile || cmp /etc/caddy/Caddyfile /usr/share/caddy/Caddyfile
  cp "$stage/Belkhi" "$stage/Caddyfile"
fi
chmod 644 "$stage/Belkhi" "$stage/Caddyfile"
caddy validate --config "$stage/Caddyfile" --adapter caddyfile
sed -i 's/^Deno.serve(async/Deno.serve({hostname:"127.0.0.1",port:8783}, async/' supabase/functions/belkhi-moderation/index.ts
install -d -o 1000 -g 1000 -m 700 /var/lib/belkhi-invites
bel exec -T db psql -U postgres -q -v ON_ERROR_STOP=1 < infra/invite/identity.sql
bel up -d files moderation invite push
if test -f "$stage/original"; then cmp "$stage/original" /etc/caddy/Caddyfile; fi
mv "$stage/Caddyfile" /etc/caddy/Caddyfile
mv "$stage/Belkhi" /etc/caddy/Belkhi
systemctl reload caddy
mkdir -p /srv/releases
ver=$(date +%s)
dest=/srv/releases/$ver
cp -R app "$dest"
printf 'export const projectUrl=location.origin;\nexport const publicEmailSignupEnabled=false;\nexport const pilotEnabled=true;\nexport const publishableKey="%s";\n' "$SUPABASE_ANON_KEY" > "$dest/cloud.js"
sed -i "s/belkhi-shell-release/belkhi-shell-$ver/" "$dest/sw.js"
sed -i "1i importScripts('./pilot-push-sw.js');" "$dest/sw.js"
chmod -R a+rX "$dest"
ln -s "$dest" /srv/belkhi.next
mv -Tf /srv/belkhi.next /srv/belkhi
