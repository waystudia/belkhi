from pathlib import Path
import sys,re
stage=sys.argv[1]
assert stage in ('live','mailqa')
qa=stage=='mailqa'
path=Path('/opt/belkhi-'+stage)
domain=next(l.split('=',1)[1] for l in Path('/etc/belkhi-'+stage+'/pilot.env').read_text().splitlines() if l.startswith('DOMAIN='))
if qa:assert domain=='127.0.0.1:8201'
else:assert re.fullmatch('[a-z0-9.-]+',domain)
text=(path/'infra/pilot/Caddyfile').read_text().replace('(api)','(api_'+stage+')').replace('import api','import api_'+stage)
for port in (9999,3000,8000,8782,8783,8784,8785):
 text=text.replace('127.0.0.1:'+str(port),'127.0.0.1:'+str(port+(200 if qa else 100)))
# Until the owner registers the domain the working stack is loopback-only.
local_port=8201 if qa else 8101 if domain=='pending.belkhi.invalid' else None
site=f'http://127.0.0.1:{local_port} {{\n bind 127.0.0.1' if local_port else domain+' {'
text=text.replace('PILOT_DOMAIN {',site).replace(' handle /belkhi-invite/redeem {',' handle /belkhi-mail/* {\n  request_body {\n   max_size 2KB\n  }')
text=text.replace('reverse_proxy 127.0.0.1:'+('8984' if qa else '8884'),'reverse_proxy 127.0.0.1:'+('8984' if qa else '8884')+' {\n   header_up X-Real-IP {remote_host}\n  }')
text=text.replace('root * /srv/belkhi','root * /srv/belkhi-'+stage)
Path('/etc/caddy/Belkhi-'+stage).write_text(text)
