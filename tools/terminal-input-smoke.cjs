// A score/king decision can arrive between pointerdown and pointerup.
// Exercise the browser's real release handler, not a mocked end-of-match UI.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
module.exports = async function terminalInput(browser) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(BASE + '?notitle&nosw&noscene&seed=11', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__rtsBooted && window.__rts.renderer.info.render.calls > 0);
    const results = await page.evaluate(() => {
      const r = window.__rts, canvas = document.getElementById('c'), cases = [];
      const saved = () => ({ stats: { ...r.G.stats }, selected: !!r.G.sel, tap: r.G.tap.t, learn: localStorage.getItem('sudam.learn') });
      for (const lesson of [false, true]) for (const dragged of [false, true]) for (const ended of [false, true]) {
        if (lesson) r.newGame('ai', true, { scenario: r.SCENARIOS.find(s => s.id === 'first-game') });
        else r.newGame('ai', true, { opp: r.OPPONENTS[0] });
        r.G.aiOn = false;
        const k = r.G.sides[0].king, x = k.x + 90, y = k.y, p = r.scr(x, y), at = performance.now();
        r.scenarioAPI().group(0, x, y, 6, 'hold', 'terminal');
        r.pressAt(101, x, y, false, ...p, at - 120); r.releaseAt(101, false, at - 80);
        const action = r.pressAt(102, x, y, false, ...p, at);
        if (action !== 'pick' || !r.G.cmds[0]) throw Error('fixture did not pick a band');
        if (dragged) r.moveAt(102, x + 80, y + 30);
        if (ended) r.endGame(0, 'score');
        const before = saved();
        const q = dragged ? r.scr(x + 80, y + 30) : p;
        canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 102, pointerType:'touch', clientX:q[0], clientY:q[1], bubbles:true }));
        const after = saved();
        cases.push({ lesson, dragged, ended, before, after });
      }
      return cases;
    });
    const failures = [];
    for (const c of results) {
      if (c.ended ? JSON.stringify(c.before) !== JSON.stringify(c.after) : c.dragged ? c.after.stats.cmd !== c.before.stats.cmd + 1 : !c.after.selected) failures.push(c);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, [], 'seed 11: finished match accepted a lift or normal release was lost');
    console.log('terminal input: seed 11, 4 ended and 4 live releases ok');
  } finally { await page.close(); }
};
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    try { await module.exports(browser); } finally { await browser.close(); }
  })().catch(e => { console.error(e); process.exitCode = 1; });
}
