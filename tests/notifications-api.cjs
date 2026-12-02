const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 let auth=true,calls=[],answer=[];
 globalThis.__belkhiNotificationTest={currentAuth:()=>auth?{user:{id:'fixture'}}:null,api:async(path,options)=>{calls.push({path,options});return answer;}};
 const source=fs.readFileSync('app/notifications-api.js','utf8').replace("import {api, currentAuth} from './auth.js';","const {api,currentAuth}=globalThis.__belkhiNotificationTest;");
 const module=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 auth=false;
 assert.deepEqual(await module.listNotifications(),[]);assert.equal(await module.unreadNotificationCount(),0);
 await module.markNotificationRead('bad');await module.markAllNotificationsRead();assert.equal(calls.length,0);
 auth=true;answer=[{id:'fixture'}];assert.deepEqual(await module.listNotifications(),answer);
 let url=new URL(calls.pop().path,'https://test.invalid');
 assert.equal(url.searchParams.get('limit'),'30');assert.equal(url.searchParams.get('order'),'created_at.desc,id.desc');
 assert.ok(!url.searchParams.get('select').includes('recipient_id'));assert.ok(!url.searchParams.get('select').includes('event_key'));
 const id='b3e10000-0000-4000-8000-000000000001',created_at='2026-12-02T18:22:11.123456+00:00';
 await module.listNotifications({limit:1000,before:{id,created_at}});
 url=new URL(calls.pop().path,'https://test.invalid');assert.equal(url.searchParams.get('limit'),'100');
 assert.equal(url.searchParams.get('or'),`(created_at.lt.${created_at},and(created_at.eq.${created_at},id.lt.${id}))`);
 await assert.rejects(()=>module.listNotifications({before:{id:'bad',created_at}}));
 await assert.rejects(()=>module.listNotifications({before:{id,created_at:'bad)'}}));
 for(const value of [0,5,'12']){answer=value;assert.equal(await module.unreadNotificationCount(),Number(value));}
 answer='bad';assert.equal(await module.unreadNotificationCount(),0);
 await module.markNotificationRead(id);let call=calls.pop();assert.equal(call.options.method,'PATCH');assert.ok(call.path.includes('id=eq.'+id));assert.ok(call.path.includes('read_at=is.null'));assert.deepEqual(Object.keys(call.options.body),['read_at']);
 await assert.rejects(()=>module.markNotificationRead('bad'));
 await module.markAllNotificationsRead();call=calls.pop();assert.equal(call.path,'/rest/v1/belkhi_notifications?read_at=is.null');assert.deepEqual(Object.keys(call.options.body),['read_at']);
 delete globalThis.__belkhiNotificationTest;
 console.log('PASS notifications adapter: guest isolation, projection, bounded pagination with microsecond cursor, exact count RPC, own mark-read PATCH only');
})().catch(error=>{console.error(error);process.exit(1)});
