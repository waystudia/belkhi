// Isolated browser download tests. No user accounts or writes to the API.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const base=process.argv[2]||'http://127.0.0.1:4500/';

(async()=>{
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch();
    try{
      const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:319,height:611}});
      await page.goto(base);
      for(const count of [7,120]){
        const [download]=await Promise.all([
          page.waitForEvent('download',{timeout:20000}),
          page.evaluate(async count=>{
            const {downloadEstimate}=await import('./estimate-pdf.js');
            const {calculate}=await import('./estimate-data.js?v=20261216-walls');
            const {wallItems}=await import('./estimate-walls.js?v=20261216-walls');
            const walls={length:10,width:12,height:3,openings:18,thickness:300,reserve:5};
            const rows=wallItems(walls);
            while(rows.length<count){
              rows.push({...rows[0],name:'Поз. '+rows.length+' '+('Сложное название '.repeat(6)),
                stage:'Фундамент',formula:'',discount:10,category:rows.length%2?'Техника':'Прочее'});
            }
            const quote=calculate(rows);
            if(count===7&&quote.total!==335918)throw Error('Проверьте итог расчёта');
            await downloadEstimate({...quote,walls,title:'Кладка стен',state:'draft',
              actuals:count===7?{}:{3:{amount:0,date:'2026-12-16'}}});
          },count)
        ]);
        const raw=(await readFile(await download.path())).toString('latin1');
        assert.ok(raw.startsWith('%PDF-')&&raw.trimEnd().endsWith('%%EOF'));
        assert.ok(raw.includes('/ToUnicode'),'Cyrillic must be searchable');
        const pages=raw.match(/\/Type\s*\/Page\b/g).length;
        if(count===7)assert.equal(pages,3);
        else assert.ok(pages>15);
        console.log(engine.name(),count,'items',pages,'pages');
      }
    }finally{await browser.close();}
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
