"""Generate isolated Compose and management scripts from the shared installation."""
from pathlib import Path
import re,sys
stage=sys.argv[1]
if stage not in ('live','mailqa'): raise SystemExit(2)
root=Path('/opt/belkhi-'+stage)
dest=root/'infra/live'
offset=100 if stage=='live' else 200
cfg='/etc/belkhi-'+stage
command='bel-'+stage
# Keep the original paths on legacy hosts and in the mail test environment.
storage=Path(cfg)/'s3.env'
dukalab=stage=='live' and storage.exists() and 'S3_PREFIX=stroybolh/files/' in storage.read_text().splitlines()
files_prefix='stroybolh/files/' if dukalab else stage+'/'
backup_prefix='stroybolh/backups/database/' if dukalab else stage+'/private-backup/'
def adjust(text):
    text=text.replace('/opt/belkhi',str(root)).replace('/etc/belkhi',cfg).replace('/usr/local/bin/bel','/usr/local/bin/'+command)
    text=re.sub(r'\bbel (?=up |exec )',command+' ',text)
    for port in (9999,3000,8000,8782,8783,8784,8785):
        text=text.replace('127.0.0.1:'+str(port),'127.0.0.1:'+str(port+offset))
    return text
for f in ['bootstrap.sh','modules.sh','migrate.sh','compose.yaml','archive.py','backup.sh','belkhi-backup.service','belkhi-backup.timer']:
    data=adjust((root/'infra/pilot'/f).read_text())
    if f=='compose.yaml':
        data=data.replace('name: belkhi','name: belkhi-'+stage)
        data=data.replace('      GOTRUE_DISABLE_SIGNUP: "true"', '''      GOTRUE_DISABLE_SIGNUP: "true"
      GOTRUE_MAILER_OTP_EXP: "600"
      GOTRUE_MAILER_OTP_LENGTH: "6"''')
        data=data[:data.index('  invite:')]+data[data.index('  push:'):]
        data=data.replace('      FILES_ENCRYPTION_KEY:',f'      PORT: "{8782+offset}"\n      S3_PREFIX: {files_prefix}\n      FILES_ENCRYPTION_KEY:')
        data=data.replace('      VAPID_SUBJECT:',f'      PORT: "{8785+offset}"\n      VAPID_SUBJECT:')
        data=data.replace('  push:', '''  mail:
    image: node:22-bookworm-slim
    network_mode: host
    restart: unless-stopped
    user: node
    volumes:
      - ../live:/app:ro
    working_dir: /app
    env_file: '''+cfg+'''/mail.env
    environment:
      PORT: "'''+str(8784+offset)+'''"
      SUPABASE_URL: http://127.0.0.1:'''+str(8000+offset)+'''
      SUPABASE_SERVICE_ROLE_KEY: ${SUPABASE_SERVICE_ROLE_KEY}
      DOMAIN: ${DOMAIN}
    command: ["node", "server.mjs"]
  push:''')
        if stage=='mailqa':
            data=data.replace('      - ../live:/app:ro','      - ../live:/app:ro\n      - /var/lib/belkhi-mailqa:/qa').replace('      DOMAIN: ${DOMAIN}','      DOMAIN: ${DOMAIN}\n      LOCAL_MAIL_TEST: "1"')
    if f=='modules.sh': data=data.replace('files push;', 'files push live;')
    if f=='bootstrap.sh': data=data.replace('/infra/pilot','/infra/live')
    if 'backup' in f:
        data=data.replace(' var/lib/belkhi-invites','').replace('etc/belkhi |','etc/belkhi-'+stage+' |').replace('infra/pilot','infra/live').replace('belkhi-backup','belkhi-'+stage+'-backup').replace('belkhi-last','belkhi-'+stage+'-last')
    if f=='archive.py':data=data.replace("key='private-backup/","key='"+backup_prefix)
    (dest/f).write_text(data)
src=root/'supabase/functions/belkhi-moderation/index.ts'
src.write_text(src.read_text().replace('Deno.serve(async', 'Deno.serve({hostname:"127.0.0.1",port:'+str(8783+offset)+'}, async'))
