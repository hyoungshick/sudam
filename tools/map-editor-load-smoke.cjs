// Reject malformed imports before replacing the active draft, and recover
// from an unusable saved draft without overwriting it during editor startup.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
const valid = JSON.parse(fs.readFileSync(path.join(__dirname, '../maps/river-bend.json'), 'utf8'));
const invalid = {...valid, name:'broken import', home:[valid.home[0]]};
async function editorLoad(browser, seed = 212) {
  const failures = [];
  for (const saved of [valid, invalid]) {
    const page = await browser.newPage({viewport:{width:1100,height:650}});
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    const kind=saved===valid?'invalid-import':'invalid-saved-draft';
    try {
      await page.addInitScript(s=>localStorage.setItem('sudam.mapdraft',JSON.stringify(s)),saved);
      await page.goto(new URL('editor.html',BASE).href);
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('둘 수 있는 지도입니다'),null,{timeout:8000});
      assert.equal(await page.evaluate(()=>localStorage.getItem('sudam.mapdraft')),JSON.stringify(saved),'startup must preserve saved draft');
      if(saved===valid){
        await page.locator('#file').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(invalid))});
        await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('지도 파일이 아닙니다'));
        assert.equal(await page.locator('#name').inputValue(),valid.name,'malformed import replaced the active draft');
      }
      await page.locator('#clear').click();
      const result=await page.evaluate(()=>JSON.parse(localStorage.getItem('sudam.mapdraft')));
      assert.equal(result.home.length,2);
      assert.deepEqual([result.mountains,result.forests,result.stones],[[],[],[]]);
      assert.deepEqual(errors,[]);
      console.log('map editor',seed,kind,'ok');
    }catch(e){failures.push({seed,kind,err:e.message,errors});console.log('map editor',seed,kind,'FAIL',e.message);}
    finally{await page.close();}
  }
  assert.deepEqual(failures,[],'map editor regression');
}
module.exports=editorLoad;
if(require.main===module){const {chromium}=require('playwright-core');(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});try{await editorLoad(b);}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});}
