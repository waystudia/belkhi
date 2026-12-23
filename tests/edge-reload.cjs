const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try {
  for(const width of [333,390]){
   const page=await browser.newPage({viewport:{width,height:610},colorScheme:width===333?'dark':'light',isMobile:true,serviceWorkers:'block'});
   page.setDefaultTimeout(7500);
   const url='https://stroybolh.ru/';
   if(process.env.LOCAL_HTML)await page.route(url,r=>r.fulfill({path:'app/index.html',contentType:'text/html'}));
   await page.goto(url);
   await page.waitForSelector('.login-identity');
   let release;
   const gate=new Promise(resolve=>release=resolve);
   await page.route('**/app.js?*',async r=>{await gate;await r.continue()});
   await page.reload({waitUntil:'commit'});
   await page.waitForSelector('#startup');
   await page.waitForTimeout(500);
   assert.equal(await page.locator('#install-app:visible,#switch-role:visible,.admin-entry:visible,aside:visible,#bottom-nav:visible').count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   release();
   await page.waitForSelector('.login-identity');
   assert.equal(await page.locator('#startup').count(),0);
   await page.route('**/app.js?*',r=>r.abort());
   await page.reload();
   await page.waitForSelector('#startup a');
   await page.unroute('**/app.js?*');
   await page.click('#startup a');
   await page.waitForSelector('.login-identity');
   console.log(width,'reload + retry OK');
   await page.close();
  }
 } finally {await browser.close()}
})();
