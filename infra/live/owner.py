"""One-time owner bootstrap before exposing registration. No password is retained."""
import sys,json,secrets,urllib.request as u
stage=sys.argv[1]
assert stage in ('mailqa','live')
email=sys.stdin.read().strip().lower()
assert '@' in email and (stage=='live' or email.endswith('@example.invalid'))
env=dict(line.strip().split('=',1) for line in open('/etc/belkhi-'+stage+'/pilot.env'))
port=10199 if stage=='mailqa' else 10099
url='http://127.0.0.1:'+str(port)+'/admin/users'
headers={'Authorization':'Bearer '+env['SUPABASE_SERVICE_ROLE_KEY'],'Content-Type':'application/json'}
if json.load(u.urlopen(u.Request(url,headers=headers)))['users'] and stage=='live':sys.exit('Owner bootstrap requires an empty database.')
payload=dict(email=email,password=secrets.token_urlsafe(34)+'!aA7',email_confirm=True,
    app_metadata={'belkhi_role':'owner'},user_metadata={'display_name':'Администратор Строй Болх'})
with u.urlopen(u.Request(url,data=json.dumps(payload).encode(),headers=headers)) as r:
 result=json.load(r)
 assert result['app_metadata']['belkhi_role']=='owner' and result['email']==email
print('Owner reserved. Set a password through the verified mailbox.')
