#!/bin/bash
set -euo pipefail
cd /opt/belkhi
sql(){ bel exec -T db psql -U postgres -Xq -v ON_ERROR_STOP=1 "$@"; }
for f in supabase/migrations/*.sql; do
 name=$(basename "$f")
 [[ "$name" =~ ^[0-9]+_[a-z0-9_]+\.sql$ ]] || exit 1
 if [[ $(sql -Atc "select 1 from belkhi_ops.migrations where name='$name'") == 1 ]]; then continue; fi
 echo "$name"
 (echo 'BEGIN;';sed -E '/^(begin|commit);[[:space:]]*$/Id' "$f" ;echo;echo "INSERT INTO belkhi_ops.migrations(name) values ('$name'); COMMIT;")|sql
done
sql -c "NOTIFY pgrst,'reload schema'"
