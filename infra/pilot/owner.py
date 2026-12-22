"""One private pilot owner. Use only on the new installation."""
from urllib.request import Request,urlopen
import json,secrets,os
os.umask(0o077)
config=dict(line.strip().split('=',1) for line in open('/etc/belkhi/pilot.env'))
account=dict(email='owner_'+secrets.token_hex(6)+'@pilot.invalid',password=secrets.token_urlsafe(27)+'7Aa!')
with open('/root/belkhi-qa/owner.json','x') as out:
    json.dump(account,out)
payload=dict(**account,app_metadata={'belkhi_role':'owner'},user_metadata={'display_name':'Администратор Строй Болх'},email_confirm=True)
req=Request('http://127.0.0.1:8000/auth/v1/admin/users',data=json.dumps(payload).encode(),
    headers={'Authorization':'Bearer '+config['SUPABASE_SERVICE_ROLE_KEY'],'Content-Type':'application/json'})
with urlopen(req, timeout=10) as res:
    assert json.load(res)['app_metadata']['belkhi_role']=='owner'
print('Pilot owner created')
