// Run only in the isolated QA container after pilot-deal.cjs.
const fs=require('node:fs'),assert=require('node:assert/strict')
const pw=require(process.env.PLAYWRIGHT_MODULE||'playwright')
async function run(){
 const base='https://'+process.env.DOMAIN+'/'
 assert(process.env.BELKHI_QA_ALLOW_WRITES==='1')
 const profiles=JSON.parse(fs.readFileSync('/accounts.json'))
 const b=await pw.webkit.launch()
 try {
 const start=async (key,width)=>{
  const ctx=await b.newContext({viewport:{width,height:812},isMobile:true,hasTouch:true,locale:'ru-RU'})
  const p=await ctx.newPage()
  p.setDefaultTimeout(25000)
  const {email,password}=profiles[key]
  assert(email.endsWith('@example.invalid'))
  await p.goto(base+'#login')
  await p.fill('#account-auth [name=email]',email)
  await p.fill('#account-auth [name=password]',password)
  await p.locator('#account-auth button[type=submit]').tap()
  await p.waitForURL(key==='customer'?/#list/:/#market/)
  await p.locator('#account-auth').waitFor({state:'detached'})
  await p.getByText('Работы',{exact:true}).first().waitFor({state:'attached'})
  if(key!=='customer'){
    await p.goto(base+'#works')
    const f=p.frameLocator('#crm-workspace')
    await f.locator('.object-card').first().waitFor()
    return [p,f]
  }
  return [p,null]
 }
 for(const [role,width] of Object.entries({customer:390,manager:360,foreman:341,worker:319})){
  const [p,f]=await start(role,width)
  if(f){
   const closed=f.locator('.object-card').filter({hasText:'Объект закрыт'})
   await closed.first().waitFor()
   assert(await closed.count()>=2)
   assert(!(await closed.first().innerText()).includes('Добавить задачи'))
   assert.equal(await closed.first().locator('progress').getAttribute('value'),'100')
   if(role!=='manager') assert(!(await closed.first().innerText()).includes('₽'))
  }else await p.getByText('Закрытые объекты',{exact:false}).first().waitFor()
  await p.screenshot({path:'/qa/out/'+role+'-overview.png'})
  console.log('PASS '+role+' archive')
  await p.context().close()
 }
 const [a,f]=await start('worker',319)
 const name='Личный объект · проверка связи'
 if(!await f.getByText(name,{exact:true}).count()){
   await f.locator('[data-action=new-project]').first().tap()
   await f.locator('#project-form [name=name]').fill(name)
   await f.locator('#project-form [name=place]').fill('Грозный')
   const saved=a.waitForResponse(r=>r.url().includes('belkhi_sync_workspace')&&r.request().postData()?.includes('Личный объект'))
   await f.locator('#project-form button.primary').last().tap()
   assert((await saved).ok())
 }
 const [other,frame]=await start('worker',390)
 await frame.getByText(name,{exact:true}).first().waitFor()
 console.log('PASS cross-device private project')
 const [manager,m]=await start('manager',390)
 await m.getByText(/Объект закрыт/).first().waitFor()
 assert.equal(await m.getByText(name,{exact:true}).count(),0)
 console.log('PASS private project separate from employer')
 } finally {await b.close()}
}
run().catch(e=>{console.error(e.name,e.stack?.split('\n').filter(l=>l.includes('pilot-cards.cjs:')));process.exitCode=1})
