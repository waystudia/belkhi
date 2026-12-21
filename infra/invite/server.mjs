import {createServer} from 'node:http';
import {access, constants} from 'node:fs/promises';
import {redeem} from './invites.mjs';

const dir = process.env.INVITE_DIR || '/var/lib/belkhi-invites';
await access(dir,constants.W_OK | constants.R_OK);
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
const origin = new URL(process.env.SUPABASE_URL);
if (!secret || !['127.0.0.1','localhost','[::1]'].includes(origin.hostname)) throw Error('Local Auth connection required.');
const createUser = body => fetch(new URL('/auth/v1/admin/users',origin), {
  method:'POST', redirect:'error', signal:AbortSignal.timeout(9000),
  headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'},
  body:JSON.stringify(body)
});
let active=0;
createServer({requestTimeout:12000}, async (req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  function reply(status,result) {
    res.statusCode=status;
    res.end(JSON.stringify(result));
  }
  if (req.url!=='/belkhi-invite/redeem' || req.method!=='POST') return reply(404,{});
  if (req.headers['content-type']?.split(';')[0]!=='application/json') return reply(415,{});
  if (active>=8) return reply(429,{message:'Повторите через минуту.'});
  active++;
  try {
    let chunks=[],size=0;
    for await(const chunk of req) {
      size+=chunk.length;
      if (size>4096) return reply(413,{});
      chunks.push(chunk);
    }
    let input;
    try { input=JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch {return reply(400,{});}
    if (!input || typeof input!=='object') return reply(400,{});
    reply(201,await redeem(dir,input,createUser));
  } catch(error) {
    if (error.status) reply(error.status,{message:error.message});
    else reply(503,{message:'Регистрация прервана. Попробуйте войти или обратитесь к организатору.'});
  } finally {active--;}
}).listen(Number(process.env.PORT || 8784),'127.0.0.1');
