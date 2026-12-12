const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || '/Users/abdulkadyrov2002/Documents/ar.photo/node_modules/playwright');
const app = path.resolve(__dirname, '../app');
const job = {id:'shared-job',cloud:true,winner:'worker',title:'Общий объект',kind:'Фундамент',district:'Грозный',budget:400000,period:'До 2 недель',files:[],bids:[],
  plan:[{id:'foundation',name:'Фундамент',tasks:[
    {id:'task-active',name:'Залить бетон',type:'Количество',count:4,target:10,unit:'м³',done:false,due:''},
    {id:'task-done',name:'Приёмка основания',type:'Галочка',done:true,due:''}
  ]}],log:[]};
const harness = `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/workspace-crm/modern-select.css"><style>body{padding:0}main#screen{width:100%;max-width:900px;margin:auto;padding:12px;box-sizing:border-box}iframe{width:100%;height:1100px;border:0}main#screen:focus{outline:0}</style><main id="screen" tabindex="-1"></main><p id="notice"></p><script type="module">
import {mountUnifiedCRM} from '/unified-crm.js';
import {crm} from '/crm.js';
import {openWorkspaceLink,restoreWorkspace} from '/workspace-nav.js';
const screen=document.querySelector('#screen'),jobs=${JSON.stringify([job])};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link=(hash,text,cls='btn')=>'<a class="'+cls+'" href="#'+esc(hash)+'">'+esc(text)+'</a>';
const show=(_step,title,body,back)=>{screen.innerHTML='<div class="screen-heading"><a href="#'+back+'">Назад</a><h1>'+esc(title)+'</h1></div>'+body;};
window.crew=[];window.received=[];window.addEventListener('message',event=>{const frame=document.querySelector('iframe');if(event.source===frame?.contentWindow&&event.origin===location.origin&&event.data?.type==='belkhi-crm-legacy')received.push(event.data);});
async function render(){
 if(location.hash.startsWith('#crm/')){
  const task=new URLSearchParams(location.hash.split('?')[1]).get('task');
  crm(jobs[0],{id:'worker',name:'Исполнитель'},{esc,show,link,focusTask:task,teamMembers:()=>window.crew,notice:message=>document.querySelector('#notice').textContent=message,objectURL:()=>'',records:()=>Promise.resolve(),render,channel:{postMessage(){}}});
  // Match the real router: child-project I/O completes after CRM DOM creation, then it resets focus.
  await new Promise(resolve=>setTimeout(resolve,35));
 }else mountUnifiedCRM(screen,{jobs,people:window.crew,offers:[],onPeopleChange:members=>{window.crew=members}});
 if(!restoreWorkspace()){screen.focus({preventScroll:true});scrollTo(0,0);}
 window.renderedHash=location.hash;
}
window.addEventListener('hashchange',render);
document.addEventListener('click',event=>{const anchor=event.target.closest('a');if(anchor)openWorkspaceLink(event,anchor);});
if(!location.hash)history.replaceState(null,'','#works');
await render();
</script></html>`;
(async()=>{
 const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/harness'){res.setHeader('content-type','text/html');res.end(harness);return;}
  const file=path.join(app,url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname);
  try{res.setHeader('content-type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'image/jpeg');res.end(fs.readFileSync(file));}
  catch{res.statusCode=404;res.end('missing');}
 });
 server.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const browser=await chromium.launch();
 try{
  const base='http://127.0.0.1:'+server.address().port;
  const errors=[];
  for(const width of [390,1440]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   const p=await context.newPage();p.on('pageerror',error=>errors.push(error.message));
   const ready=async()=>{await p.waitForFunction(()=>window.renderedHash===location.hash);await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));};
   await p.goto(base+'/harness#works');await ready();
   const frame=()=>p.frameLocator('#crm-workspace');
   await frame().locator('[data-view="tasks"]').click();
   await frame().locator('[data-view="team"]').click();
   await frame().locator('[data-action="new-person"]').first().click();
   await frame().locator('[name="name"]').fill('Мастер для общего объекта');
   await frame().locator('[name="role"]').fill('Бетонщик');
   await frame().locator('#person-form button.primary').click();
   await frame().locator('dialog').waitFor({state:'hidden'});
   await p.waitForFunction(()=>window.crew.some(member=>member.name==='Мастер для общего объекта'));
   await frame().locator('.scope-options summary').click();await frame().locator('#project-filter').selectOption('shared-job');
   const memberId = await p.evaluate(()=>window.crew.find(member=>member.name==='Мастер для общего объекта').id);
   await frame().locator('[data-assign="'+memberId+'"]').click();
   await frame().locator('dialog [data-project="shared-job"]').click();
   await p.waitForURL(/#crm\/shared-job$/);await ready();
   assert.ok((await p.locator('.crm-plan select[name=assignee]').first().textContent()).includes('Мастер для общего объекта'));
   await p.locator('.screen-heading a').click();await p.waitForURL(/#works$/);await ready();
   await frame().locator('[data-view="tasks"]').click();
   await frame().locator('[data-task-mode="list"]').click();
   await frame().locator('.scope-options summary').click();await frame().locator('#project-filter').selectOption('shared-job');
   await frame().locator('#workspace-search').fill('бетон');
   const task=frame().locator('[data-task="shared-job/task-active"]').first();await task.waitFor();
   await task.scrollIntoViewIfNeeded();await task.focus();
   const before=await p.locator('#crm-workspace').evaluate(frame=>({scroll:frame.contentWindow.scrollY,filter:frame.contentDocument.querySelector('#project-filter').value,query:frame.contentDocument.querySelector('#workspace-search').value}));
   await task.click();await p.waitForURL(/#crm\/shared-job\?task=task-active$/);await ready();
   const active=p.locator('[data-crm-task="task-active"]');
   assert.equal(await active.evaluate(node=>node.open&&node.parentElement.closest('details').open),true);
   assert.equal(await p.evaluate(()=>document.activeElement?.name),'amount','active cloud task receives focus after the router reset');
   assert.equal(await p.evaluate(()=>received.at(-1).taskId),'task-active');
   await p.locator('.screen-heading a').click();await p.waitForURL(/#works$/);await ready();
   await frame().locator('[data-task-mode="list"][aria-pressed="true"]').waitFor();
   assert.equal(await frame().locator('#project-filter').inputValue(),before.filter);
   assert.equal(await frame().locator('#workspace-search').inputValue(),before.query);
   assert.ok(Math.abs(await p.locator('#crm-workspace').evaluate(frame=>frame.contentWindow.scrollY)-before.scroll)<=3,'Back restores the iframe scroll');
   // The iframe persists only navigation state; its cloud mirror is never locally edited by task opening.
   assert.equal(await frame().locator('[data-view="tasks"][aria-current="page"]').count(),1);
   await frame().locator('#workspace-search').fill('Приёмка');
   await frame().locator('[data-task="shared-job/task-done"]').first().click();
   await p.waitForURL(/#crm\/shared-job\?task=task-done$/);await ready();
   const done=p.locator('[data-crm-task="task-done"]');
   assert.equal(await done.evaluate(node=>node.open&&node.parentElement.closest('details').open),true);
   assert.equal(await done.locator('.crm-complete').textContent(),'Задача выполнена');
   assert.equal(await done.locator('form:not([data-rename])').count(),0, 'completed tasks have no reporting form');
   assert.equal(await done.locator('form[data-rename=task]').count(),1);
   assert.equal(await p.evaluate(()=>document.activeElement?.tagName),'SUMMARY','done tasks remain directly focusable');
   assert.equal(await p.evaluate(()=>document.activeElement.closest('[data-crm-task]')?.dataset.crmTask),'task-done');
   await p.goBack();await ready();await frame().locator('#workspace-search').waitFor();
   assert.equal(await frame().locator('#workspace-search').inputValue(),'Приёмка');
   assert.equal(await frame().locator('[data-task-mode="list"][aria-pressed="true"]').count(),1);
   // Reject a forged sender, wrong origin, unknown project and task not in the passed-in project plan.
   await p.evaluate(()=>{
    const child=document.querySelector('iframe').contentWindow;
    window.dispatchEvent(new MessageEvent('message',{source:window,origin:location.origin,data:{type:'belkhi-crm-legacy',id:'shared-job',taskId:'task-active'}}));
    window.dispatchEvent(new MessageEvent('message',{source:child,origin:'https://evil.invalid',data:{type:'belkhi-crm-legacy',id:'shared-job',taskId:'task-active'}}));
   });
   await p.locator('#crm-workspace').evaluate(frame=>{
    frame.contentWindow.eval("parent.postMessage({type:'belkhi-crm-legacy',id:'not-owned',taskId:'task-active'},location.origin)");
    frame.contentWindow.eval("parent.postMessage({type:'belkhi-crm-legacy',id:'shared-job',taskId:'foreign-task'},location.origin)");
    frame.contentWindow.eval("parent.postMessage({type:'belkhi-crm-legacy',id:'shared-job',taskId:{toString:'task-active'}},location.origin)");
   });
   await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   assert.equal(new URL(p.url()).hash,'#works');
   // The historical direct-edit iframe route also forwards the original task intent.
   await p.locator('#crm-workspace').evaluate(frame=>{frame.contentWindow.location.hash='edit-task='+encodeURIComponent('shared-job/task-done');});
   await p.waitForURL(/#crm\/shared-job\?task=task-done$/);await ready();
   assert.equal(await p.locator('[data-crm-task="task-done"]').evaluate(node=>node.open),true);
   await p.screenshot({path:'/tmp/belkhi-shared-task-'+width+'.png',fullPage:true});
   await p.locator('.screen-heading a').click();await p.waitForURL(/#works$/);await ready();
   await frame().locator('.scope-options summary').click();await frame().locator('#project-filter').selectOption('');
   await frame().locator('#workspace-search').fill('');
   await frame().locator('.page-title [data-action="new-task"]').click();
   await frame().locator('.shared-task-choices').waitFor();
   assert.equal(await frame().locator('#task-form').count(),0,'shared task creation must not accept a draft into a local shadow form');
   await frame().locator('.shared-task-choice').click();
   await p.waitForURL(/#crm\/shared-job$/);await ready();
   assert.equal(await p.locator('.crm-plan form[data-stage="foundation"]').count(),1);
   assert.ok(await p.locator('.crm-plan .modern-select-trigger').count()>0,'shared-editor lists use the same modern picker');

   await context.close();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS shared CRM task routing: Works worker available in shared editor, cloud assignment path, verified task intent, active+done task expansion/focus after async router reset, exact iframe view/filter/query/scroll on visible+browser Back, malicious source/origin/project/task ignored, legacy direct-edit intent; 390/1440 with no backend or credential writes');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exit(1);});
