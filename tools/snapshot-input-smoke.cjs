// A reconnecting guest can select a band before the host's full board arrives.
// Run the real browser game with an in-process wire fixture; no waiting for
// an arbitrary network delay, deliver the saved frame between the two inputs.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
async function snapshotInput(browser) {
  const cases = [];
  for (const [seed, duringPick] of [[11, false], [12, true]]) {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
      await page.goto(BASE + '?notitle&nosw&noscene&seed=' + seed);
      await page.waitForFunction(() => window.__rtsBooted && window.__rts.renderer.info.render.calls > 0);
      cases.push(await page.evaluate(({seed, duringPick}) => {
        const R = window.__rts, sent = [];
        let frame;
        R.NET.link = { open: true, waiting: 0, send() {}, sendBin(b) { frame = b; }, close() {} };
        R.netStart('host', seed);
        const k = R.G.sides[1].king, x = k.x - 90, y = k.y;
        R.scenarioAPI().group(1, x, y, 6, 'hold', 'pick');
        R.NET.full = true; R.netHostTick(1); const initial = frame;
        R.NET.full = true; R.netHostTick(1); const refresh = frame;
        R.NET.link = { open: true, send(m) { sent.push(m); }, close() {} };
        R.netStart('guest', seed); R.netApply(initial);
        const down = (i, px, py, at) => R.pressAt(i, px, py, false, px, py, at);
        down(1, x, y, 1000); R.releaseAt(1, false, 1040);
        const pick = down(2, x, y, 1100);
        if (!duringPick) R.releaseAt(2, false, 1140);
        // A duplicate must be harmless, and a NEW full frame must
        // preserve the identity of the soldiers in the player's hand.
        R.netApply(initial); R.netApply(refresh);
        if (duringPick) R.releaseAt(2, false, 1140);
        const action = down(3, x - 150, y + 40, 1600);
        R.releaseAt(3, false, 1640);
        const leads = sent.filter(m => m.t === 'lead').length;
        return { seed, pick, action, leads };
      }, {seed, duringPick}));
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  // A dropped delta containing a new band cannot be replaced by later
  // deltas. A complete refresh must restore it in the actual renderer.
  const page = await browser.newPage({ viewport:{width:844,height:390}, hasTouch:true, isMobile:true });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(BASE + '?notitle&nosw&noscene&seed=13');
    await page.waitForFunction(() => window.__rtsBooted && window.__rts.renderer.info.render.calls > 0);
    const continuity = await page.evaluate(() => {
      const R=window.__rts, sent=[]; let frame;
      R.NET.link={open:true,waiting:0,send(){},sendBin(b){frame=b;},close(){}};
      R.netStart('host',13); R.netHostTick(1); const first=frame;
      const k=R.G.sides[1].king; R.scenarioAPI().group(1,k.x-90,k.y,6,'hold','lost band');
      R.netHostTick(1); // skip this frame
      R.netHostTick(1); const delta=frame;
      R.NET.full=true; R.netHostTick(1); const full=frame, count=R.G.soldiers.length;
      R.NET.link={open:true,send(m){sent.push(m);},close(){}};
      R.netStart('guest',13); R.netApply(first);
      const n=R.NET.n, ids=R.G.soldiers.length;
      R.netApply(delta); R.netApply(delta);
      const pending=R.NET.n===n && R.G.soldiers.length===ids && sent.filter(m=>m.t==='full').length===1;
      R.netApply(full); R.netApply(delta);
      return {pending, recovered:R.G.soldiers.length===count && R.NET.n===4 && !R.NET.full};
    });
    console.log('browser snapshot continuity seed 13:', JSON.stringify(continuity));
    assert.deepEqual(continuity,{pending:true,recovered:true});
    assert.deepEqual(errors,[]);
  } finally { await page.close(); }
  console.log('browser snapshot input:', JSON.stringify(cases));
  assert.deepEqual(cases, [
    { seed: 11, pick: 'pick', action: 'move', leads: 2 },
    { seed: 12, pick: 'pick', action: 'move', leads: 2 },
  ]);
}
module.exports = snapshotInput;
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    try { await snapshotInput(browser); } finally { await browser.close(); }
  })().catch(e => { console.error(e); process.exitCode = 1; });
}
