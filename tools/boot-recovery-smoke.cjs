// The startup watchdog may expire before a slow device loads all code.
// Once startup succeeds, the common blocking retry cover has no lifetime left.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
const completed = async(p,label) => {
  let timer;
  try {return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' did not complete')),15000);})]);}
  finally{clearTimeout(timer);}
};
async function bootRecovery(browser, seed=216) {
  const failures=[];
  for(const mode of ['healthy','slow-title','slow-ident','never-loaded']){
    const page=await browser.newPage({viewport:{width:844,height:390}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    let release, requested;
    const gate=new Promise(r=>release=r), request=new Promise(r=>requested=r);
    try{
      const epoch=new Date('2026-01-01T00:00:00Z');
      await page.clock.install({time:epoch});
      await page.clock.pauseAt(new Date(+epoch+100));
      await page.addInitScript(()=>{
        let watchdog, boot;
        window.__watchdogReady=new Promise(r=>watchdog=r);
        window.__bootReady=new Promise(r=>boot=r);
        Object.defineProperty(window,'__rtsBooted',{configurable:true,get(){return this.__bootRecoveryValue;},set(v){this.__bootRecoveryValue=v;if(v)boot();}});
        const later=window.setTimeout;
        window.setTimeout=function(fn,delay,...args){
          const id=later(fn,delay,...args);
          if(delay===12000){window.__watchdogAt=performance.now();watchdog();}
          return id;
        };
        // Fonts themselves are not the resource delayed by this fixture.
        document.fonts.load=()=>Promise.resolve([]);
      });
      if(mode!=='healthy') await page.route('**/src/main.js',async r=>{requested();await gate;await r.continue().catch(()=>{});});
      await page.goto(BASE+'?nosw&noscene&norender&lang=ko&seed='+seed+(mode==='slow-ident'?'':'&notitle'),{waitUntil:'commit'});
      await completed(page.evaluate(()=>window.__watchdogReady),'watchdog registration');
      const status=()=>page.evaluate(()=>{
        const cover=document.querySelector('#fail'),title=document.querySelector('#title');
        return {booted:!!window.__rtsBooted,cover:!!cover&&getComputedStyle(cover).display!=='none',
          retry:!!cover?.querySelector('button'),title:!!title&&!title.classList.contains('hidden'),
          ident:!!document.querySelector('#ident'),at:performance.now()};
      });
      if(mode!=='healthy'){
        await completed(request,'module request');
        const elapsed=await page.evaluate(()=>performance.now()-window.__watchdogAt);
        const remaining=12000-elapsed;
        assert.ok(remaining>1,'watchdog already ran');
        await page.clock.fastForward(remaining-1);
        assert.equal((await status()).cover,false,'watchdog ran before 12 seconds');
        await page.clock.fastForward(1);
        const timedOut=await status();
        assert.equal(timedOut.booted,false);assert.equal(timedOut.cover,true);assert.equal(timedOut.retry,true);
        if(mode==='never-loaded'){assert.deepEqual(errors,[]);console.log('boot recovery',seed,mode,'ok',JSON.stringify(timedOut));continue;}
        release();
      }
      await completed(page.evaluate(()=>window.__bootReady),'successful late boot');
      if(mode==='slow-ident'){
        const first=await status();
        assert.equal(first.cover,false,'startup retry cover still blocks ident after boot');
        assert.equal(first.ident,true);assert.equal(first.title,false);
        await page.evaluate(()=>{window.__rts.AU.init=()=>{};document.querySelector('#ident').dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));});
        await page.clock.runFor(3400);
      }
      const done=await status();
      assert.equal(done.booted,true);
      assert.equal(done.cover,false,'startup retry cover still blocks the game after boot');
      assert.equal(done.retry,false,'retired retry control remains mounted');
      assert.equal(done.title,true);
      const playable=await page.evaluate(()=>{
        const button=document.querySelector('#mOpt'),r=button.getBoundingClientRect();
        const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        if(!hit||!button.contains(hit))return {hit:hit?.id||hit?.tagName,opened:false};
        const e=new MouseEvent('click',{bubbles:true});button.dispatchEvent(e);
        return {opened:!document.querySelector('#opts').classList.contains('hidden')};
      });
      assert.equal(playable.opened,true,JSON.stringify(playable));assert.deepEqual(errors,[]);
      console.log('boot recovery',seed,mode,'ok',JSON.stringify(done));
    }catch(e){
      const got=await page.evaluate(()=>({booted:!!window.__rtsBooted,cover:document.querySelector('#fail')?.style.display,titleHidden:document.querySelector('#title')?.classList.contains('hidden')})).catch(()=>({}));
      console.log('boot recovery',seed,mode,'FAIL',e.message,JSON.stringify(got));failures.push({mode,seed,message:e.message,got,errors});
    }finally{release();await page.close();}
  }
  assert.deepEqual(failures,[],'late startup recovery');
}
module.exports=bootRecovery;
if(require.main===module){const {chromium}=require('playwright-core');(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});try{await bootRecovery(b);}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});}
