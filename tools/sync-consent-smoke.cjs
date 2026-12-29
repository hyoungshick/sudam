// Progress is kept on the server only after the player was told what that means and pressed once more: also right after the
// game was opened (a clock that starts at zero must not count as the first press), and not while the server does not offer it.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
async function syncConsent(browser) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 650 } }), errors = [], calls = [];
  let progress = false, offered = false; page.on('pageerror', (e) => errors.push(e.message));
  const player = () => ({ id: 7, state: 'ok', nick: 'Fixture', nickFree: true, progress, rating: { r: 1500, rd: 350, games: 0 } });
  try {
    await page.addInitScript(() => localStorage.setItem('sudam.session', JSON.stringify({ refresh: 'fixture-refresh', id: 7 })));
    await page.route('**/sync-fixture/**', async (route) => {
      const r = route.request(), p = new URL(r.url()).pathname.split('/sync-fixture')[1], m = r.method(); if (p.startsWith('/me/progress')) calls.push(m + ' ' + p);
      if (p === '/me/progress/on') progress = true; if (m === 'DELETE') progress = false;
      await route.fulfill({ json: p === '/config' ? { v: 2, legal: {}, progress: offered } : p === '/auth/refresh' ? { access: 'a', refresh: 'fixture-refresh', player: player() } : p === '/rooms' ? { rooms: [] } : p === '/me/games' ? { games: [], record: { rated: { w: 0, l: 0, d: 0 } } } : p === '/me/progress' && m === 'POST' ? { v: 2, g: 1, took: true } : { player: player() } });
    });
    const open = async () => { await page.goto(BASE + '?notitle&nosw&noscene&norender&seed=1&api=' + encodeURIComponent(new URL('sync-fixture', BASE).href)); await page.waitForFunction(() => window.__rtsBooted); await page.evaluate(() => window.__rts.ui.openOnline()); await page.waitForFunction(() => document.getElementById('nLobby').classList.contains('on')); await page.click('#nAcctBtn'); };
    await open(); assert.equal(await page.locator('#nSync').isVisible(), false, 'offered before the policy that allows it is in force');
    offered = true; await open(); await page.evaluate(() => { performance.now = () => 1; }); // (as if pressed the moment the game opened)
    await page.click('#nSync'); await page.waitForTimeout(300); assert.deepEqual([progress, calls], [false, []], 'kept without the player having been told'); assert.ok((await page.textContent('#nMsg')).length > 30);
    await page.click('#nSync'); await page.waitForFunction(() => window.__rts.ACC.player.progress === true); assert.equal(calls[0], 'POST /me/progress/on');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('sudam.sync') || '{}').v === 2);
    await page.click('#nSync'); await page.waitForFunction(() => window.__rts.ACC.player.progress === false); assert.ok(calls.includes('DELETE /me/progress')); assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
module.exports = syncConsent;
if (require.main === module) { const { chromium } = require('playwright-core'); (async () => { const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); try { await syncConsent(b); console.log('sync consent ok'); } finally { await b.close(); } })().catch((e) => { console.error(e); process.exitCode = 1; }); }
