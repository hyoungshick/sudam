// Seeded lifecycle and input stress. Serve checkout on port 8231; run with Chromium.
const assert = require('node:assert/strict');
async function lifecycleStress(browser, seeds = 20) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  try {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const total = {};
    for (let seed = 1; seed <= seeds; seed++) {
      if (seed % 2) {
        await page.goto('http://127.0.0.1:8231/?notitle&nosw&noscene&seed=' + seed, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.__rtsBooted && window.__rts.renderer.info.render.calls > 0);
      }
      await page.evaluate(mode => {
        const r = window.__rts;
        r.newGame(mode, true, { opp: r.OPPONENTS[0] });
        r.G.aiOn = false;
      }, seed % 2 ? 'ai' : '2p');
      await page.waitForFunction(() => performance.now() - window.__rts.G.readyAt > 550);
      const result = await page.evaluate(seed => {
        const r = window.__rts, canvas = document.querySelector('#c'), g = r.G;
        let s = seed, paused = false;
        const rnd = n => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) % n; };
        const active = new Map(), trace = [], counts = {};
        const fire = (type, id, p) => canvas.dispatchEvent(new PointerEvent(type, { pointerId:id, pointerType:'touch', clientX:p[0], clientY:p[1], bubbles:true }));
        const point = () => {
          const tm = g.mode === '2p' ? rnd(2) : 0, k = g.sides[tm].king;
          return r.scr(k.x + (tm ? -1 : 1) * (60 + rnd(160)), k.y + rnd(261) - 130);
        };
        const check = (condition, what) => { if (!condition) throw new Error(JSON.stringify({seed, what, trace:trace.slice(-20)})); };
        for (let i = 0; i < 100; i++) {
          const a = rnd(10), id = 10 + rnd(4), p = active.get(id), record = [i,a,id,!!p,paused];
          trace.push(record);
          const count = key => counts[key] = (counts[key] || 0) + 1;
          if (a <= 2 && !p && !paused) {
            const pos = point(); active.set(id,pos); fire('pointerdown',id,pos); count('down');
            if (g.holds.has(id)) count('realHold');
          } else if (a === 3 && p) {
            const pos = rnd(3) === 0 ? [-100,-100] : point();
            active.set(id,pos); fire('pointermove',id,pos); count('move');
          } else if (a >= 4 && a <= 6 && p) {
            const type = ['pointerup','pointercancel','lostpointercapture'][a-4];
            const old = [...g.holds.keys()].filter(key => key !== id);
            fire(type,id,p); active.delete(id); count(type);
            check(!g.holds.has(id), 'released pointer still held');
            check(old.every(key => g.holds.has(key)), 'another finger cancelled');
          } else if (a === 7) {
            r.onBack(); paused = !paused; count(paused ? 'pause':'resume');
            if (paused) check(g.holds.size === 0 && !g.cmds.some(Boolean),'pause left input active');
          } else if (a === 8 && !paused) {
            window.dispatchEvent(new Event('blur')); count('blur');
            check(g.holds.size === 0 && !g.cmds.some(Boolean),'blur left input active');
          } else if (a === 9 && !paused) {
            const time = g.time; for (let t=0;t<5;t++) r.step(1/30); count('tick');
            check(g.time > time,'unpaused game clock stalled');
          }
          check(g.sides.every(side => [side.ki, side.king.x,side.king.y,side.king.hp].every(Number.isFinite)),'non-finite game state');
          check(g.soldiers.every(sol => Number.isFinite(sol.x) && Number.isFinite(sol.y)),'non-finite soldier coordinates');
        }
        for (const [id,p] of active) fire('pointercancel',id,p);
        check(g.holds.size === 0 && !g.cmds.some(Boolean),'final cleanup left input active');
        // Restart after pause/resume, with any queued old releases still harmless.
        if (paused) r.onBack();
        r.newGame(g.mode,true,{opp:r.OPPONENTS[0]});
        for (const [id,p] of active) fire('pointerup',id,p);
        check(r.G !== g && r.G.holds.size === 0 && !r.G.cmds.some(Boolean),'old releases leaked into restart');
        return counts;
      }, seed);
      for (const [k,v] of Object.entries(result)) total[k] = (total[k] || 0) + v;
      console.log('seed',seed,JSON.stringify(result));
      assert.deepEqual(errors, []);
    }
    assert.ok(total.realHold > 0 && total.pointercancel > 0 && total.lostpointercapture > 0 && total.pause > 0 && total.blur > 0);
    console.log(seeds * 100 + ' seeded steps',total);
  } finally { await page.close(); }
}
module.exports = lifecycleStress;
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
      args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
    try { await lifecycleStress(browser); } finally { await browser.close(); }
  })().catch(e => { console.error(e); process.exitCode = 1; });
}
