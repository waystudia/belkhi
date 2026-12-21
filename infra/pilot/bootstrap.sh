#!/bin/bash
set -euo pipefail
cd /opt/belkhi/infra/pilot
umask 077
if ! test -s /etc/belkhi/pilot.env; then
python3 - "$1" > /etc/belkhi/pilot.env <<'PY'
import os,secrets,base64,json,time,sys,hmac
print('DOMAIN='+sys.argv[1])
for field in ['DB_PASS','AUTH_PASS','REST_PASS','JWT_SECRET']:
 secret=secrets.token_hex(40)
 print(field+'='+secret)
def enc(data):return base64.urlsafe_b64encode(data).rstrip(b'=')
for role in ['anon','service_role']:
 token=b'.'.join(enc(json.dumps(p).encode()) for p in [{'alg':'HS256','typ':'JWT'},{'role':role,'iss':'supabase','iat':int(time.time()),'exp':int(time.time())+31536000}])
 print('SUPABASE_'+role.upper()+'_KEY='+(token+b'.'+enc(hmac.digest(secret.encode(),token,'sha256'))).decode())
print('FILES_ENCRYPTION_KEY='+base64.b64encode(secrets.token_bytes(32)).decode())
PY
fi
source /etc/belkhi/pilot.env
cat >/usr/local/bin/bel <<'EOF'
#!/bin/sh
exec docker compose --env-file /etc/belkhi/pilot.env -f /opt/belkhi/infra/pilot/compose.yaml "$@"
EOF
chmod 700 /usr/local/bin/bel
bel up -d --wait db
if ! bel exec -T db psql -U postgres -Atc "select 1 from pg_roles where rolname='authenticator'"|grep -q 1; then
bel exec -T db psql -U postgres -v ON_ERROR_STOP=1 -1 <<EOF
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator login noinherit password '$REST_PASS';
grant anon, authenticated, service_role to authenticator;
create role supabase_auth_admin login noinherit createrole password '$AUTH_PASS';
create schema auth authorization supabase_auth_admin;
alter role supabase_auth_admin set search_path=auth;
grant usage on schema auth to anon,authenticated,service_role;
create function auth.jwt() returns jsonb language sql stable as 'select nullif(current_setting(''request.jwt.claims'',true),'''')::jsonb';
create function auth.uid() returns uuid language sql stable as 'select (auth.jwt()->>''sub'')::uuid';
alter function auth.uid() owner to supabase_auth_admin;
alter function auth.jwt() owner to supabase_auth_admin;
create schema belkhi_ops;
create table belkhi_ops.migrations(name text primary key, applied timestamptz default now());
EOF
fi
bel up -d auth rest
for i in {1..40}; do if curl -sf http://127.0.0.1:9999/health; then exit 0; fi; sleep 1; done
exit 1
