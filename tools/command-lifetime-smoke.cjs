// A charge replaces a concurrent band drag. A late browser lift from the
// retired gesture must never recreate a pick, a move or learned progress.
const assert = require('node:assert/strict');
const BASE=process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
module.exports = async function commandLifetime(browser) {
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try {
    await page.goto(BASE+'?notitle&nosw&noscene&seed=11',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__rtsBooted&&window.__rts.renderer.info.render.calls>0);
    const cases=await page.evaluate(()=>{
      const r=window.__rts,canvas=document.getElementById('c'),out=[];
      const saved=()=>JSON.stringify({active:!!r.G.cmds[0],cmd:r.G.stats.cmd,selected:!!r.G.sel,tap:r.G.tap.t,learn:localStorage.getItem('sudam.learn')});
      const emit=(type,id,p)=>canvas.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',clientX:p[0],clientY:p[1],bubbles:true}));
      for(const kind of ['charge','failedCharge','endCommand','normal']) for(const dragged of [false,true]){
        r.newGame('ai',true,{opp:r.OPPONENTS[0]}); r.G.aiOn=false;
        const k=r.G.sides[0].king,enemy=r.G.sides[1].king,x=k.x+90,y=k.y,p=r.scr(x,y),at=performance.now();
        r.scenarioAPI().group(0,x,y,6,'hold','command');
        if(kind==='charge')r.scenarioAPI().group(0,enemy.x-120,enemy.y,6,'hold','attack');
        r.pressAt(11,x,y,false,...p,at-240);r.releaseAt(11,false,at-200);
        if(r.pressAt(12,x,y,false,...p,at-160)!=='pick'||!r.G.cmds[0])throw Error('fixture did not pick');
        if(dragged)r.moveAt(12,x+80,y+30);
        if(kind==='charge'||kind==='failedCharge'){
          const q=r.scr(enemy.x,enemy.y);
          r.pressAt(13,enemy.x,enemy.y,false,...q,at-120);r.releaseAt(13,false,at-100);
          if(r.pressAt(14,enemy.x,enemy.y,false,...q,at-80)!=='charge')throw Error('fixture did not charge');
          r.releaseAt(14,false,at-40);
        }
        if(kind==='endCommand')r.endCmd(0,true);
        const before=saved(),q=dragged?r.scr(x+100,y+30):p;
        if(dragged)emit('pointermove',12,q);
        emit('pointerup',12,q);
        const after=saved(),a=JSON.parse(after);
        out.push({kind,dragged,before,after,ok:kind==='normal'?!a.active&&(dragged?a.cmd===1:!!a.selected):!JSON.parse(before).active&&before===after});
      }
      // A retired owner's cancellation is also stale. A guest must not
      // emit a late `le` (which could terminate another command on the host),
      // and a separate finger's active seal must remain available.
      for(const type of ['pointerup','pointercancel','lostpointercapture']) for(const ended of ['charge','failedCharge','directEnd']) {
        const sent=[];
        r.NET.link={open:true,waiting:0,send:m=>sent.push(m),sendBin(){},close(){}};
        r.netStart('guest',11); r.G.aiOn=false;
        const tm=r.ME,k=r.G.sides[tm].king,enemy=r.G.sides[1-tm].king,x=k.x-90,y=k.y,p=r.scr(x,y),at=performance.now();
        r.scenarioAPI().group(tm,x,y,6,'hold','command');
        if(ended==='charge') r.scenarioAPI().group(tm,enemy.x+120,enemy.y,6,'hold','attack');
        r.pressAt(21,x,y,false,...p,at-240); r.releaseAt(21,false,at-200);
        if(r.pressAt(22,x,y,false,...p,at-160)!=='pick'||!r.G.cmds[tm]) throw Error('guest fixture did not pick');
        r.moveAt(22,x-80,y+30);
        // An unrelated seal stays active through command retirement and loss of capture.
        let hold=null;
        for(let dx=50;dx<=300&&!hold;dx+=25) for(let dy=-180;dy<=180&&!hold;dy+=30) {
          const xx=k.x-dx,yy=k.y+dy;
          if(r.canPlace(tm,xx,yy)) {r.beginHold(25,tm,xx,yy);hold=r.G.holds.get(25);}
        }
        if(!hold) throw Error('guest seal fixture unavailable');
        if(ended==='directEnd') r.endCmd(tm,true);
        else {
          const q=r.scr(enemy.x,enemy.y);
          r.pressAt(23,enemy.x,enemy.y,false,...q,at-120);r.releaseAt(23,false,at-100);
          if(r.pressAt(24,enemy.x,enemy.y,false,...q,at-80)!=='charge') throw Error('guest fixture did not charge');
          r.releaseAt(24,false,at-40);
        }
        const snap=()=>JSON.stringify({active:!!r.G.cmds[tm],cmd:r.G.stats.cmd,sel:!!r.G.sel,tap:r.G.tap.t,sent:sent.map(m=>m.t),learn:localStorage.getItem('sudam.learn'),seal:r.G.holds.get(25)===hold});
        const before=snap();emit('pointermove',22,r.scr(x-100,y+30));emit(type,22,p);const after=snap();
        const a=JSON.parse(after);
        out.push({kind:'guest/'+ended+'/'+type,dragged:true,before,after,ok:!a.active&&a.seal&&before===after});
        emit('pointercancel',25,r.scr(hold.x,hold.y));
        if(r.G.holds.has(25)||sent.at(-1)?.t!=='hc')throw Error('independent seal could not be cancelled normally');
      }
      return out;
    });
    assert.deepEqual(errors,[]);
    for(const c of cases)console.log('seed 11',c.kind,c.dragged?'drag':'pick',c.ok?'ok':'FAIL');
    assert.deepEqual(cases.filter(c=>!c.ok),[],'retired finger changed a command or a normal lift stopped working');
  }finally{await page.close();}
};
if(require.main===module){
  const {chromium}=require('playwright-core');
  (async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try{await module.exports(browser);}finally{await browser.close();}
  })().catch(e=>{console.error(e);process.exitCode=1;});
}
