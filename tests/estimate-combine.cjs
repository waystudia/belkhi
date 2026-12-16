const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.argv[2]||'http://127.0.0.1:4500/';
(async()=>{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  const page=await browser.newPage({viewport:{width:engine===webkit?390:319,height:611},hasTouch:true,isMobile:true,locale:'ru-RU',serviceWorkers:'block',colorScheme:engine===webkit?'dark':'light'});
  page.setDefaultTimeout(16000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const el=s=>page.locator(s);
  const tap=s=>el(s).tap();
  const field=(k,v)=>el('#screen [name="'+k+'"]').first().fill(v);
  const ready=async selector=>{
    await el(selector).first().waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+page.url());
  };
  const persona=async id=>{
    await page.goto(base+'#recruiting');
    await ready('.dir-persona');
    if(!await el('.dir-persona').evaluate(n=>n.open))await tap('.dir-persona summary');
    await el('#demo-persona').selectOption(id);
    await ready('.dir-persona:not([open])');
  };
  const shot=async name=>{
    await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0);});
    await page.waitForTimeout(220);
    await page.screenshot({path:(process.env.EST_SHOTS||'/tmp/')+engine.name()+'-'+name+'.png',fullPage:true,style:'body>.head,#bottom-nav {position:static!important;transform:none!important;left:auto!important;width:100%!important}body {padding:0!important}'});
  };
  const profile='worker:craft-finish',customer='customer:maria';
  const openEstimate=async()=>{
    await tap('.quote-link a');
    await ready('.estimate');
  };

  const total=async expected=>assert.equal((await el('.est-total strong').textContent()).replace(/\s/g,''),expected+'₽');
  const save=async()=>{
    await tap('#estimate-form [type=submit]');
    await ready('.dir-hub');
  };
  const pdf=async name=>{
    const [download]=await Promise.all([page.waitForEvent('download'),tap('[data-pdf]')]);
    await download.saveAs((process.env.EST_SHOTS||'/tmp/')+engine.name()+'-'+name+'.pdf');
  };
  const merge=async names=>{
    await tap('.est-combine summary');
    for(const name of names)await el('.est-choice').filter({hasText:name}).tap();
    await shot('combine');
    await tap('[data-combine]');
  };
  try{
    await persona(profile);
    await tap('a[href="#pricebook"]');
    await merge(['Фундамент','Кладка стен','Кровля']);
    await total('475918');
    await field('template','Дом под крышу');
    await pdf('demo');
    await page.reload();
    await ready('.est-walls');
    await tap('.est-walls summary');
    await shot('dimensions');
    await tap('[data-wall-apply]');
    await total('335918');
    assert.equal(await el('.est-row').count(),7);
    await shot('masonry');
    await pdf('walls');
    await save();
    await tap('a[href="#pricebook"]');
    await field('template','Фундамент');
    await field('work','Разметка участка');
    await field('unit','усл.');
    await field('rate','5000');
    await el('[name=take]').nth(1).uncheck();
    await save();
    await tap('a[href="#pricebook"]');
    await merge(['Фундамент','Кладка стен']);
    await total('340918');
    await field('template','Коробка');
    await tap('.est-walls summary');
    await el('[data-wall=height]').fill('3,5');
    await tap('[data-wall-apply]');
    assert.equal(await el('.est-row').count(),8);
    assert.notEqual((await el('.est-total strong').innerText()).replace(/\s/g,''),'340918₽');
    await tap('.est-walls summary');
    await el('[data-wall=height]').fill('3');
    await tap('[data-wall-apply]');
    await total('340918');
    await save();
    await persona(customer);
    await page.goto(base+'#specialists');
    await tap('.resume-card[data-resume-id="demo-worker:craft-finish"]');
    await tap('a[href^="#offer-job/"]');
    await field('title','Дом 10 × 12 м');
    await el('[name=work]').first().check();
    await field('pay','350000');
    await field('period','Две недели');
    await tap('#offer-form button');
    await ready('.dir-message');
    await persona(profile);
    await openEstimate();

    await tap('.modern-select-trigger');
    await page.getByRole('option',{name:'Коробка',exact:true}).tap();
    await total('340918');
    await field('address','Грозный');
    await field('due',new Date(Date.now()+14*86400000).toISOString().slice(0,10));
    await field('terms','Демо. Оплата после приёмки.');
    await tap('#estimate-form [type=submit]');
    await ready('.est-document');
    await persona(customer);
    await openEstimate();
    await total('340918');
    assert.equal(await el('.est-charge').count(),8);
    await shot('review-multi');
    await tap('[data-approve]');
    await ready('[data-print]');
    await pdf('combined');
    await persona(profile);
    await page.goto(base+'#works');
    const crm=page.frameLocator('#crm-workspace');
    const card=crm.locator('.object-card').filter({hasText:'Дом 10 × 12 м'});
    await card.locator('.object-heading').tap();
    await ready('.estimate progress');
    const section=el('section[id^=position-]').filter({hasText:'Кладка блоков'});
    await section.locator('summary').tap();
    await section.locator('[name=amount]').fill('83000');
    await section.locator('[data-actual] button.secondary').tap();
    await section.getByText(/Перерасход/).waitFor();
    assert.match((await section.innerText()).replace(/\s/g,''),/Перерасход920₽/);
    await persona(customer);
    await page.goto(base+'#works');
    await card.locator('.object-heading').tap();
    await ready('.estimate progress');
    await section.getByText(/Перерасход/).waitFor();
    assert.equal(await el('[data-actual]').count(),0);
    await shot('control');
    await pdf('fact');
    assert.deepEqual(errors,[]);
    console.log(engine.name(),'PASS merge, walls, 8 items, approval, shared actual expenses and PDF');
  }catch(e){console.error(page.url(),(await el('#screen').innerText()).slice(-420),errors);await shot('error');throw e}
  finally{await browser.close()}
 }
})().catch(err=>{console.error(err);process.exitCode=1});
