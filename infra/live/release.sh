#!/bin/bash
set -euo pipefail
stage=${1:?}
[[ $stage == mailqa || $stage == live ]]
cd /opt/belkhi-"$stage"
source /etc/belkhi-"$stage"/pilot.env
python3 infra/live/site.py "$stage"
bel-"$stage" up -d mail files moderation push
bel-"$stage" restart mail files moderation push
ver=$(date +%s%N)
dest=/srv/releases/$stage-$ver
cp -R app "$dest"
printf 'export const projectUrl=location.origin;\nexport const publicEmailSignupEnabled=true;\nexport const liveEnabled=true;\nexport const pilotEnabled=true;\nexport const publishableKey="%s";\n' "$SUPABASE_ANON_KEY" > "$dest/cloud.js"
if [[ $stage == mailqa ]]; then
  echo 'export const registrationTerms=true;' >> "$dest/cloud.js"
  sed 's@../../app/legal.css@legal.css@' docs/legal/registration.html > "$dest/legal.html"
fi
sed -i "s/belkhi-shell-release/belkhi-shell-$ver/" "$dest/sw.js"
sed -i "1i importScripts('./pilot-push-sw.js');" "$dest/sw.js"
chmod -R a+rX "$dest"
ln -s "$dest" /srv/belkhi-"$stage".next
mv -Tf /srv/belkhi-"$stage".next /srv/belkhi-"$stage"
cd /etc/caddy
cp Caddyfile Caddyfile.next
entry="import /etc/caddy/Belkhi-$stage"
if ! grep -Fxq "$entry" Caddyfile.next; then printf '\n%s\n' "$entry" >>Caddyfile.next; fi
caddy validate --config Caddyfile.next --adapter caddyfile
mv -f Caddyfile.next Caddyfile
systemctl reload caddy
