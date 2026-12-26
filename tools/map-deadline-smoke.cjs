// A slow or incomplete map response must not indefinitely block offline play.
// Use the browser clock and an abort-aware fetch fixture to exercise headers
// and body at the exact shared startup deadline, without a real 8 s wait.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
const maps = Object.fromEntries(fs.readdirSync(path.join(__dirname, '../maps'))
  .filter(n => n.endsWith('.json')).map(n => [n.slice(0,-5), JSON.parse(fs.readFileSync(path.join(__dirname, '../maps', n), 'utf8'))]));
const cases = [
  { name:'healthy', stalls:{}, want:'spec:river-bend:' },
  { name:'catalog-headers', stalls:{index:'headers'}, want:'seed:', lesson:true },
  { name:'catalog-body', stalls:{index:'body'}, want:'seed:', lesson:true },
  { name:'selected-headers', stalls:{'river-bend':'headers'}, want:'spec:' + maps.index[1].id + ':' },
  { name:'selected-body', stalls:{'river-bend':'body'}, want:'spec:' + maps.index[1].id + ':' },
  { name:'explicit-headers', query:'&map=river-bend', stalls:{'river-bend':'headers'}, want:'seed:' },
  { name:'explicit-body-with-catalog-stall', query:'&map=river-bend', stalls:{index:'headers','river-bend':'body'}, want:'seed:' },
  { name:'all-stalled', stalls:{'*':'headers'}, want:'seed:' },
  { name:'explicit-healthy-catalog-stalled', query:'&map=river-bend', stalls:{index:'body'}, want:'spec:', explicit:true },
  { name:'explicit-body-before-deadline', query:'&map=river-bend', stalls:{index:'headers','river-bend':'near-deadline'}, want:'spec:', explicit:true },
  { name:'storage-denied-healthy', stalls:{}, denied:true, want:'spec:river-bend:' },
  { name:'storage-denied-stalled', stalls:{index:'body'}, denied:true, want:'seed:' },
  { name:'storage-denied-after-boot', stalls:{}, lateDenied:true, want:'spec:river-bend:' },
  { name:'storage-denied-before-ident', stalls:{}, denied:true, ident:true, want:'spec:river-bend:' },
  { name:'storage-denied-during-ident-fade', stalls:{}, lateDenied:true, ident:true, want:'spec:river-bend:' }
];
async function completed(promise, label) {
  let timer;
  try { return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' did not complete')),15000);})]); }
  finally { clearTimeout(timer); }
}
async function mapDeadline(browser, seed = 215, storageOnly = false, identOnly = false) {
  const failures = [];
  for (const c of cases.filter(c=>(!storageOnly||c.denied||c.lateDenied)&&(!identOnly||c.ident))) {
    const page = await browser.newPage({viewport:{width:844,height:390}});
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    let trace = [];
    try {
      const epoch = new Date('2026-01-01T00:00:00Z');
      await page.clock.install({time:epoch});
      await page.clock.pauseAt(new Date(+epoch+100));
      await page.addInitScript(({maps,stalls,denied}) => {
        localStorage.setItem('sudam.map','river-bend');
        localStorage.setItem('sudam.scen','{"first-game":1}');
        if(denied) Storage.prototype.setItem = function(){throw new DOMException('full','QuotaExceededError');};
        const realFetch = window.fetch.bind(window);
        const trace = window.__mapTrace = [];
        let start, booted;
        window.__mapStarted = new Promise(resolve => { start = resolve; });
        window.__mapBoot = new Promise(resolve => { booted = resolve; });
        Object.defineProperty(window,'__rtsBooted',{get(){return this.__mapBootValue;},set(v){this.__mapBootValue=v;if(v)booted();},configurable:true});
        window.fetch = (url,options) => {
          const match = new URL(url,location.href).pathname.match(/\/maps\/([^/]+)\.json$/);
          if(!match) return realFetch(url,options);
          const id = decodeURIComponent(match[1]), phase = stalls[id] || stalls['*'], signal = options?.signal;
          const begin = performance.now();
          trace.push({id,event:'request',at:begin,signal:!!signal}); start();
          const stall = () => new Promise((resolve,reject) => {
            const abort = () => {trace.push({id,event:'abort',at:performance.now()});reject(new DOMException('Aborted','AbortError'));};
            if(signal?.aborted) abort();
            else signal?.addEventListener('abort',abort,{once:true});
          });
          if(phase==='headers') return stall();
          return Promise.resolve({ok:!!maps[id],json:() => phase==='body'?stall():phase==='near-deadline'?
            new Promise(resolve=>setTimeout(()=>{trace.push({id,event:'body',at:performance.now()});resolve(maps[id]);},7999)):Promise.resolve(maps[id])});
        };
      },{maps,stalls:c.stalls,denied:c.denied});
      await page.goto(BASE+'?nosw&noscene&norender&lang=ko'+(c.ident?'':'&notitle')+(c.query||''),{waitUntil:'domcontentloaded'});
      // Font loading is optional and already limited to 2.5 s. Advance its
      // deadline first, before observing the initial map request.
      await page.clock.fastForward(2500);
      await completed(page.evaluate(()=>window.__mapStarted),'map phase');
      if(Object.keys(c.stalls).length){
        const elapsed = await page.evaluate(()=>performance.now()-window.__mapTrace[0].at);
        const remaining = 8000 - elapsed;
        assert.ok(remaining > 1, 'fixture reached deadline before assertion');
        if(c.denied) await page.clock.runFor(remaining-1);
        else await page.clock.fastForward(remaining-1);
        assert.equal(await page.evaluate(()=>window.__mapTrace.some(x=>x.event==='abort')),false,'map request aborted before deadline');
        assert.equal(await page.evaluate(()=>!!window.__rtsBooted),false,'fixture should still be waiting');
        if(c.denied) await page.clock.runFor(1);
        else await page.clock.fastForward(1);
        const atDeadline = await page.evaluate(()=>window.__mapTrace);
        assert.ok(atDeadline.some(x=>x.event==='abort'), 'stalled boot map was not aborted at deadline');
      }
      // Boot publishes this completion event. Do not poll through RAF
      // while the browser clock is paused; that can stall a valid run.
      await completed(page.evaluate(()=>window.__mapBoot),'map boot');
      if (c.ident) {
        assert.equal(await page.evaluate(()=>document.querySelector('#title').classList.contains('hidden')),true,'title must wait for ident');
        await page.evaluate(()=>{
          // The ident's timing is independent of actual audio hardware.
          window.__rts.AU.init = () => {};
          document.querySelector('#ident').dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));
        });
        await page.clock.runFor(3000);
        assert.equal(await page.evaluate(()=>document.querySelector('#title').classList.contains('hidden')),true,'title must wait through fade start');
        await page.clock.runFor(400);
        assert.equal(await page.evaluate(()=>document.querySelector('#ident')?.classList.contains('out')),true,'test must reach the interaction window before the ident DOM is removed');
        assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('#ident')).pointerEvents),'none','fading ident must not block title controls');
      }
      assert.equal(await page.evaluate(()=>document.querySelector('#title').classList.contains('hidden')),false,'title not shown after map boot');
      if(c.lateDenied){
        await page.evaluate(()=>{
          Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError');};
          const r=window.__rts; document.querySelector('#mOpt').click();
          if (document.querySelector('#opts').classList.contains('hidden')) throw new Error('settings button did not open');
          document.querySelector('#oMusic').dispatchEvent(new Event('input',{bubbles:true}));
          r.onBack();
        });
        const notice=()=>page.evaluate(()=>({text:document.querySelector('#toast').textContent,opacity:document.querySelector('#toast').style.opacity}));
        await page.clock.runFor(599);
        assert.doesNotMatch((await notice()).text,/저장되지 않아요/,'runtime storage notice should follow the action');
        await page.clock.runFor(1);
        assert.match((await notice()).text,/저장되지 않아요/);
        assert.equal((await notice()).opacity,'1','notice survives returning to the title');
        await page.clock.runFor(4201);
        assert.equal((await notice()).opacity,'0');
        await page.evaluate(()=>{const r=window.__rts;r.ui.openOpts();document.querySelector('#oMusic').dispatchEvent(new Event('input',{bubbles:true}));});
        await page.clock.runFor(600);
        assert.equal((await notice()).opacity,'0','one storage warning per visit');
      }
      if(c.denied) await page.clock.runFor(600); // the note comes 0.6 s after the first screen
      const got = await page.evaluate(lesson => {
        const r = window.__rts, key = r.MAP.key;
        const warning = {text:document.querySelector('#toast').textContent,opacity:document.querySelector('#toast').style.opacity};
        if(lesson) r.startScenario(0,true);
        return {key,name:r.MAP.spec.name,lessonKey:r.MAP.key,trace:window.__mapTrace,warning,
          selection:localStorage.getItem('sudam.map'),progress:localStorage.getItem('sudam.scen'),
          home:r.MAP.home.length,problems:r.MAP.problems||[]};
      },!!c.lesson);
      trace = got.trace;
      assert.ok(got.key.startsWith(c.want),JSON.stringify({want:c.want,got:got.key}));
      if(c.explicit) assert.equal(got.name,maps['river-bend'].name);
      if(c.denied){assert.match(got.warning.text,/저장되지 않아요/);assert.equal(got.warning.opacity,'1',JSON.stringify(got.warning));}
      if(c.lesson) assert.ok(got.lessonKey.startsWith('scenmap:'),got.lessonKey);
      assert.equal(got.selection,'river-bend'); assert.equal(got.progress,'{"first-game":1}');
      assert.equal(got.home,2); assert.deepEqual(got.problems,[]);
      const requests = trace.filter(x=>x.event==='request'), aborted = trace.filter(x=>x.event==='abort');
      assert.equal(new Set(requests.map(x=>x.id)).size,requests.length,'duplicate boot map requests');
      const expected = requests.filter(x=>['headers','body'].includes(c.stalls[x.id]||c.stalls['*']));
      if(c.stalls['river-bend']==='near-deadline') assert.equal(trace.find(x=>x.event==='body').at-requests[0].at,7999);
      assert.deepEqual(aborted.map(x=>x.id).sort(),expected.map(x=>x.id).sort());
      for(const a of aborted) assert.equal(a.at-requests[0].at,8000,'shared deadline');
      assert.deepEqual(errors,[]);
      console.log('map deadline',seed,c.name,'ok',JSON.stringify(trace));
    } catch(e) {
      const observed = await page.evaluate(()=>({trace:window.__mapTrace||[],booted:!!window.__rtsBooted,titleHidden:document.querySelector('#title')?.classList.contains('hidden')})).catch(()=>({trace}));
      trace = observed.trace;
      failures.push({seed,name:c.name,message:e.message,...observed,errors});
      console.log('map deadline',seed,c.name,'FAIL',e.message,JSON.stringify(trace));
    } finally { await page.close(); }
  }
  assert.deepEqual(failures,[],'map startup deadline regression');
}
module.exports=mapDeadline;
if(require.main===module){const {chromium}=require('playwright-core');(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});try{await mapDeadline(b,215,process.argv[2]==='storage',process.argv[2]==='ident');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});}
