const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.argv[2] || "http://127.0.0.1:4182/";
const people = [
  ["Руслан Алиев", "Отделочник", "2 задачи", "Отделка квартиры"],
  ["Адам Умаров", "Маляр", "1 задача", "Отделка квартиры"],
  ["Иса Исаев", "Бетонщик", "3 задачи", "Дом 120 м²"],
  ["Муса Абаев", "Электрик", "Без задач", "Дом 120 м²"],
];

async function verify(page, width) {
  const frame = page.frameLocator("#crm-workspace");
  const roster = frame.locator(".team-roster");
  async function checkWidth(mode) {
    for (const root of [page, frame]) {
      const overflow = await root.locator("html").evaluate(el => el.scrollWidth - el.clientWidth);
      assert.equal(overflow, 0, mode + " at " + width + "px");
    }
  }
  await page.addInitScript(() => {
    localStorage.setItem("belkhi-specialist-v1", JSON.stringify({
      id: "demo-team", name: "Мастер", skills: ["Кровля"], city: "Грозный"
    }));
  });
  await page.goto(base + "#works", {waitUntil:"domcontentloaded"});
  await frame.locator(".object-card").first().waitFor();
  await frame.locator("[data-view=team]").tap();
  await roster.getByText(people[0][0], {exact:true}).first().waitFor();
  for (let pass = 0; pass < 2; pass++) {
    await frame.locator('[data-team-mode="people"]').tap();
    assert.equal(await roster.locator(".person-row").count(), people.length);
    for (const [name, role, count] of people) {
      const row = roster.locator(".person-row").filter({hasText:name});
      assert.equal(await row.locator(".person-identity small").innerText(), role);
      assert.equal(await row.locator(".team-task-count").innerText(), count);
      assert.equal(await row.locator('a[href^="tel:"],a[href^="sms:"]').count(), 0);
    }
    await checkWidth("people");
    await frame.locator('[data-team-mode="projects"]').tap();
    assert.equal(await roster.locator(".day-card").count(), 2);
    for (const [name, , count, project] of people) {
      const card = roster.locator(".day-card").filter({hasText:project});
      assert.equal(await card.locator(".crew-line").filter({hasText:name}).locator(":scope > span").innerText(), count);
    }
    await checkWidth("projects");
    await frame.locator('[data-team-mode="load"]').tap();
    assert.deepEqual(await frame.locator(".crew-stats b").allTextContents(), ["4", "3", "1"]);
    assert.equal(await roster.locator(".crew-line").filter({hasText:people[3][0]}).locator("[data-assign]").count(), 1);
    await checkWidth("load");
    if (!pass) {
      await page.reload({waitUntil:"domcontentloaded"});
      await frame.locator('[data-team-mode="load"][aria-pressed=true]').waitFor();
      await page.locator("#theme-toggle").tap();
    }
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [319, 390]) {
      const page = await browser.newPage({viewport:{width,height:604},isMobile:true,hasTouch:true,locale:"ru-RU"});
      page.setDefaultTimeout(12000);
      await verify(page, width);
      await page.close();
    }
    console.log("PASS demo team at 319/390: people, project counts, load, no active calls or SMS, reload and width");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
