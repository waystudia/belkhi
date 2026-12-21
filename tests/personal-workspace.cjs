// Two isolated mobile browser profiles. Actual host + iframe, simulated Auth, S3 and RPC.
// Run against app/ on localhost. SQL permissions live in personal-workspace.sql.
const assert = require("node:assert/strict");
const playwright = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.argv[2] || "http://127.0.0.1:4182/";
assert(["localhost","127.0.0.1"].includes(new URL(base).hostname));
const actor = "b1280100-0000-4000-8000-000000000001";
const key = "belkhi-unified-crm-v1/workspace/" + actor;
const errors = [], files = new Map();
let revision = 0, snapshot = null, stamp = "initial";

async function device(browser, width) {
  const page = await browser.newPage({viewport:{width,height:720},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(7500);
  page.on("pageerror", e => errors.push(e.message));
  const device = {page, offline:false, frame:page.frameLocator("#crm-workspace")};
  await page.route("**/*", async r => {
    const path = new URL(r.request().url()).pathname;
    if (path === "/sync-test") return r.fulfill({contentType:"text/html", body:`<meta name="viewport" content="width=device-width">
      <style>body{margin:0}iframe{width:100%;height:100vh;border:0}</style><main id="screen"></main>
      <script type="module">
        import {mountUnifiedCRM} from './unified-crm.js';
        import {restoreAuth} from './auth.js';
        import {initializeAccountStorage} from './account-storage.js';
        localStorage.setItem("belkhi-auth-session",JSON.stringify({access_token:"test",refresh_token:"test",expires_at:4102444800}));
        await restoreAuth();
        initializeAccountStorage();
        mountUnifiedCRM(document.querySelector("#screen"),{
          jobs:[{id:"server",title:"Общий объект",cloud:true,teamAccess:true}],authoritativeTeamProjects:true,
          people:[],offers:[{id:"offer",name:"Только в ленте"}],serverPeople:[{id:"employee",name:"Сотрудник"}],
          onRefresh(){ window.refreshed=true; }
        });
      </script>`});
    if (path === "/cloud.js") return r.fulfill({contentType:"text/javascript",body:'export const projectUrl=location.origin,publishableKey="test",pilotEnabled=true,publicEmailSignupEnabled=false;'});
    if (path === "/auth/v1/user") return r.fulfill({json:{id:actor}});
    if (path === "/rest/v1/belkhi_account_blocks") return r.fulfill({json:[]});
    if (path === "/belkhi-files/personal") {
      const body = r.request().postDataJSON();
      assert.equal(body.actorId,actor);
      if (body.action === "exists") return r.fulfill({json:{ids:body.ids.filter(id=>files.has(id))}});
      if (body.action === "save") { files.set(body.id,body); return r.fulfill({json:{id:body.id}}); }
      return r.fulfill({json:files.get(body.id)});
    }
    if (path !== "/rest/v1/rpc/belkhi_sync_workspace") return r.continue();
    if (device.offline) return r.abort();
    const body = r.request().postDataJSON();
    assert.equal(body.p_actor,actor);
    assert.equal(r.request().headers().authorization,"Bearer test");
    const accepted = Boolean(body.p_snapshot && body.p_revision === revision);
    if (accepted) { revision++; snapshot = body.p_snapshot; }
    return r.fulfill({json:{revision,accepted,stamp,snapshot:!accepted && body.p_revision !== revision ? snapshot : null}});
  });
  device.wait = n => page.waitForFunction(([key,n]) => {
    const sync = JSON.parse(localStorage.getItem(key))?.sync;
    return sync?.revision === n && !sync.dirty;
  },[key,n]);
  device.poll = () => device.frame.locator("body").evaluate(node=>node.ownerDocument.defaultView.dispatchEvent(new Event("online")));
  device.create = async name => {
    const f = device.frame;
    await f.locator("[data-view=projects]").tap();
    await f.locator('[data-action=new-project]').first().tap();
    await f.locator("#project-form [name=name]").fill(name);
    await f.locator("#project-form [name=place]").fill("Грозный");
    await f.locator("#project-form button.primary").last().tap();
    await f.locator("#project-form").waitFor({state:"hidden"});
  };
  await page.goto(base+"sync-test");
  await device.frame.locator(".crm-heading").waitFor();
  return device;
}

(async()=>{
  const browser = await playwright[process.env.ENGINE || "webkit"].launch();
  try {
    const a = await device(browser,319);
    await a.create("Личный дом");
    await a.wait(1);
    assert.doesNotMatch(snapshot,/Общий объект|Сотрудник|Только в ленте/);
    const b = await device(browser,390);
    await b.wait(1);
    await b.frame.getByText("Личный дом",{exact:true}).first().waitFor();
    await b.frame.locator('[data-view=documents]').tap();
    await b.frame.locator('[data-action=new-document]').first().tap();
    await b.frame.locator('#document-form [name=name]').fill("Чек");
    await b.frame.locator('#document-form [name=project]').selectOption(JSON.parse(snapshot).projects[0].id,{force:true});
    await b.frame.locator('#document-form [name=file]').setInputFiles({name:"receipt.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.6\n%%EOF")});
    await b.frame.locator('#document-form button.primary').last().tap();
    await b.wait(2);
    assert.equal(files.size,1);
    await a.page.goto(base+"sync-test");
    await a.wait(2);
    await a.frame.locator('[data-view=documents]').tap();
    await a.frame.locator('.document-record[data-document]').first().tap();
    await a.frame.locator('.document-file-section a[download][href^="blob:"]').waitFor();
    await a.page.goto(base+"sync-test");
    await b.page.goto(base+"sync-test");
    a.offline=true;
    await a.create("Местные изменения");
    await a.frame.locator(".personal-sync").filter({hasText:"Повторить"}).waitFor();
    await a.page.reload();
    await a.frame.locator(".personal-sync").filter({hasText:"Повторить"}).waitFor();
    await b.create("Другие изменения");
    await b.wait(3);
    a.offline=false;
    await a.poll();
    await a.frame.getByText("С сервера",{exact:true}).waitFor();
    assert.match(snapshot,/Другие изменения/);
    assert.doesNotMatch(snapshot,/Местные изменения/);
    a.page.once("dialog", d=>d.accept());
    await a.frame.getByText("С сервера",{exact:true}).tap();
    await a.wait(3);
    await a.frame.getByText("Другие изменения",{exact:true}).first().waitFor();
    stamp="new";
    await a.poll();
    await a.page.waitForFunction(()=>window.refreshed);
    assert.deepEqual(errors,[]);
    console.log("PASS mobile personal CRM sync, attachments, offline persistence, conflict, active refresh");
  } finally { await browser.close(); }
})().catch(error=>{console.error(error,errors);process.exitCode=1;});
