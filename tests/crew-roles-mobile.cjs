const assert = require("node:assert/strict");
const pw = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.argv[2] || "http://127.0.0.1:4378/";

async function exercise(engine, width){
  const browser = await pw[engine].launch();
  try {
    const page = await browser.newPage({viewport:{width,height:width===319?611:844},isMobile:true,hasTouch:true,locale:"ru-RU"});
    page.setDefaultTimeout(20000);
    const errors=[];
    page.on("pageerror", e=>errors.push(e.message));
    page.on("response", r=>{if(r.status()>=400 && r.url().includes("workspace-crm/"))errors.push(r.url())});
    await page.goto(base+"#login",{waitUntil:"domcontentloaded"});
    await page.locator("#demo-entry").tap();
    await page.locator('#bottom-nav a[href="#works"]').tap({timeout:40000});
    const f=page.frameLocator("#crm-workspace");
    const find=sel=>f.locator(sel);
    const tap=sel=>find(sel).tap();
    const role = async i => {
      await tap('[data-switch-role]');
      await tap('[data-cr-role="'+i+'"]');
    };
    const tab=i=>tap('.crm-nav [data-cr-tab="'+i+'"]');
    const chat=i=>tap('[data-peer="'+i+'"]');
    const text=()=>find(".cr-inner").innerText();
    const send=async value=>{
      await find(".crew-contact-sheet textarea").fill(value);
      await tap('.crew-contact-sheet [aria-label="Отправить"]');
    };
    async function close(sel=".cc-close"){
      await tap(sel);
      await find(".crew-contact-sheet").waitFor({state:"detached"});
    }
    async function check(name){
      for(const doc of [page,f]){
        assert.equal(await doc.locator("html").evaluate(el=>el.scrollWidth-el.clientWidth),0,name);
      }
      if(process.env.CREW_SHOTS)await find(".cr-preview").evaluate(async el=>{await Promise.all([...el.querySelectorAll("img")].map(img=>img.decode()));await el.ownerDocument.fonts.ready});
      if(process.env.CREW_SHOTS)await page.screenshot({path:process.env.CREW_SHOTS+"/"+engine+"-"+name+".png"});
    }
    await tap("[data-view=team]");
    await find("#workspace-search").fill("Иса");
    await tap("[data-show-crew]");await tap('[data-cr-role="0"]');
    await find(".cr-preview").waitFor();
    assert.equal(await find(".crm-nav button").count(),5);
    await check("overview");
    await tab(3);
    for(const [i,peers] of [[0,[1,2,3]],[1,[0,2,3]],[2,[1]],[3,[1]]]){
      await role(i);
      assert.deepEqual(await find("[data-peer]").evaluateAll(els=>els.map(el=>Number(el.dataset.peer))),peers);
      assert.equal(await find("[data-call]").count(),peers.length);
      await check("team-"+i);
      await tab(4);
      assert.equal((await text()).includes("общая смета"),i===0);
      await tab(1);
      await tab(2);
      if(i>=2)assert.equal((await text()).includes("Уложить пол"),i===2);
      await tab(3);
    }
    await role(1);
    await tap('[data-call="0"]');await tap(".cc-start");await check("call");await close(".cc-stop");
    await chat(0);
    await find(".crew-contact-sheet textarea").fill("Черновик");
    await tap(".cc-phone");await tap(".cc-close");
    assert.equal(await find(".crew-contact-sheet textarea").inputValue(),"Черновик");
    await send("Материалы привезут к девяти?");await close();
    await role(0);await chat(1);assert.match(await find(".cc-log").innerText(),/Материалы/);
    await send("Да, встреть машину у ворот.");await close();
    await role(1);await chat(0);await check("chat");
    assert.match(await find(".cc-log").innerText(),/ворот/);
    await page.evaluate(()=>history.back());
    await find(".crew-contact-sheet").waitFor({state:"hidden"});
    await find('[data-switch-role]').waitFor();
    assert.match(await find('[data-switch-role]').innerText(),/Иса Исаев/);
    await chat(3);assert.doesNotMatch(await find(".cc-log").innerText(),/ворот/);
    await send("Муса, свет подключили?");await close();
    await role(3);await chat(1);assert.match(await find(".cc-log").innerText(),/свет/);await close();
    await role(0);await chat(2);await send("Когда будет готов пол?");await close();
    await role(2);await chat(0);await send("Сегодня");await close();
    await role(0);await chat(2);assert.match(await find(".cc-log").innerText(),/Сегодня/);await close();
    await role(2);await tab(0);await check("worker");
    const floor='[data-crew-task="floor"] ';
    await tap(floor+"[data-report]");await find('[name="qty"]').fill("15");
    await tap(floor+"form button:first-of-type");await role(1);
    await check("review");
    await tap(floor+"[data-revise]");await find('[name="remark"]').fill("Проверь стык");
    await tap(floor+"form button:first-of-type");await role(2);
    assert.match(await text(),/Проверь стык/);
    await tap(floor+"[data-report]");await tap(floor+"form button:first-of-type");await role(1);await tap(floor+"[data-accept]");
    await role(2);await tab(2);assert.match(await text(),/45 из 60/);
    await page.locator("#theme-toggle").tap();
    await tab(3);await role(1);await check("dark");
    await tap('[data-switch-role]');
    assert.equal(await find('.cr-picker [aria-pressed=true]').getAttribute('data-cr-role'),'1');
    await tap('[data-close-picker]');
    await tap("[data-exit-crew]");
    await find('[data-view="team"][aria-current="page"]').waitFor();
    assert.equal(await find("#workspace-search").inputValue(),"Иса");
    await tap("[data-show-crew]");await tap('[data-cr-role="0"]');await role(2);await tab(2);assert.match(await text(),/45 из 60/);
    await page.evaluate(()=>history.back());
    await find("#workspace-search").waitFor();
    assert.equal(await find("#workspace-search").inputValue(),"Иса");
    await page.goto(base+"#works?crew=1",{waitUntil:"domcontentloaded"});
    await find(".cr-preview").waitFor();
    await tap("[data-exit-crew]");await find("#workspace-search").waitFor();
    assert.deepEqual(errors,[]);
    console.log(engine,width,"PASS");
  } catch(e){console.error(engine,e.message.slice(0,520),e.stack.slice(-360));process.exitCode=1}
  finally {await browser.close()}
}
Promise.all([exercise("webkit",319),exercise("chromium",390)]).catch(e=>{console.error(e);process.exitCode=1});
