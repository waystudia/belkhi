const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const base = process.argv[2] || 'http://127.0.0.1:4182/';

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [319,390]) {
      const context = await browser.newContext({viewport:{width,height:604},isMobile:true,hasTouch:true});
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/__invite-ui', route => route.fulfill({contentType:'text/html',body:`
        <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{margin:0}iframe{border:0;width:100%;height:100vh}</style>
        <iframe id="frame" src="${base}workspace-crm/?scope=invite-ui-${width}-${Date.now()}"></iframe>
        <script>window.calls=[];window.addEventListener('message', e=>{
          const data=e.data;
          const reply=(payload,delay=0)=>setTimeout(()=>e.source.postMessage({type:data.type+'-result',requestId:data.requestId,...payload},location.origin),delay);
          if(data.type==='belkhi-crm-ready') e.source.postMessage({type:'belkhi-crm-init',jobs:[{id:'p',title:'Общий объект',cloud:true,canInviteTeam:true,plan:[]},{id:'p2',title:'Второй объект',cloud:true,canInviteTeam:true,plan:[]}],people:[],offers:[],canInviteTeam:true,teamInvitations:[]},location.origin);
          if(!data.type?.startsWith('belkhi-team-'))return;
          calls.push(data);
          if(data.type==='belkhi-team-search') {
            const slow=data.query==='старая';
            const retry=data.query==='ошибка' && calls.filter(x=>x.query==='ошибка').length===1;
            reply({ok:!retry,error:'Ошибка поиска',candidates:data.query==='пусто'?[]:[{id:'user1',handle:slow?'old':'worker',name:slow?'Старый результат':'Ислам Тест',avatar:'../media/musa.jpg'}]},slow?700:20);
          }
          if(data.type==='belkhi-team-link') reply({ok:true,url:location.origin+'/#team-join/test-'+data.projectId,expires_at:'2030-12-20'});
          if(data.type==='belkhi-team-invite') reply({ok:calls.filter(x=>x.type===data.type).length>1,error:'Не удалось отправить',invitation:{id:'invite',tender_id:data.projectId,member_handle:data.handle,member_name:'Ислам Тест',status:'pending'}});
        });</script>`}));
      await page.goto(base+'__invite-ui');
      const frame=page.frameLocator('#frame');
      await frame.locator('[data-view=team]').tap();
      await frame.locator('.page-title [data-action=invite-person]').tap();
      const form=frame.locator('#team-invite-form');
      const search=form.locator('[name=search]');
      const submit=form.locator('[type=submit]');
      const status=form.locator('[data-search-status]');
      assert.ok(await submit.isDisabled());
      await search.fill('старая');
      await page.waitForFunction(()=>calls.some(x=>x.query==='старая'));
      await search.fill('И');
      const candidate=form.locator('[data-invite-candidate=worker]');
      await candidate.waitFor();
      await candidate.locator('img').evaluate(img=>img.decode());
      assert.ok(await candidate.locator('img').evaluate(img=>img.naturalWidth>0));
      assert.ok(await form.evaluate(node=>node.scrollWidth<=node.clientWidth));
      if(process.env.TEAM_INVITE_SCREENSHOT) await page.screenshot({path:'/tmp/belkhi-team-search-'+width+'.png'});
      await page.waitForTimeout(750);
      assert.equal(await form.locator('[data-invite-candidate=old]').count(),0);
      await search.fill('пусто');
      await status.filter({hasText:'Никого не нашли'}).waitFor();
      await search.fill('ошибка');
      await form.getByRole('button',{name:'Повторить поиск'}).tap();
      await candidate.waitFor();
      await form.locator('[data-create-link]').tap();
      await form.locator('[data-link-result]').waitFor();
      assert.match(await form.locator('[data-invite-url]').inputValue(),/test-p$/);
      await form.locator('[data-copy-link]').tap();
      await form.locator('[data-link-status]').filter({hasText:/скопирована|выделена/i}).waitFor();
      await form.locator('.modern-select-trigger').tap();
      await frame.getByRole('option',{name:'Второй объект',exact:true}).tap();
      assert.equal(await form.locator('[data-invite-url]').isVisible(),false);
      await form.locator('[data-create-link]').tap();
      await form.locator('[data-link-result]').waitFor();
      assert.match(await form.locator('[data-invite-url]').inputValue(),/test-p2$/);
      await search.fill('@work');
      await candidate.tap();
      assert.equal(await form.locator('[name=handle]').inputValue(),'worker');
      await submit.tap();
      await form.locator('[data-invite-error]').filter({hasText:'Не удалось отправить'}).waitFor();
      await submit.tap();
      await frame.locator('.team-invitation-row').filter({hasText:'Ждём ответа'}).waitFor();
      assert.ok((await page.evaluate(()=>calls.filter(x=>x.type==='belkhi-team-invite'))).every(x=>x.projectId==='p2' && x.handle==='worker'));
      assert.equal(await frame.locator('.person-row').count(),0);
      assert.ok(await frame.locator('body').evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(errors,[]);
      await context.close();
    }
    console.log('PASS touch 319/390: name/handle search, stale response, retry and empty state, selected recipient, project link/copy/reset, invite failure and retry');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
