#!/bin/bash
set -euo pipefail
cd /opt/belkhi
source /etc/belkhi/pilot.env
sed "s/PILOT_DOMAIN/$DOMAIN/" infra/pilot/Caddyfile >/etc/caddy/Belkhi
caddy validate --config /etc/caddy/Belkhi --adapter caddyfile
sed -i 's/^Deno.serve(async/Deno.serve({hostname:"127.0.0.1",port:8783}, async/' supabase/functions/belkhi-moderation/index.ts
install -d -o 1000 -g 1000 -m 700 /var/lib/belkhi-invites
bel exec -T db psql -U postgres -q -v ON_ERROR_STOP=1 < infra/invite/identity.sql
bel up -d files moderation invite push
install -m 644 /etc/caddy/Belkhi /etc/caddy/Caddyfile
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
