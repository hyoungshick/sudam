// Nickname editing belongs to one lobby visit; a successful account write
// remains authoritative even when the visit that submitted it has ended.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
module.exports = async function nicknameLifetime(browser, seed = 131) {
  const cases = [];
  for (const mode of ['cancel', 'same-success', 'same-fail', 'same-network', 'return-before-success',
    'return-after-success', 'return-before-fail', 'return-before-network', 'onboarding-before-success']) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 650 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    let player = { id: 1, state: mode.startsWith('onboarding') ? 'nick' : 'ok',
      nick: 'Fixture', nickFree: true, rating: { r: 1500, rd: 350, games: 0 } };
    let release;
    const gate = new Promise(r => { release = r; });
    const network = mode.endsWith('network'), fails = mode.endsWith('fail') || network, returning = mode.includes('before') || mode.includes('after');
    try {
      await page.route('**/nick-fixture/**', async route => {
        const path = new URL(route.request().url()).pathname.slice('/nick-fixture'.length);
        let json = {}, status = 200;
        if (path === '/config') json = { v: 1, legal: {}, dev: true };
        else if (path === '/auth/refresh') json = { access: 'fixture', refresh: 'fixture', player };
        else if (path === '/me') json = { player };
        else if (path === '/me/games') json = { record: { rated: { w: 0, l: 0, d: 0 }, games: [] } };
        else if (path === '/rooms') json = { rooms: [] };
        else if (path === '/me/nick') {
          await gate;
          if (network) { await route.abort('failed'); return; }
          if (fails) { status = 409; json = { error: 'taken' }; }
          else { player = { ...player, nick: 'Changed', state: 'ok', nickFree: false }; json = { player }; }
        }
        await route.fulfill({ json, status });
      });
      await page.addInitScript(() => localStorage.setItem('sudam.session', JSON.stringify({ refresh: 'fixture' })));
      await page.goto(BASE + '?notitle&nosw&noscene&norender&seed=' + seed + '&api=' + encodeURIComponent(new URL('nick-fixture', BASE).href), { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__rtsBooted);
      const click = id => page.evaluate(id => document.getElementById(id).click(), id);
      await click('m2P');
      await page.waitForFunction(() => window.__rts.ACC?.config?.v === 1);
      if (!mode.startsWith('onboarding')) {
        await page.waitForFunction(() => document.querySelector('#nLobby').classList.contains('on'));
        await click('nAcctBtn'); await click('nRename');
      }
      await page.waitForFunction(() => document.querySelector('#nNick').classList.contains('on'));
      // Use DOM clicks and the public Back path to isolate the asynchronous
      // lifetime from trusted input timestamps under the simulated clock.
      // Wait for the action itself, not an arbitrary delay or a retry.
      if (mode !== 'cancel') {
        // Fill while the native input clock is running. Freeze only the
        // pending request, so a slow runner cannot reach its 10s deadline.
        await page.fill('#nNickIn', 'Changed');
        await page.clock.install();
        await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
        await page.evaluate(() => {
          const b = document.querySelector('#nNickOk'), handler = b.onclick;
          b.onclick = (...args) => { window.__renameDone = handler.apply(b, args); return window.__renameDone; };
        });
        const request = page.waitForRequest(r => r.url().endsWith('/me/nick'));
        await click('nNickOk'); await request;
      }
      // The browser clock is paused: Playwright's frame/interval polling
      // can no longer complete. Observe the DOM transition and use a real
      // Node-side deadline rather than advancing the application's request clock.
      const waitView = async kind => {
        let timer;
        try {
          await Promise.race([page.evaluate(kind => new Promise(resolve => {
            const ready = () => kind === 'title' ? !document.querySelector('#title').classList.contains('hidden') :
              window.__rts.ACC?.config?.v === 1 && !document.querySelector('#online').classList.contains('hidden');
            if (ready()) { resolve(); return; }
            const observer = new MutationObserver(() => { if (ready()) { observer.disconnect(); resolve(); } });
            observer.observe(document.querySelector('#' + (kind === 'title' ? 'title' : 'online')),
              { attributes: true, childList: true, subtree: true, characterData: true });
          }), kind), new Promise((_, reject) => { timer = setTimeout(() => reject(Error('view did not settle: ' + kind)), 15000); })]);
        } finally { clearTimeout(timer); }
      };
      const back = async () => { await page.evaluate(() => window.__rts.onBack()); await waitView('title'); };
      const enter = async () => { await click('m2P'); await waitView('online'); };
      if (returning || mode === 'cancel') await back();
      if (mode.includes('before') || mode === 'cancel') await enter();
      // Advance the clock past the 600ms slow indicator in the old visit.
      // A retired lobby must not publish its loading status into a new one.
      let staleLoading = false;
      const message = () => page.evaluate(() => document.querySelector('#nMsg').textContent);
      if (mode.includes('before') || mode.startsWith('same-')) {
        await page.clock.runFor(599);
        assert.equal(await message(), '', 'loading before deadline');
        await page.clock.runFor(1);
        if (mode.includes('before')) {
          await page.clock.runFor(1);
          staleLoading = !!(await message());
        } else {
          assert.ok(await message(), 'same-visit loading at deadline');
        }
      }
      release();
      if (mode !== 'cancel') await page.evaluate(() => window.__renameDone);
      if (mode.includes('after')) await enter();
      const result = await page.evaluate(() => ({
        lobby: document.querySelector('#nLobby').classList.contains('on'),
        edit: document.querySelector('#nNick').classList.contains('on'),
        nick: window.__rts.ACC.player?.nick,
        rendered: document.querySelector('#nWho').textContent,
        msg: document.querySelector('#nMsg').textContent
      }));
      const editing = mode === 'same-fail' || mode === 'same-network', expectedNick = mode === 'cancel' || fails ? 'Fixture' : 'Changed';
      const ok = !staleLoading && result.lobby === !editing && result.edit === editing && result.nick === expectedNick &&
        result.rendered === expectedNick && (editing ? !!result.msg : !result.msg) && !errors.length;
      cases.push({ mode, ok, staleLoading, result, errors });
    } catch (e) {
      console.error('fixture failure', mode, await page.evaluate(() => ({ player: window.__rts?.ACC?.player, config: window.__rts?.ACC?.config, title: document.querySelector('#title')?.className, online: document.querySelector('#online')?.className, msg: document.querySelector('#nMsg')?.textContent })));
      throw e;
    } finally { release(); await page.close(); }
  }
  console.log('nickname lifetime seed ' + seed + ': ' + JSON.stringify(cases));
  assert.ok(cases.every(c => c.ok), 'nickname editing survived its visit or left the lobby in a stale profile');
};
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
      args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
    try { await module.exports(browser); } finally { await browser.close(); }
  })().catch(e => { console.error(e); process.exitCode = 1; });
}
