import {createServer} from 'node:http';
import {S3Client, PutObjectCommand, GetObjectCommand} from '@aws-sdk/client-s3';
import {files, failure, encryptedBlobs} from './files.mjs';

const env = name => {
  const value = process.env[name];
  if (!value) throw Error('Missing ' + name);
  return value;
};
const base = new URL(env('SUPABASE_URL'));
const endpoint = new URL(env('S3_ENDPOINT'));
if (endpoint.protocol !== 'https:' ||
    (base.protocol !== 'https:' && !['127.0.0.1','localhost','[::1]'].includes(base.hostname)))
  throw Error('HTTPS required for non-local storage and API endpoints');
const anon = env('SUPABASE_ANON_KEY');
const service = env('SUPABASE_SERVICE_ROLE_KEY');
const bucket = env('S3_BUCKET');
const s3 = new S3Client({
  region:env('S3_REGION'), endpoint:endpoint.href, forcePathStyle:true,
  requestChecksumCalculation:'WHEN_REQUIRED', responseChecksumValidation:'WHEN_REQUIRED', maxAttempts:2,
  credentials:{accessKeyId:env('S3_ACCESS_KEY_ID'), secretAccessKey:env('S3_SECRET_ACCESS_KEY')}
});

async function request(name, body, token, apikey) {
  const response = await fetch(new URL('/rest/v1/rpc/' + name, base), {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(6000),
    headers:{apikey,Authorization:'Bearer ' + token,'Content-Type':'application/json'},
    body:JSON.stringify(body)
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw failure([401,403].includes(response.status) ? response.status : 502);
  }
  return response.status === 204 ? null : response.json();
}

const serviceFiles = files({
  rpc:(name,args,token)=>request(name,args,token,anon),
  worker:(op,args={})=>request('belkhi_file_worker',{op,args},service,service),
  blobs:encryptedBlobs({
    async put(Key, Body) {
      await s3.send(new PutObjectCommand({Bucket:bucket,Key:(process.env.S3_PREFIX || '')+Key,Body,ContentType:'application/octet-stream'}),
        {abortSignal:AbortSignal.timeout(9000)});
    },
    async get(Key) {
      const result = await s3.send(new GetObjectCommand({Bucket:bucket,Key:(process.env.S3_PREFIX || '')+Key}),{abortSignal:AbortSignal.timeout(6000)});
      if (!result.ContentLength || result.ContentLength > 5505052) {
        result.Body?.destroy();
        throw failure(502);
      }
      return result.Body.transformToByteArray();
    }
  }, Buffer.from(env('FILES_ENCRYPTION_KEY'), 'base64'))
});

async function parse(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw failure(415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8 * 1024 * 1024) throw failure(413);
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {}
  throw failure(400);
}

const routes = new Map([
  ['/belkhi-files/read', serviceFiles.document],
  ['/belkhi-files/personal', serviceFiles.personal]
]);
let active = 0;
const server = createServer({requestTimeout:30000}, async (req,res) => {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options','nosniff');
  active++;
  try {
    if (req.method === 'GET' && req.url === '/belkhi-files/health') return res.end('{"ok":true}');
    if (req.method !== 'POST' || !routes.has(req.url)) throw failure(404);
    if (active > 6) throw failure(503);
    const header = req.headers.authorization;
    if (!header || !/^Bearer [\w.-]+$/.test(header)) throw failure(401);
    const body = await parse(req);
    const result = await routes.get(req.url)(header.slice(7),body);
    res.end(JSON.stringify(result));
  } catch (error) {
    res.statusCode = error.status || 502;
    res.end(JSON.stringify({message:res.statusCode === 403 ? 'Нет доступа к файлу.' : 'Файл недоступен.'}));
  } finally { active--; }
});
server.listen(Number(process.env.PORT || 8782),'127.0.0.1');

async function pump() {
  let delay = 5000;
  try {
    if (await serviceFiles.mirrorOne()) delay = 100;
  } catch {
    console.error('S3 mirror failed. Will retry.');
  }
  setTimeout(pump, delay).unref();
}
pump();
