#!/bin/bash
set -euo pipefail
cd /opt/belkhi
for mod in files push; do
  docker run --rm -w /app -v "$PWD/infra/$mod":/app node:22-bookworm-slim npm ci --omit=dev --ignore-scripts --no-audit
done
if ! test -s /etc/belkhi/push.env; then
  (umask 077; docker run --rm -w /app -v "$PWD/infra/push":/app:ro node:22-bookworm-slim node generate.mjs > /etc/belkhi/push.env.new; mv /etc/belkhi/push.env.new /etc/belkhi/push.env)
fi
