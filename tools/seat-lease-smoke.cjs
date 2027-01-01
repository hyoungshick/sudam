// Two real pages at one origin share the saved seat and Web Locks.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
async function seatLease(browser) {
  const context = await browser.newContext({viewport:{width:844,height:390}});
  try {
    const pages = await Promise.all([context.newPage(), context.newPage()]);
    // Boot sequentially to keep renderer startup independent of the race.
    // Only the two seat claims below run concurrently.
    for (const p of pages) {
      await p.goto(BASE+'?notitle&nosw&norender&noscene&seed=71',{waitUntil:'domcontentloaded'});
      await p.waitForFunction(() => window.__rtsBooted);
    }
    await pages[0].evaluate(() => localStorage.setItem('sudam.seat',JSON.stringify({at:Date.now(),key:'old',code:'SEAT01',role:'guest',seed:71})));
    const result = await Promise.all(pages.map(p => p.evaluate(async () => !!await window.__rts.seatLeft())));
    console.log('seat lease browser:',JSON.stringify(result));
    assert.equal(result.filter(Boolean).length,1,'both pages claim one saved seat');
    const owner = pages[result[0]?0:1], other = pages[result[0]?1:0];
    const kept = await other.evaluate(async () => {
      const R=window.__rts; R.netStart('guest',72); R.NET.seat='other'; R.NET.code='SEAT02';
      R.keepSeat();
      // Wait for the actual lock request, not a fixed sleep.
      await navigator.locks.request('sudam.seat',{ifAvailable:true},()=>{});
      const before=JSON.parse(localStorage.getItem('sudam.seat')||'null')?.key;
      R.newGame('ai',true);
      const after=JSON.parse(localStorage.getItem('sudam.seat')||'null')?.key;
      return {before,after};
    });
    assert.deepEqual(kept,{before:'old',after:'old'});
    await owner.evaluate(()=>{const R=window.__rts;R.NET.role='guest';R.newGame('ai',true);});
    assert.equal(await other.evaluate(()=>localStorage.getItem('sudam.seat')),null);
    await other.evaluate(()=>localStorage.setItem('sudam.seat',JSON.stringify({at:Date.now(),key:'new',code:'SEAT03',role:'guest',seed:73})));
    assert.equal(await other.evaluate(async()=> (await window.__rts.seatLeft())?.key),'new');
    console.log('seat lease browser: exclusive recovery, write/delete isolation and release ok');
  } finally { await context.close(); }
}
module.exports=seatLease;
require('./alone.cjs')(module,seatLease);
