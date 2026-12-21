// Account requests may complete after leaving and reopening the lobby.
// Their result can change the account, but their visit-specific feedback
// must never replace the message of the new visit.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
const variants = [
  ['nDev', 'sign', '/auth/dev', 'fail'],
  ['nConOk', 'consent', '/me/consent', 'fail'],
  ['nConOk', 'consent', '/me/consent', 'mail'],
  ['nGAgain', 'guardian', '/me/guardian/resend', 'fail'],
  ['nGAgain', 'guardian', '/me/guardian/resend', 'ok'],
  ['nGCheck', 'guardian', '/me', 'fail'],
  ['nGCheck', 'guardian', '/me', 'approved'],
  ['nRestore', 'leaving', '/me/restore', 'fail'],
  ['nRestore', 'leaving', '/me/restore', 'ok'],
  ['nOthers', 'ok', '/auth/logout-others', 'fail'],
  ['nOthers', 'ok', '/auth/logout-others', 'ok'],
  ['nExport', 'ok', '/me/export', 'fail'],
  ['nConNo', 'consent', '/me', 'fail'],
  ['nGCancel', 'guardian', '/me', 'fail'],
  ['nDelete', 'ok', '/me', 'fail'],
];
module.exports = async function accountFeedbackLifetime(browser, seed = 147) {
  const results = [];
  for (const [button, initial, endpoint, outcome] of variants) {
    // Both a valid response while still in the originating visit and the
    // identical response after a new visit. HTTP failures are not network exceptions.
    for (const returning of outcome === 'approved' ? [true] : [false, true]) {
      console.log("case", button, outcome, returning);
      const page = await browser.newPage({ viewport: { width: 1100, height: 650 } });
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      let player = initial === 'sign' ? null : { id: 1, state: initial, nick: 'Fixture', nickFree: true,
        rating: { r: 1500, rd: 350, games: 0 }, guardian: { email: 'fixture@example.test', until: 1800000000000, again: true }, deleteAt: 1800000000000 };
      let armed = false, intercepted = false, release;
      const gate = new Promise(r => { release = r; });
      try {
        if (player) await page.addInitScript(() => localStorage.setItem('sudam.session', JSON.stringify({ refresh: 'fixture' })));
        await page.route('**/feedback-fixture/**', async route => {
          const request = route.request(), path = new URL(request.url()).pathname.slice('/feedback-fixture'.length);
          let json = {}, status = 200;
          if (armed && !intercepted && path === endpoint) {
            intercepted = true; await gate;
            if (outcome === 'fail' || outcome === 'approved') { status = 409; json = { error: 'taken' }; }
            else if (button === 'nConOk') { player = { ...player, state: 'guardian' }; json = { player, mail: false }; }
            else if (button === 'nRestore') { player = { ...player, state: 'ok' }; json = { player }; }
            else if (button === 'nGAgain') json = { player, mail: true };
            else json = { ok: true };
          } else if (path === '/config') json = { v: 1, legal: { terms: 1, privacy: 1 }, dev: true, guardian: true };
          else if (path === '/auth/refresh') json = { access: 'fixture', refresh: 'fixture', player };
          else if (path === '/me') json = { player };
          else if (path === '/me/games') json = { record: { rated: { w: 0, l: 0, d: 0 } }, games: [] };
          else if (path === '/rooms') json = { rooms: [] };
          await route.fulfill({ json, status });
        });
        await page.goto(BASE + '?notitle&nosw&noscene&norender&seed=' + seed + '&api=' + encodeURIComponent(new URL('feedback-fixture', BASE).href), { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.__rtsBooted);
        const click = id => page.evaluate(id => document.getElementById(id).click(), id);
        const enter = async () => {
          await click('m2P'); await page.waitForFunction(() => window.__rts.ACC?.config?.v === 1);
          if (player?.state === 'ok') await page.waitForFunction(() => document.querySelector('#nRec').textContent.length > 0);
        };
        await enter();
        if (initial === 'ok' && !await page.locator('#nAcct').evaluate(e => e.classList.contains('on'))) await click('nAcctBtn');
        if (button === 'nConOk') await page.evaluate(() => { for (const id of ['nTerms','nPriv','nAgeU']) document.getElementById(id).checked = true; document.getElementById('nGMail').value = 'fixture@example.test'; });
        await page.clock.install();
        await page.evaluate(id => {
          const b = document.getElementById(id), handler = b.onclick;
          b.onclick = (...args) => { window.__feedbackDone = handler.apply(b, args); return window.__feedbackDone; };
        }, button);
        if (button === 'nDelete') { await click(button); await page.evaluate(() => window.__feedbackDone); }
        armed = true;
        const request = page.waitForRequest(r => new URL(r.url()).pathname === '/feedback-fixture' + endpoint && (button === 'nGCheck' || endpoint === '/me/export' || r.method() !== 'GET'));
        await click(button); await request;
        if (returning) {
          await page.evaluate(() => window.__rts.onBack());
          await page.waitForFunction(() => !document.querySelector('#title').classList.contains('hidden'));
          // The guardian may approve on another device while the old
          // request is still outstanding. A newly playable account must
          // not inherit the old guardian screen's failure.
          if (outcome === 'approved') player = { ...player, state: 'ok' };
          await enter();
          await page.clock.fastForward(601);
          assert.equal(await page.locator('#nMsg').textContent(), '', 'old loading feedback');
        }
        release(); await page.evaluate(() => window.__feedbackDone);
        if (outcome === 'ok' && button === 'nRestore') await page.waitForFunction(() => document.querySelector('#nLobby').classList.contains('on'));
        const state = await page.evaluate(() => ({ msg: document.querySelector('#nMsg').textContent, player: window.__rts.ACC.player?.state || 'sign', box: [...document.querySelectorAll('#online .net-box.on')].map(e => e.id) }));
        const expectedPlayer = outcome === 'mail' ? 'guardian' : (outcome === 'ok' && button === 'nRestore') || outcome === 'approved' ? 'ok' : initial;
        const expectMsg = !returning && !(outcome === 'ok' && button === 'nRestore');
        const box = { sign: "nSign", consent: "nConsent", guardian: "nGuard", leaving: "nLeaving", ok: "nLobby" }[expectedPlayer];
        results.push({ button, outcome, returning, expectedPlayer, expectMsg, state, errors, ok: state.player === expectedPlayer && state.box.includes(box) && !!state.msg === expectMsg && errors.length === 0 });
        console.log(JSON.stringify(results.at(-1)));
      } catch (e) { console.log("fixture", await page.evaluate(() => ({ player: window.__rts?.ACC?.player, config: window.__rts?.ACC?.config, msg: document.querySelector("#nMsg")?.textContent, boxes: [...document.querySelectorAll("#online .net-box.on")].map(el => el.id), rec: document.querySelector("#nRec")?.textContent }))); throw e; } finally { release(); await page.close(); }
    }
  }
  console.log('account feedback seed ' + seed + ': ' + results.filter(r => r.ok).length + '/' + results.length + ' passed');
  assert.ok(results.every(r => r.ok), 'old account feedback survived its lobby visit, or a current response was lost');
};
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
    try { await module.exports(browser); } finally { await browser.close(); }
  })().catch(e => { console.error(e); process.exitCode = 1; });
}
