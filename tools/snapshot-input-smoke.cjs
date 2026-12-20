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
        R.NET.full = true; R.netHostTick(1);
        R.NET.link = { open: true, send(m) { sent.push(m); }, close() {} };
        R.netStart('guest', seed); R.netApply(frame);
        const down = (i, px, py, at) => R.pressAt(i, px, py, false, px, py, at);
        down(1, x, y, 1000); R.releaseAt(1, false, 1040);
        const pick = down(2, x, y, 1100);
        if (!duringPick) R.releaseAt(2, false, 1140);
        // This complete frame is from the same match, already queued on the wire.
        R.netApply(frame);
        if (duringPick) R.releaseAt(2, false, 1140);
        const action = down(3, x - 150, y + 40, 1600);
        R.releaseAt(3, false, 1640);
        const leads = sent.filter(m => m.t === 'lead').length;
        return { seed, pick, action, leads };
      }, {seed, duringPick}));
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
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
