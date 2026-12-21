// Focused board controls must own their activation keys even while a
// tutorial line offers the same keys as a shortcut.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
module.exports = async function tutorKeyRouting(browser, seed = 109) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 650 } });
  const errors = [], cases = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(BASE + '?notitle&nosw&noscene&seed=' + seed, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__rtsBooted);
    const start = async () => {
      await page.evaluate(() => {
        const r = window.__rts;
        r.startScenario(r.SCENARIOS.findIndex(s => s.id === 'd-board'), true);
      });
      await page.waitForFunction(() => {
        const G = window.__rts.G;
        return G.scState.i === 0 && !document.querySelector('#tutorNext').classList.contains('hidden') &&
          performance.now() - G.scState.at > 550;
      });
    };
    const observe = () => page.evaluate(() => {
      const r = window.__rts;
      return { next: !!r.G.tutorNextAt, pause: !document.querySelector('#pause').classList.contains('hidden'), sound: r.AU.on };
    });
    const check = (name, got, expected) => cases.push({ name, got, expected, ok: JSON.stringify(got) === JSON.stringify(expected) });
    for (const key of ['Enter', 'Space']) {
      for (const id of ['btnPause', 'btnSound', 'tutorNext', null]) {
        await start();
        const before = await observe();
        // Focus only, not click: a keyboard user chooses the HUD button
        // with Tab, and activation must not also advance the lesson.
        if (id) await page.locator('#' + id).focus();
        else await page.evaluate(() => document.activeElement.blur());
        await page.keyboard.press(key);
        const expected = { next: !id || id === 'tutorNext', pause: id === 'btnPause', sound: id === 'btnSound' ? !before.sound : before.sound };
        check(key + '/' + (id || 'board shortcut'), await observe(), expected);
      }
    }
    await start();
    const before = await observe();
    await page.locator('#tutorNext').dispatchEvent('pointerdown');
    check('touch Next', await observe(), { ...before, next: true });
    await start();
    await page.click('#btnPause');
    const paused = await observe();
    await page.locator('#tutorNext').dispatchEvent('pointerdown');
    await page.locator('#tutorNext').dispatchEvent('keydown', { key: 'Enter' });
    check('covered Next ignored', await observe(), paused);
    console.log('tutor key routing seed ' + seed + ': ' + JSON.stringify(cases));
    assert.deepEqual(errors, []);
    assert.ok(cases.every(c => c.ok), 'focused control or tutorial shortcut routed incorrectly');
  } finally { await page.close(); }
};
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
    try { await module.exports(browser); } finally { await browser.close(); }
  })().catch(e => { console.error(e); process.exitCode = 1; });
}
