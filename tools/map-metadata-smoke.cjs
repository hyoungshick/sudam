// Malformed optional map metadata must not prevent boot or localized map picking.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
const read = id => JSON.parse(fs.readFileSync(path.join(__dirname, '../maps', id + '.json'), 'utf8'));
const river = read('river-bend'), catalog = read('index');
const broken = {toString:null,valueOf:null};
const cases = [
  {name:'draft-object-id',draft:{...river,id:broken},fallback:true},
  {name:'download-object-id',file:{...river,id:broken},fallback:true},
  {name:'valid-draft',draft:river},
  {name:'bad-name-en',lang:'en',entry:{...catalog[0],name:{...catalog[0].name,en:broken}},expectName:catalog[0].name.ko,expectAbout:catalog[0].about.en},
  {name:'bad-about-ja',lang:'ja',entry:{...catalog[0],about:{...catalog[0].about,ja:broken}},expectName:catalog[0].name.ja,expectAbout:catalog[0].about.ko},
  {name:'missing-translation',lang:'zh',entry:{...catalog[0],name:{ko:catalog[0].name.ko},about:{ko:catalog[0].about.ko}},expectName:catalog[0].name.ko,expectAbout:catalog[0].about.ko},
  {name:'normal-translation',lang:'en',entry:catalog[0],expectName:catalog[0].name.en,expectAbout:catalog[0].about.en}
];
async function mapMetadata(browser, seed = 214) {
  const failures = [];
  for (const c of cases) {
    const page = await browser.newPage({viewport:{width:1100,height:650}});
    const errors = []; page.on('pageerror', error=>errors.push(error.message));
    try {
      await page.addInitScript(({draft, lang}) => {
        localStorage.setItem('sudam.lang',lang || 'ko');
        localStorage.setItem('sudam.map','river-bend');
        if (draft) localStorage.setItem('sudam.mapdraft',JSON.stringify(draft));
      }, {draft:c.draft,lang:c.lang});
      await page.route('**/maps/*.json', route => {
        const url = new URL(route.request().url());
        if (c.entry && url.pathname.endsWith('/index.json')) return route.fulfill({json:[c.entry,...catalog.slice(1)]});
        if (c.file && url.pathname.endsWith('/broken-metadata.json')) return route.fulfill({json:c.file});
        return route.continue();
      });
      const query = '?notitle&nosw&noscene&norender&seed=' + seed + (c.draft?'&map=draft':c.file?'&map=broken-metadata':'');
      await page.goto(BASE + query,{waitUntil:'domcontentloaded'});
      await Promise.race([
        page.waitForFunction(()=>window.__rtsBooted && !document.querySelector('#title').classList.contains('hidden'),null,{timeout:15000}),
        page.waitForEvent('pageerror',{timeout:15000}).then(e=>{throw e;})
      ]);
      if(c.entry) {
        const picker = await page.evaluate(()=>{
          const r=window.__rts; r.ui.openSetup('ai',r.OPPONENTS[0]); r.ui.openMaps();
          return {name:document.querySelector('#mapCards .mcard .brush')?.textContent,about:document.querySelector('#mapAbout').textContent,visible:!document.querySelector('#maps').classList.contains('hidden')};
        });
        assert.deepEqual(picker,{name:c.expectName,about:c.expectName+' · '+c.expectAbout,visible:true});
      } else {
        const actual = await page.evaluate(()=>({key:window.__rts.MAP.key,name:window.__rts.MAP.spec.name,draft:localStorage.getItem('sudam.mapdraft')}));
        assert.equal(actual.key.startsWith(c.fallback?'seed:':'spec:'),true,actual.key);
        if(!c.fallback) assert.equal(actual.name,river.name);
        if(c.draft) assert.equal(actual.draft,JSON.stringify(c.draft));
      }
      assert.deepEqual(errors,[]);
      console.log('map metadata',seed,c.name,'ok');
    } catch(e) {
      failures.push({seed,name:c.name,message:e.message,errors});
      console.log('map metadata',seed,c.name,'FAIL',e.message);
    } finally { await page.close(); }
  }
  assert.deepEqual(failures,[],'map metadata regression');
}
module.exports=mapMetadata;
if(require.main===module){const {chromium}=require('playwright-core');(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});try{await mapMetadata(b);}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});}
