// This runs in a clean browser context. No real accounts or project writes.
const {chromium, webkit} = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const base = process.argv[2] || "http://127.0.0.1:4397/";
(async () => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      for (const width of [319, 390]) {
        const page = await browser.newPage({viewport:{width,height:690},locale:"ru-RU",hasTouch:true,isMobile:true});
        const errors = [];
        page.on("pageerror", e=>errors.push(e.message));
        page.setDefaultTimeout(12000);
        await page.addInitScript(()=>location.protocol.startsWith("http")&&localStorage.setItem("belkhi-specialist-v1",JSON.stringify({id:"demo-map",name:"Мастер",skills:["Кровля"],city:"Грозный"})));
        await page.goto(base+"#works", {waitUntil:"domcontentloaded"});
        const frame=page.frameLocator("#crm-workspace"), el=s=>frame.locator(s);
        const mode=async id=>{
          await page.locator("#works-menu").tap();
          await page.locator("[data-mode="+id+"]").tap();
          await el("body[data-section="+id+"]").waitFor();
          assert.equal(await el("body").evaluate(b=>b.scrollWidth<=innerWidth),true);
        };
        await el(".object-card").first().waitFor();
        await mode("lead");
        await el("[data-load-team]").tap();
        await el(".crew-load").first().waitFor();
        await mode("shift");
        await el("[data-shift-report]").tap();
        assert.equal(await el("#detail [data-action=delete-task], #detail [data-edit-task]").count(),0);
        const amount=el("[name=reportAmount]");
        await amount.fill("31");
        assert.equal(await amount.evaluate(i=>i.checkValidity()),false);
        await amount.fill("10");
        await el("#task-report-form button[type=submit]").tap();
        await el(".shift-detail .primary[data-close-panel]").tap();
        await el("[data-shift=reports]").tap();
        await el("[data-journal-entry]").first().tap();
        assert.match(await el(".journal-detail").innerText(),/\+10/);
        await el("[data-close-panel]").first().tap();
        await el("[data-shift=tasks]").tap();
        assert.match(await el(".atlas-volume").first().innerText(),/40 из 60/);
        await page.reload();
        await el("[data-shift=tasks]").waitFor();
        assert.match(await el(".atlas-volume").first().innerText(),/40 из 60/);
        await mode("lead");
        await el(".atlas-start [data-view=projects]").tap();
        await el(".object-card").first().waitFor();
        assert.deepEqual(errors,[]);
        console.log(engine.name(),width,"PASS");
        await page.close();
      }
    } finally {await browser.close();}
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
