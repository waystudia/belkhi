const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.argv[2]||'http://127.0.0.1:4500/';
(async()=>{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  try{
   for(const width of [319,390]){
    const page=await browser.newPage({viewport:{width,height:611},hasTouch:true,isMobile:true,colorScheme:width===319?'light':'dark',locale:'ru-RU',serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(12000);
    const el=s=>page.locator(s);
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+page.url());
    await page.goto(base+'#notifications');
    await el('#bottom-nav [aria-label="Поиск"]').tap();
    const search=el('#directory-query');
    await search.waitFor();
    await el('.dir-bottom a').waitFor();
    const bar=await el('.dir-bottom a').boundingBox();
    assert.ok(bar.y+bar.height<=(await el('#bottom-nav').boundingBox()).y);
    const later=el('.resume-card').nth(4);
    await later.evaluate(node=>node.scrollIntoView({block:'center'}));
    await page.waitForTimeout(100);
    const before=await page.evaluate(()=>scrollY);
    assert.ok(before>60);
    await later.tap();
    await el('.resume-page').waitFor();
    await el('.screen-heading a').tap();
    await search.waitFor();
    await page.waitForFunction(y=>Math.abs(scrollY-y)<3,before);
    assert.equal(await later.getAttribute('href'),await el('.dir-bottom a').getAttribute('href'));
    await search.fill('отдел');
    await el('[data-directory-filter]').tap();
    await el('#directory-filter .modern-select-trigger').first().tap();
    await page.getByRole('option',{name:'Грозный',exact:true}).tap();
    await el('#directory-filter [name=available]').check();
    await el('#directory-filter [type=submit]').tap();
    await fit();
    const hash=new URL(page.url()).hash;
    const first=el('.resume-card').first();
    await first.tap();
    await el('.resume-page').waitFor();
    await fit();
    await el('a[href^="#offer-job/"]').tap();
    await el('#offer-form').waitFor();
    await fit();
    await el('.screen-heading a').tap();
    await el('.resume-page').waitFor();
    await page.goBack();
    await search.waitFor();
    assert.equal(new URL(page.url()).hash,hash);
    assert.equal(await search.inputValue(),'отдел');
    assert.equal(await el('[data-clear-filter]').count(),2);
    await el('a[href="#vacancies"]').first().tap();
    await el('.vacancy-card').first().tap();
    await el('.vacancy-profile').waitFor();
    await fit();
    await el('.screen-heading a').tap();
    await el('.vacancy-card').first().waitFor();
    await el('a[href="#new-vacancy"]').first().tap();
    await el('input[name=title]').waitFor();
    await fit();
    await el('.screen-heading a').tap();
    await el('.directory-tabs a[href="#market?view=grid"]').tap();
    await el('.market-tile').first().waitFor();
    await fit();
    assert.deepEqual(errors,[]);
    console.log(engine.name(),width,'PASS');
    await page.close();
   }
  }finally{await browser.close()}
 }
})().catch(err=>{console.error(err);process.exitCode=1});
