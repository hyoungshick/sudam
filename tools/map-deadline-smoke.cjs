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
  { name:'explicit-body-before-deadline', query:'&map=river-bend', stalls:{index:'headers','river-bend':'near-deadline'}, want:'spec:', explicit:true }
];
async function completed(promise, label) {
  let timer;
  try { return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' did not complete')),15000);})]); }
  finally { clearTimeout(timer); }
}
async function mapDeadline(browser, seed = 215) {
  const failures = [];
  for (const c of cases) {
    const page = await browser.newPage({viewport:{width:844,height:390}});
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    let trace = [];
    try {
      const epoch = new Date('2026-01-01T00:00:00Z');
      await page.clock.install({time:epoch});
      await page.clock.pauseAt(new Date(+epoch+100));
      await page.addInitScript(({maps,stalls}) => {
        localStorage.setItem('sudam.map','river-bend');
        localStorage.setItem('sudam.scen','{"first-game":1}');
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
      },{maps,stalls:c.stalls});
      await page.goto(BASE+'?notitle&nosw&noscene&norender&lang=ko'+(c.query||''),{waitUntil:'domcontentloaded'});
      // Font loading is optional and already limited to 2.5 s. Advance its
      // deadline first, before observing the initial map request.
      await page.clock.fastForward(2500);
      await completed(page.evaluate(()=>window.__mapStarted),'map phase');
      if(Object.keys(c.stalls).length){
        const elapsed = await page.evaluate(()=>performance.now()-window.__mapTrace[0].at);
        const remaining = 8000 - elapsed;
        assert.ok(remaining > 1, 'fixture reached deadline before assertion');
        await page.clock.fastForward(remaining-1);
        assert.equal(await page.evaluate(()=>window.__mapTrace.some(x=>x.event==='abort')),false,'map request aborted before deadline');
        assert.equal(await page.evaluate(()=>!!window.__rtsBooted),false,'fixture should still be waiting');
        await page.clock.fastForward(1);
        const atDeadline = await page.evaluate(()=>window.__mapTrace);
        assert.ok(atDeadline.some(x=>x.event==='abort'), 'stalled boot map was not aborted at deadline');
      }
      // Boot publishes this completion event. Do not poll through RAF
      // while the browser clock is paused; that can stall a valid run.
      await completed(page.evaluate(()=>window.__mapBoot),'map boot');
      assert.equal(await page.evaluate(()=>document.querySelector('#title').classList.contains('hidden')),false,'title not shown after map boot');
      const got = await page.evaluate(lesson => {
        const r = window.__rts, key = r.MAP.key;
        if(lesson) r.startScenario(0,true);
        return {key,name:r.MAP.spec.name,lessonKey:r.MAP.key,trace:window.__mapTrace,
          selection:localStorage.getItem('sudam.map'),progress:localStorage.getItem('sudam.scen'),
          home:r.MAP.home.length,problems:r.MAP.problems||[]};
      },!!c.lesson);
      trace = got.trace;
      assert.ok(got.key.startsWith(c.want),JSON.stringify({want:c.want,got:got.key}));
      if(c.explicit) assert.equal(got.name,maps['river-bend'].name);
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
if(require.main===module){const {chromium}=require('playwright-core');(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});try{await mapDeadline(b);}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});}
