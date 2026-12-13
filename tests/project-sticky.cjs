const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const base = process.argv[2] || "http://127.0.0.1:4397/";

async function check(browser, width) {
  const page = await browser.newPage({
    viewport: { width, height: 604 }, isMobile: true, hasTouch: true, locale: "ru-RU"
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    if (location.protocol.startsWith("http")) localStorage.setItem("belkhi-specialist-v1",
      JSON.stringify({id:"demo-map", name:"Мастер", skills:["Кровля"], city:"Грозный"}));
  });
  await page.goto(base + "#market", {waitUntil:"domcontentloaded"});
  await page.locator('#bottom-nav a[href="#works"]').tap();
  const crm = page.frameLocator("#crm-workspace");
  await crm.locator(".object-heading").first().waitFor();
  if (width === 390) await page.locator("#theme-toggle").tap();
  await crm.locator(".object-heading").first().tap();
  const tabs = crm.locator(".project-tabs");
  const heading = crm.locator("#detail .detail-heading");
  const dialog = crm.locator("#detail");
  await tabs.waitFor();
  const top = await heading.boundingBox();
  const pinnedY = top.y + top.height;
  assert.ok((await tabs.boundingBox()).y > pinnedY + 60);
  await dialog.evaluate(d => d.scrollTop = d.scrollHeight);
  for (const name of ["people", "photos", "documents", "tasks"]) {
    const tab = crm.locator('[data-project-tab-choice="' + name + '"]');
    const hit = await tab.boundingBox();
    // Tap the visible position without Playwright scrolling the tab into view.
    assert.ok(Math.abs((await tabs.boundingBox()).y - pinnedY) <= 1);
    await page.touchscreen.tap(hit.x + hit.width/2, hit.y + hit.height/2);
    await crm.locator('[data-project-tab-choice="' + name + '"][aria-pressed=true]').waitFor();
    const row = await tabs.boundingBox();
    assert.ok(Math.abs(row.y - pinnedY) <= 1);
    assert.ok((await crm.locator(".project-panel").boundingBox()).y >= row.y + row.height - 1);
  }
  await dialog.evaluate(d => d.scrollTop = 0);
  assert.ok((await tabs.boundingBox()).y > pinnedY + 60);
  await crm.locator("[data-close-panel]").first().tap();
  for (const id of ["day","tasks","team","documents","projects"]) {
    await crm.locator('.crm-nav [data-view="' + id + '"]').tap();
    await crm.locator('body[data-section="' + id + '"]').waitFor();
    await crm.locator("body").evaluate(b => b.ownerDocument.defaultView.scrollTo(0,500));
    const nav = await crm.locator(".crm-nav").boundingBox();
    const frame = await page.locator("#crm-workspace").boundingBox();
    assert.ok(nav.y >= frame.y - 1 && nav.y <= frame.y + 50);
  }
  assert.deepEqual(errors, []);
  await page.close();
}
(async () => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      for (const width of [319,390]) {
        await check(browser, width);
        console.log(engine.name(), width, "PASS");
      }
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
