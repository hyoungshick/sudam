const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';

// A deterministic order walk through the actual tutorial and pause/restart
// UI. Hold guide audio so its text must wait. The dead game's timer must not
// remove the same key from the living game's pending guide set.
module.exports = async function tutorLifetime(browser, seed) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, locale: 'ko-KR' });
  try {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(BASE + '?notitle&nosw&noscene&seed=' + seed);
    await page.waitForFunction(() => window.__rtsBooted && window.__rts.renderer.info.render.calls > 0);
    await page.evaluate(() => {
      const r = window.__rts;
      r.startScenario(r.SCENARIOS.findIndex(s => s.id === 'd-board'), true);
    });
    await page.waitForFunction(() => window.__rts.scenarioAPI().heard('dr.board.1'));
    const result = await page.evaluate(seed => {
      const r = window.__rts, key = 'dr.board.1', next = seed % 2 ? key : 'dr.board.2';
      let now = performance.now(), id = 1e6, timers = new Map();
      const st = window.setTimeout, ct = window.clearTimeout, perfNow = Object.getOwnPropertyDescriptor(performance, 'now'), wait = r.AU.voiceWait;
      Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
      window.setTimeout = (fn, ms, ...args) => { const k = ++id; timers.set(k, {at: now + ms, fn: () => fn(...args)}); return k; };
      window.clearTimeout = k => { if (k > 1e6) timers.delete(k); else ct(k); };
      function advance(ms) {
        const end = now + ms;
        while (true) {
          const t = [...timers].filter(([, x]) => x.at <= end).sort((a,b) => a[1].at-b[1].at)[0];
          if (!t) break;
          now = t[1].at; timers.delete(t[0]); t[1].fn();
        }
        now = end;
      }
      try {
        const start = now;
        // Cancel any boot-time tutor in a fresh scenario and control only
        // timers scheduled synchronously by the interactions below.
        r.startScenario(r.SCENARIOS.findIndex(s => s.id === 'd-board'), true);
        r.AU.voiceWait = () => 1;
        const a = r.scenarioAPI(), old = r.G;
        a.say(key, {sticky:true, next:true, quiet:true});
        const oldWaiting = a.speaking();
        advance(100);
        // Actual controls, with their shared screen-ownership rule.
        document.querySelector('#btnPause').click();
        document.querySelector('#pRestart').click();
        const b = r.scenarioAPI();
        r.AU.voiceWait = () => 2;
        b.say(next, {sticky:true, next:true, quiet:true, again:true});
        const newWaiting = b.speaking();
        advance(1100);
        const afterOld = { waiting:b.speaking(), shown:r.G.tutor?.key ?? null, nextVisible:!document.querySelector('#tutorNext').classList.contains('hidden') };
        // drill.tick repeats tell(..., again:true) while the guide has no line.
        // This re-request must coalesce with the already pending line.
        b.say(next, {sticky:true, next:true, quiet:true, again:true});
        r.AU.voiceWait = () => 0;
        advance(1050);
        const afterNew = { shown:r.G.tutor?.key ?? null, nextVisible:!document.querySelector('#tutorNext').classList.contains('hidden') };
        const at = r.G.tutor?.at;
        advance(1100);
        const repeated = r.G.tutor?.at !== at;
        const trace = { repeated, seed, sameKey:key===next, oldEnded:!old.life.alive, newAlive:r.G.life.alive, oldWaiting, newWaiting, afterOld, afterNew, expected:next, elapsed:now-start };
        return trace;
      } finally {
        r.AU.voiceWait = wait;
        window.setTimeout = st; window.clearTimeout = ct;
        if (perfNow) Object.defineProperty(performance,'now',perfNow); else delete performance.now;
      }
    }, seed);
    assert.ok(result.oldEnded && result.newAlive && result.oldWaiting && result.newWaiting, JSON.stringify(result));
    assert.deepEqual(result.afterOld, { waiting:true, shown:null, nextVisible:false }, JSON.stringify(result));
    assert.deepEqual(result.afterNew, { shown:result.expected, nextVisible:true }, JSON.stringify(result));
    assert.equal(result.repeated, false, JSON.stringify(result));
    assert.deepEqual(errors, []);
    return result;
  } finally { await page.close(); }
};
