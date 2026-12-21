import {mkdir} from 'node:fs/promises';
import {create} from './invites.mjs';

const count = Number(process.argv[2] || 1);
const dir = process.env.INVITE_DIR || '/var/lib/belkhi-invites';
const domain = process.env.DOMAIN;
if (!Number.isInteger(count) || count<1 || count>100 || !domain || !/^[a-zA-Z0-9.-]+$/.test(domain))
  throw Error('Set DOMAIN and pass a count from 1 to 100.');
await mkdir(dir,{recursive:true,mode:0o700});
for(let i=0;i<count;i++) console.log('https://' + domain + '/#login?invite=' + await create(dir));
