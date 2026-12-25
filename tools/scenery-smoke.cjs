// The four seasons, the painting of a finished game and the instruments. Serve the checkout on port 8231, then:
// node tools/scenery-smoke.cjs (also run at the end of browser-smoke.cjs)
const assert = require('node:assert/strict');
async function scenery(browser) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, locale: 'ko-KR' });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (/Shader Error/.test(m.text())) errors.push(m.text().slice(0, 400)); });
  try {
    await page.goto('http://127.0.0.1:8231/?notitle&nosw&noscene&seed=31', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__rtsBooted, null, { timeout: 120000 });
    // the season is drawn by lot: all four come round, and a game taken up again keeps its own
    const met = await page.evaluate(() => { const r = window.__rts, seen = []; for (let i = 0; i < 60 && (i < 6 || new Set(seen).size < 4); i++) { r.newGame('ai', false, { opp: r.OPPONENTS[i % 5] }); seen.push(r.world.season); } r.newGame('ai', true, { opp: r.OPPONENTS[0], replay: true }); return { seen, again: r.world.season }; });
    assert.equal(new Set(met.seen).size, 4, 'a season never came: ' + met.seen);
    assert.equal(met.again, met.seen.at(-1), 'a game taken up again changed its season');
    // the scoreboard leaves the whole board in view: no corner of the field lies under either side of it
    const covered = await page.evaluate(() => { const r = window.__rts, low = Math.max(...['sideL', 'sideR'].map((id) => document.getElementById(id).getBoundingClientRect().bottom)); return [[40, 40], [900, 40], [1760, 40]].filter(([x, y]) => r.scr(x, y)[1] < low); });
    assert.deepEqual(covered, [], 'the scoreboard covers the far edge of the board');
    // the picture comes back after the phone has taken the drawing context away
    await page.evaluate(() => { const e = window.__rts.renderer.getContext().getExtension('WEBGL_lose_context'); e.loseContext(); setTimeout(() => e.restoreContext(), 200); });
    await page.waitForFunction(() => !window.__rts.renderer.getContext().isContextLost(), null, { timeout: 30000 }); await page.waitForTimeout(500);
    // a finished game becomes a painting: small on the result, large on a touch, and Back returns to the result
    await page.evaluate(() => { const r = window.__rts; for (let i = 0; i < 90; i++) r.step(1 / 30); r.endGame(0, 'score'); });
    await page.locator('#rPic').waitFor({ state: 'visible', timeout: 60000 }); await page.waitForTimeout(700);
    await page.tap('#rPic'); await page.locator('#picture').waitFor({ state: 'visible' });
    const ink = await page.evaluate(() => { const c = document.getElementById('picCv'), d = c.getContext('2d').getImageData(c.width * 0.1 | 0, c.height * 0.3 | 0, c.width * 0.6 | 0, c.height * 0.4 | 0).data; const seen = new Set(); for (let i = 0; i < d.length; i += 400) seen.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)); return seen.size; });
    assert.ok(ink > 12, 'the painting of the finished game is blank'); await page.waitForTimeout(700);
    await page.tap('#picture [data-back]'); await page.locator('#over').waitFor({ state: 'visible' });
    // every drum and string is there within a few seconds of the first touch
    await page.evaluate(() => { window.__rts.AU.init(); });
    await page.waitForFunction(() => { const A = window.__rts.AU; return ['buk', 'kung', 'deok', 'deong', 'wood', 'kkwaeng', 'jing'].every((k) => A.drums[k]) && Object.keys(A.ks).length >= 23; }, null, { timeout: 20000 });
    assert.deepEqual(errors, []); console.log('scenery: seasons, scoreboard, restored context, painting and instruments ok');
  } finally { await page.close(); }
  // in the app, whose web view cannot share, the scroll goes to the phone's share sheet as a JPEG file
  const app = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  try {
    await app.addInitScript(() => { window.sent = []; window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { Filesystem: { writeFile: async (o) => { window.sent.push([o.path, o.directory, atob(o.data).slice(0, 3)]); return { uri: 'file:///cache/' + o.path }; } }, Share: { share: async (o) => { window.sent.push(o.files); } } } }; });
    await app.goto('http://127.0.0.1:8231/?notitle&nosw&noscene&lang=ko&seed=31', { waitUntil: 'domcontentloaded' }); await app.waitForFunction(() => window.__rtsBooted, null, { timeout: 120000 });
    await app.evaluate(() => { const r = window.__rts; r.newGame('ai', false, { opp: r.OPPONENTS[0] }); r.step(1 / 30); r.endGame(0, 'score'); });
    await app.locator('#rPic').waitFor({ state: 'visible', timeout: 60000 }); await app.waitForTimeout(700); await app.tap('#rPic'); await app.locator('#picSave').waitFor({ state: 'visible' }); await app.waitForTimeout(700);
    assert.equal(await app.textContent('#picSave'), '보내기'); await app.tap('#picSave'); await app.waitForFunction(() => window.sent.length === 2);
    assert.deepEqual(await app.evaluate(() => window.sent), [['sudam-scroll.jpg', 'CACHE', '\xff\xd8\xff'], ['file:///cache/sudam-scroll.jpg']]);
  } finally { await app.close(); }
}
module.exports = scenery;
if (require.main === module) { const { chromium } = require('playwright-core'); (async () => { const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); try { await scenery(b); } finally { await b.close(); } })().catch((e) => { console.error(e); process.exit(1); }); }
