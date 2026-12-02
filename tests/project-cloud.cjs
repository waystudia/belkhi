const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
if (!vm.SourceTextModule) {
  const child = require('node:child_process').spawnSync(process.execPath, ['--experimental-vm-modules', __filename], {
    stdio:'inherit',env:{...process.env,NODE_NO_WARNINGS:'1'}
  });process.exit(child.status ?? 1);
}
const winner='d4100000-0000-4000-8000-000000000002',owner='d4100000-0000-4000-8000-000000000001';
const tid='d4200000-0000-4000-8000-000000000001';
const plan=[{id:'stage',name:'Фундамент',tasks:[{id:'task',name:'Бетон',type:'Количество',target:100,count:40,unit:'м³',done:false}]}];
const log=[{at:1796227200000,text:'Бетон · +40 м³',photo:null}];
const clone=value=>JSON.parse(JSON.stringify(value));
(async()=>{
 let auth={user:{id:winner}},response=[],networkError,afterRequest;
 const calls=[];
 const context=vm.createContext({TextEncoder});
 const stub=new vm.SyntheticModule(['api','currentAuth'],function(){
  this.setExport('currentAuth',()=>auth);
  this.setExport('api',async(url,options)=>{calls.push({url,options});if(networkError)throw networkError;if(afterRequest)afterRequest();return clone(response);});
 },{context});
 const module=new vm.SourceTextModule(fs.readFileSync(path.resolve(__dirname,'../app/project-cloud.js'),'utf8'),{context});
 await module.link(specifier=>{assert.equal(specifier,'./auth.js');return stub;});await module.evaluate();
 const {loadProjectProgress,saveProjectProgress}=module.namespace;
 const fixture={tender_id:tid,plan,log,revision:1,updated_by:winner,updated_at:'2026-12-02T18:00:00Z'};
 response=[fixture];
 assert.equal((await loadProjectProgress())[0].revision,1);
 assert.equal(calls.at(-1).url,'/rest/v1/belkhi_project_progress?select=tender_id,plan,log,revision,updated_at,updated_by');
 let saved=await saveProjectProgress({id:tid,winner,plan,log,updated_by:owner,revision:undefined,bids:[{private:'never sent'}],customer:{email:'never sent'}});
 assert.equal(saved.revision,1);
 let call=calls.at(-1);
 assert.equal(call.url,'/rest/v1/belkhi_project_progress');assert.equal(call.options.method,'POST');
 assert.equal(call.options.representation,true);assert.ok(!call.options.merge,'no unconditional upsert');
 assert.deepEqual(Object.keys(call.options.body).sort(),['log','plan','tender_id']);
 assert.deepEqual(Object.keys(clone(saved)).sort(),['log','plan','revision']);
 response=[{...fixture,revision:'2'}];
 saved=await saveProjectProgress({id:tid,winner,plan,log,projectRevision:1});
 assert.equal(saved.revision,2);call=calls.at(-1);
 assert.equal(call.url,'/rest/v1/belkhi_project_progress?tender_id=eq.'+tid+'&revision=eq.1');
 assert.equal(call.options.method,'PATCH');assert.deepEqual(Object.keys(call.options.body).sort(),['log','plan']);
 response=[];
 await assert.rejects(saveProjectProgress({id:tid,winner,plan,log,projectRevision:1}),error=>error.status===409&&/другом устройстве/.test(error.message));
 networkError=Object.assign(new Error('duplicate'),{status:409,code:'23505'});
 await assert.rejects(saveProjectProgress({id:tid,winner,plan,log}),error=>error.status===409&&/План объекта/.test(error.message));
 networkError=undefined;
 const count=calls.length;
 const invalid=[
  {id:'demo-object',winner,plan,log}, {id:tid,winner:owner,plan,log},
  {id:tid,winner,plan,log,projectRevision:0}, {id:tid,winner,plan,log,revision:1.5},
  {id:tid,winner,plan:[...plan,...plan],log},
  {id:tid,winner,plan:[{...plan[0],profile:{name:'not-progress'}}],log},
  {id:tid,winner,plan:[{...plan[0],tasks:[{...plan[0].tasks[0],count:101}]}],log},
  {id:tid,winner,plan,log:[{at:1,text:'Unsafe report',photo:'data:text/html;base64,PHNjcmlwdD4='}]},
  {id:tid,winner,plan,log:[{at:1,text:'Unsupported',contacts:{email:'never sent'}}]}
 ];
 for(const value of invalid)await assert.rejects(saveProjectProgress(value),error=>[400,403].includes(error.status));
 const photo='data:image/jpeg;base64,'+Buffer.alloc(5*1024*1024,1).toString('base64');
 await assert.rejects(saveProjectProgress({id:tid,winner,plan,log:[{at:1,text:'First',photo},{at:2,text:'Second',photo}]}),error=>error.status===400&&/12 МБ/.test(error.message));
 assert.equal(calls.length,count,'invalid or unauthorized mutations never reach the API');
 response=[{...fixture,log:[{at:1,text:'5 MB photo',photo}]}];
 assert.equal((await saveProjectProgress({id:tid,winner,plan,log:[{at:1,text:'5 MB photo',photo}]})).log.length,1);
 afterRequest=()=>{auth={user:{id:owner}};};response=[fixture];
 await assert.rejects(loadProjectProgress(),error=>error.status===401);
 auth={user:{id:winner}};await assert.rejects(saveProjectProgress({id:tid,winner,plan,log}),error=>error.status===401);
 afterRequest=undefined;auth={user:{id:winner}};response=[{...fixture,tender_id:'not-a-tender'}];
 await assert.rejects(loadProjectProgress(),error=>error.status===400);
 response=[{...fixture,tender_id:'d4200000-0000-4000-8000-000000000002'}];
 await assert.rejects(saveProjectProgress({id:tid,winner,plan,log}),error=>error.status===403);
 auth=null;const guestCalls=calls.length;
 assert.deepEqual(clone(await loadProjectProgress()),[]);
 await assert.rejects(saveProjectProgress({id:tid,winner,plan,log}),error=>error.status===401);
 assert.equal(calls.length,guestCalls);
 console.log('PASS project cloud helper: participant read projection, winner-only whitelist writes, INSERT-only first save, conditional PATCH revision, duplicate/stale friendly conflicts, JSON/photo/12MB bounds, account-switch guards and guest isolation');
})().catch(error=>{console.error(error);process.exit(1);});
