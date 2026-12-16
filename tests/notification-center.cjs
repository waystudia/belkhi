const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.argv[2]||'http://127.0.0.1:4397/';
(async()=>{
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch();
    try {
      const page=await browser.newPage({viewport:{width:319,height:604},hasTouch:true,isMobile:true,colorScheme:engine===webkit?'dark':'light'});
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      page.setDefaultTimeout(15000);
      await page.goto(base+'#notifications?demo=1');
      const el=selector=>page.locator(selector);
      await el('.notification-row').first().waitFor();
      assert.equal(await el('.notification-count').textContent(),'3');
      await el('[data-category-toggle]').tap();
      await el('[data-inbox-filter=category][value=photo]').tap();
      assert.equal(await el('.notification-row').count(),1);
      await el('[data-category-toggle]').tap();
      await el('[data-inbox-filter=category][value=all]').tap();
      await el('.notification-item').filter({hasText:'Смена специальности'}).tap();
      await el('[data-tab-inbox=requests][aria-pressed=true]').waitFor();
      assert.equal(await el('.notification-count').textContent(),'2');
      await el('[data-tab-inbox=all]').tap();
      await el('[data-action=mark-all]').tap();
      await el('[data-inbox-filter=read][value=unread]').tap();
      assert.equal(await el('.notification-row').count(),0);
      await el('[data-tab-inbox=requests]').tap();
      assert.equal(await el('.team-incoming-invitation').count(),2);
      await el('[data-team-response=accept]').first().tap();
      const team=page.frameLocator('#crm-workspace');
      await team.locator('.role-confirmed').filter({hasText:'Маляр'}).waitFor();
      await team.locator('[data-close-panel]').first().tap();
      await el('[data-tab-inbox=requests]').tap();
      await el('[data-tab-inbox=all]').tap();
      await el('.notification-item').filter({hasText:'Принято'}).first().tap();
      await team.locator('.role-confirmed').filter({hasText:'Маляр'}).waitFor();
      await team.locator('[data-close-panel]').first().tap();
      await el('[data-tab-inbox=requests]').tap();
      await el('[data-team-response=decline]').first().tap();
      await el('[data-tab-inbox=all]').tap();
      await el('[data-inbox-filter=read][value=read]').tap();
      assert.equal(await el('.notification-row').count(),8);
      assert.equal(await el('.notice-chip').count(),2);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await el('[data-inbox-filter=read][value=all]').tap();
      const crm=page.frameLocator('#crm-workspace');
      for(const [label,task] of [['Новая задача','Связать арматуру'],['Срок изменён','Уложить пол']]){
        await el('.notification-item').filter({hasText:label}).tap();
        await crm.locator('#detail[open] .task-detail').getByText(task,{exact:true}).first().waitFor();
        await crm.locator('[data-close-panel]').first().tap();
        await el('.notification-row').first().waitFor();
      }
      assert.deepEqual(errors,[]);
      console.log(engine.name(),'PASS');
    } finally {await browser.close();}
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
