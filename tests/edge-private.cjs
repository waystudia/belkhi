// Isolated mailqa only. QA_SSH is the trusted SSH command to the local mail sink.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs');
const base='http://127.0.0.1:8201/',pause=ms=>new Promise(r=>setTimeout(r,ms));
const id=()=>crypto.randomBytes(6).toString('hex'),password=()=>id()+id()+'z!A3';
const shot=async(p,name)=>{await p.waitForTimeout(300);await p.screenshot({path:'output/legal-edge/'+name+'.png'});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' width')};
const mail=async(address,type)=>{
 assert(/^[a-z0-9_]+@example\.invalid$/.test(address));
 await pause(1500);
 return JSON.parse(require('node:child_process').execSync(process.env.QA_SSH+' "cat /var/lib/belkhi-mailqa/'+address+'-'+type+'"',{encoding:'utf8',stdio:['ignore','pipe','ignore']})).code;
};
const submit=f=>f.locator('button[type=submit],button:not([type])').last().click();
const expand=async f=>{if(!await f.evaluate(e=>e.open))await f.locator('summary').first().click()};
(async()=>{
const browser=await chromium.launch({channel:'msedge'});
const issues=[];
async function tab(width=333){
 const p=await browser.newPage({viewport:{width,height:680},colorScheme:width===333?'dark':'light',isMobile:true,hasTouch:true,locale:'ru-RU',serviceWorkers:'block'});
 p.setDefaultTimeout(10500);
 p.on('pageerror',e=>issues.push(e.name));
 p.on('response',r=>{if(r.status()>=400)console.log(r.status(),new URL(r.url()).pathname.slice(0,65))});
 p.on('request',r=>{if(/belkhi-mail\/visit|belkhi-push/.test(r.url()))issues.push('analytics or push')});
 return p
}
async function signup(p,manager,invite){
 const name='qa_'+id(),email=name+'@example.invalid',f=p.locator('#registration-form');
 const step=async(k,v)=>{await f.locator('[name='+k+']').fill(v);await f.locator('[type=submit]').click()};
 await f.locator('[name=email]').fill(email);
 if(manager)await f.locator('[name=pass]').fill(invite);
 await f.locator('[name=agreement]').check();
 await f.locator('[type=submit]').click();
 assert(await f.locator('[name=personal]:invalid').count());
 await f.locator('[name=personal]').check();
 if(manager)await f.locator('[name=company]').check();
 await f.locator('[type=submit]').click();
 await p.waitForURL(/signup-confirm/);
 await step('code',await mail(email,'signup'));
 await step('password',password());
 await step('username',name);
 console.log('Registered',manager?'manager':'crew');
 return name;
}
try{
const admin=await tab(390),owner='admin@example.invalid',pass=password();
await admin.goto(base+'#forgot');
const form=admin.locator('#access-form');
await form.locator('[name=email]').fill(owner);await form.locator('button').first().click();
await admin.waitForURL(/recover-code/);
await form.locator('[name=code]').fill(await mail(owner,'recovery'));await form.locator('button').first().click();
await form.locator('[name=password]').fill(pass);await form.locator('[name=again]').fill(pass);await form.locator('button').first().click();
await admin.waitForURL(/#login/);
await admin.fill('#account-auth [name=email]',owner);await admin.fill('#account-auth [name=password]',pass);await admin.click('#account-auth [type=submit]');
await admin.waitForURL(/#admin/);
await admin.click('#pilot-access summary');await admin.check('#pilot-access input[type=checkbox]');await admin.click('#pilot-access form button');
await admin.waitForSelector('#pilot-access input[readonly]:visible');
const code=await admin.inputValue('#pilot-access input[readonly]');
assert.equal(code.length,32);await admin.click('#pilot-access summary');
console.log('Admin invitation OK');
const invalid=await admin.request.post(base+'belkhi-mail/request',{headers:{origin:base.slice(0,-1)},data:{
  type:'signup',email:'notinvited@example.invalid',company:'2026-12-23.2',agreement:'2026-12-23.2',personal:'2026-12-23.2',invite:'f'.repeat(32)}});
assert.equal(invalid.status(),403);
const manager=await tab();
await manager.goto(base+'#signup');await manager.waitForSelector('#pilot-pass');await shot(manager,'pilot-manager');
await signup(manager,true,code);
const reused=await manager.request.post(base+'belkhi-mail/request',{headers:{origin:base.slice(0,-1)},data:{
  type:'signup',email:'wrong@example.invalid',company:'2026-12-23.2',agreement:'2026-12-23.2',personal:'2026-12-23.2',invite:code}});
assert.equal(reused.status(),403);
await manager.click('[value=customer]');await manager.waitForURL(/#list/);
await manager.goto(base+'#account');await manager.click('#privacy-requests summary');await manager.check('#privacy-requests [value=access]');await manager.click('#privacy-requests form button');
await manager.getByText('Обращение получено.').waitFor();await shot(manager,'pilot-privacy');
await admin.click('#privacy-requests summary');
await admin.locator('#privacy-requests article button').first().click();
await admin.locator('#privacy-requests textarea').first().fill('Проверено на тестовых данных');
await admin.locator('#privacy-requests article button').first().click();await admin.getByText('Ответ сохранён.').waitFor();
await manager.locator('#privacy-requests button').first().click();await manager.getByText('Проверено на тестовых данных').waitFor();
console.log('Privacy request and reply OK');
await manager.goto(base+'#works');
const crm=manager.frameLocator('#crm-workspace');
await crm.locator('[data-action=new-project]').first().click();
const project=crm.locator('#company-project-form');
for(const [k,v] of Object.entries({name:'Демо стройка',place:'Грозный',stage:'Фундамент'}))await project.locator('[name='+k+']').fill(v);
await submit(project);await manager.waitForURL(/#crm\//);
const projectURL=manager.url();
await manager.waitForSelector('[data-invite-crew]');await shot(manager,'pilot-project');
await manager.click('[data-invite-crew]');
const team=crm.locator('#team-invite-form');
async function member(role,width){
 await team.locator('[data-create-link]').click();
 await team.locator('[data-invite-url]:visible').waitFor();await pause(320);const url=await team.locator('[data-invite-url]').inputValue();
 assert(url.startsWith(base+'#join/'));
 const p=await tab(width);await p.goto(url);await p.click('[data-join-signup]');
 await signup(p,false);
 await p.fill('#work-name',role);
 await p.fill('#work-areas','Гроз');await p.locator('[data-place="Грозный"]').first().click();
 await p.getByLabel('Фундамент',{exact:true}).check();
 await p.getByRole('button',{name:'Сохранить и вступить в команду'}).click();await p.waitForURL(/#team-project/);
 await p.locator('.team-assigned-work').waitFor();
 return p;
}
const foreman=await member('Тест бригадир',390),worker=await member('Тест рабочий',333);
const who=p=>p.evaluate(async()=>(await import('./auth.js')).currentAuth().user.id);
const restricted=await worker.evaluate(async()=>{
 const {api}=await import('./auth.js');
 const listing=await api('/rest/v1/rpc/belkhi_privacy_requests',{method:'POST',body:{}});
 return [listing.requests.length,listing.consents.length];
});
assert.deepEqual(restricted,[0,1]);
const workerURL=worker.url();
await worker.goto(base+'#works');
const frame=worker.frameLocator('#crm-workspace');
await frame.locator('.crm-shell').waitFor();
assert.equal(await frame.locator('[data-action=new-project]').count(),0);
await worker.goto(workerURL);await worker.locator('.team-assigned-work').waitFor();
console.log('Invalid and bound codes refused, worker permissions checked');
await manager.goto(projectURL);
await expand(manager.locator('[data-part=crew]'));
const roster=manager.locator('[data-do=foreman]');
await roster.locator('select').selectOption(await who(foreman));await submit(roster);
await manager.getByText(/Бригадир · Принимает/).waitFor();
await foreman.reload();await expand(foreman.locator('[data-part=plan]'));await expand(foreman.locator('[data-part^=create-]').first());
const task=foreman.locator('[data-do=create]').first();
await task.locator('[name=name]').fill('Собрать опалубку');
await task.locator('[name=member]').selectOption(await who(worker));
await task.locator('[name=type]').selectOption('Фото');await submit(task);
await foreman.getByText('Собрать опалубку',{exact:false}).first().waitFor();
await worker.reload();const row=worker.locator('[data-team-task]').first();await expand(row);
await row.locator('[name=photo]').setInputFiles('app/media/room.jpg');await submit(row.locator('form'));
await worker.getByText(/На проверке/).first().waitFor();await shot(worker,'pilot-worker');
await foreman.reload();await foreman.locator('[data-do=accept]').waitFor();await shot(foreman,'pilot-foreman');
await foreman.click('[data-do=accept]');await foreman.locator('[data-do=accept]').waitFor({state:'detached'});
await manager.reload();await expand(manager.locator('[data-part=close]'));await manager.click('[data-do=close]');
await manager.getByText('Объект закрыт руководителем.').waitFor();
assert.deepEqual(issues,[]);console.log('Foreman, worker, manager: report accepted, project closed');
}catch(e){
 console.log(e.name,e.message.split('\n')[0].replace(/[0-9a-f]{24,}/g,'…').slice(0,115),e.stack.split('\n').filter(l=>l.includes('edge-private.cjs')).slice(-3),issues);
 for(const ctx of browser.contexts())for(const p of ctx.pages())console.log(p.url().split('#')[1]?.split(/[/?]/)[0],(await p.locator('[role=alert]:visible,[role=status]:visible').allTextContents()).join(' ').slice(0,145));
 process.exitCode=1;
}finally{await browser.close()}
})();
