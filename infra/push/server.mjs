import {createServer} from 'node:http';
import {setVapidDetails, sendNotification} from 'web-push';
import {fail, pushService} from './push.mjs';

const env = name => {
  if (!process.env[name]) throw Error('Missing ' + name);
  return process.env[name];
};
const base = new URL(env('SUPABASE_URL'));
if (base.hostname !== '127.0.0.1') throw Error('Pilot gateway must be local');
const anon = env('SUPABASE_ANON_KEY'), service = env('SUPABASE_SERVICE_ROLE_KEY');
const publicKey = env('VAPID_PUBLIC_KEY');
setVapidDetails(env('VAPID_SUBJECT'), publicKey, env('VAPID_PRIVATE_KEY'));

async function request(path, token, body) {
  const res = await fetch(new URL(path, base), {
    method:body ? 'POST' : 'GET', redirect:'error', signal:AbortSignal.timeout(6000),
    headers:{apikey:body ? service : anon, Authorization:'Bearer ' + token, 'Content-Type':'application/json'},
    body:body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw fail([401,403,422].includes(res.status) ? 403 : res.status === 400 ? 400 : 502);
  }
  return res.json();
}
const push = pushService({
  key:Buffer.from(env('PUSH_STORAGE_KEY'), 'base64url'),
  rpc:(op,args) => request('/rest/v1/rpc/belkhi_push_worker', service, {op,args}),
  send:sendNotification
});

createServer({requestTimeout:10000}, async (req, res) => {
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  try {
    const match = /^\/belkhi-push\/(key|subscribe|unsubscribe|status)$/.exec(req.url);
    if (!match || req.method !== 'POST') throw fail(404);
    const bearer = /^Bearer ([a-z0-9._-]+)$/i.exec(req.headers.authorization || '');
    if (!bearer) throw fail(401);
    if (!req.headers['content-type']?.startsWith('application/json')) throw fail(415);
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      if ((size += chunk.length) > 4096) throw fail(413);
      chunks.push(chunk);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { throw fail(400); }
    const {id} = await request('/auth/v1/user', bearer[1]);
    if (!id) throw fail(403);
    const op = match[1];
    if (op === 'key') return res.end(JSON.stringify({publicKey}));
    const subscribed = await push.manage(id, op, body);
    res.end(JSON.stringify({subscribed}));
  } catch (e) {
    res.statusCode = e.status || 502;
    res.end('{}');
  }
}).listen(Number(process.env.PORT || 8785), '127.0.0.1');

async function work() {
  let delay = 5000;
  try { if (await push.deliverOne()) delay = 150; }
  catch { console.warn('Push queue unavailable'); }
  setTimeout(work, delay);
}
void work();
