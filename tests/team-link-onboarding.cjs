const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.argv[2] || 'http://127.0.0.1:4182/';
const token = 'a'.repeat(64);
const ids = Array.from({length: 4}, (_, i) => '42300000-0000-4000-8000-00000000000' + (i + 1));
const title = 'Тестовый объект отделки';
const jpeg = path.join(__dirname, '../app/media/room.jpg');

async function run(browser, width) {
  const context = await browser.newContext({viewport:{width,height:640}, isMobile:true, hasTouch:true, serviceWorkers:'block'});
  try {
    let acceptedSkill=false, identity = {}, profile, joins = 0, emailSent = 0, read = false, consumed = false;
    const user = {id:ids[0], email:'onboarding@example.invalid', user_metadata:{belkhi_registration:'email-first-v1'}};
    const session = () => ({user, access_token:'fixture', refresh_token:'fixture', expires_at:Math.floor(Date.now()/1000)+3600});
    const invitation = {title,expires_at:new Date(Date.now()+86400000).toISOString()};
    const errors = [];
    context.on('page', page => page.on('pageerror', e => errors.push(e.message)));
    await context.route('https://*.supabase.co/**', async r => {
      const req = r.request(), route = new URL(req.url()).pathname, method = req.method();
      const body = req.postDataJSON() || {};
      const respond = (data,status=200) => r.fulfill({status, json:data});
      if (route.endsWith('/belkhi_team_preview_link')) return body.p_token===token ? respond(invitation) : respond({code:'P0001',message:'Ссылка недействительна.'},400);
      if (route.endsWith('/otp')) { emailSent++; return respond({}); }
      if (route.endsWith('/token')) return respond(session());
      if (route.endsWith('/user')) {
        if (method === 'PUT') Object.assign(user.user_metadata,body.data);
        return respond(user);
      }
      if (route.endsWith('/belkhi_identities')) {
        if (method !== 'GET') Object.assign(identity,body);
        return respond([identity]);
      }
      if (route.endsWith('/belkhi_username_available')) return respond(true);
      if (route.endsWith('/belkhi_profiles')) {
        if (method === 'POST') profile = body;
        return respond(profile?[profile]:[]);
      }
      if (route.endsWith('/belkhi_team_join_link')) {
        assert.equal(body.p_token,token);
        assert.equal(profile.profile.years,0);
        assert.match(profile.avatar,/^data:image\/jpeg;base64,/);
        joins++; consumed = true;
        return respond({id:ids[1],tender_id:ids[2],tender_title:title,inviter_id:ids[3],member_id:ids[0],status:'accepted'});
      }
      if (route.endsWith('/belkhi_unread_notification_count')) return respond(consumed&&!read?1:0);
      if (route.endsWith('/belkhi_deal'))return respond(null);
      if (route.endsWith('/belkhi_team_assigned_projects'))return respond([{id:ids[2],title,cloud:true,teamAccess:true,plan:[],projectRevision:1}]);
      if (route.endsWith('/belkhi_specialties')){
        if(body.decision===true){
          assert.equal(body.mid,ids[1]);
          assert.equal(body.request_id,ids[3]);
          acceptedSkill=true;
          return respond({id:ids[3],status:'accepted'});
        }
        return respond([{id:acceptedSkill?null:ids[3],membership:ids[1],incoming:true,tender_id:ids[2],tender_title:title,current:acceptedSkill?'Маляр':'Бетонщик',skill:'Маляр'}]);
      }
      if (route.endsWith('/belkhi_notifications')) {
        if (method === 'PATCH') read=true;
        return respond(consumed?[{id:ids[1],type:'team_joined',tender_id:ids[2],title:'Вы вступили в команду',body:title,created_at:new Date().toISOString(),read_at:null}]:[]);
      }
      return respond([]);
    });
    let page = await context.newPage();
    await page.goto(base+'#join/'+('c'.repeat(64)));
    await page.getByText('Приглашение недоступно',{exact:true}).waitFor();
    assert.equal(await page.locator('[data-join-signup]').count(),0);
    await page.goto(base+'#join/'+token);
    await page.locator('[data-join-signup]').tap();
    await page.getByLabel('Электронная почта').fill(user.email);
    await page.locator('#registration-form [type=submit]').tap();
    await page.getByRole('heading',{name:'Подтвердите почту'}).waitFor();
    assert.equal(emailSent,1);
    // PKCE email opens a new tab in the phone browser, with no tab storage copied.
    const callback = await context.newPage();
    await callback.goto(base+'?code=fixture');
    await callback.locator('input[autocomplete=new-password]').waitFor();
    await page.close();
    page=callback;
    await page.locator('input[autocomplete=new-password]').fill('fixture-password');
    await page.locator('#registration-form [type=submit]').tap();
    await page.getByLabel('Дата рождения',{exact:true}).fill('1999-02-11');
    await page.locator('#registration-form [type=submit]').tap();
    await page.getByLabel('Имя пользователя').fill('onboarding_test');
    await page.locator('#registration-form [type=submit]').tap();
    await page.locator('#worker-profile').waitFor();
    assert.equal(joins,0);
    await page.locator('[name=profile_photo]').setInputFiles(jpeg);
    await page.locator('.selected-photo-preview img').waitFor();
    await page.locator('#work-name').fill('Тестовый специалист');
    await page.locator('#work-areas').fill('Гроз');
    await page.locator('[data-place="Грозный"]').tap();
    await page.locator('#work-years').fill('0');
    await page.getByLabel('Фундамент',{exact:true}).check();
    await page.getByRole('button',{name:'Сохранить и вступить в команду'}).tap();
    await page.waitForURL(base+'#team-project/'+ids[2]);
    assert.equal(joins,1);
    assert.ok(await page.locator('#notifications-link').isVisible());
    await page.locator('#notifications-link .notification-count').filter({hasText:'1'}).waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('#notifications-link').tap();
    const event=page.locator('.notification-item').filter({hasText:'Вы вступили в команду'});
    await event.waitFor();
    assert.equal(await event.getAttribute('href'),'#team-project/'+ids[2]);
    assert.deepEqual(errors,[]);
    await page.locator('[data-tab-inbox=requests]').tap();
    await page.locator('[data-team-response=accept]').tap();
    await page.locator('.employee-role').filter({hasText:'Маляр'}).waitFor({timeout:6000});
    assert.equal(new URL(page.url()).hash,'#team-project/'+ids[2]+'?tab=people');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    // A signed-in, complete specialist must explicitly accept a freshly opened link.
    await page.goto(base+'#join/'+token);
    await page.getByRole('button',{name:'Вступить в команду',exact:true}).waitFor();
    assert.equal(joins,1);
    await page.getByRole('button',{name:'Вступить в команду',exact:true}).tap();
    await page.waitForURL(base+'#team-project/'+ids[2]);
    assert.equal(joins,2);
    console.log('PASS touch '+width+' guest, email new tab, ordinary registration, preview, zero years, autojoin, bell, explicit signed-in join');
  } finally { await context.close(); }
}

(async()=>{
  const browser = await chromium.launch();
  try { for(const width of [319,390]) await run(browser,width); }
  finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exit(1);});
