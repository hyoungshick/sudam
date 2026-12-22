// A real browser must require two separate activations for destructive actions.
// All account requests below are local Playwright fixtures, never production.
const assert = require('node:assert/strict');
// Keep native input and network timers real. Control only the monotonic
// time read by the confirmation handlers, so a slow runner cannot expire
// a valid click or hide a repeat-key regression. Native input timeStamp and
// screenAt must use the same clock when changing screens; resume the
// confirmation clock afterwards to keep the original deadline deterministic.
async function withConfirmationClock(page, run) {
  const base = await page.evaluate(() => performance.now());
  let elapsed = 0;
  const advance = async ms => {
    elapsed += ms;
    await page.evaluate(now => Object.defineProperty(performance, 'now', {
      configurable: true, value: () => now
    }), base + elapsed);
  };
  const restoreNative = () => page.evaluate(() => { delete performance.now; });
  const transition = async fn => {
    await restoreNative();
    try { await fn(); }
    finally { await advance(0); }
  };
  await advance(0);
  try { await run(advance, transition); }
  finally { await restoreNative(); }
}
async function destructiveConfirm(browser) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 650 } });
  const failures = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let deletes = 0;
  try {
    const player = { id: 1, state: 'ok', nick: 'Test' };
    await page.route('**/mock-api/**', async route => {
      const path = new URL(route.request().url()).pathname.slice('/mock-api'.length);
      let json = {};
      if (path === '/config') json = { v: 1, legal: {}, dev: true };
      else if (path === '/auth/dev') json = { access: 'test', refresh: 'test', player };
      else if (path === '/me/games') json = { record: { rated: { w: 0, l: 0, d: 0 } }, games: [] };
      else if (path === '/rooms') json = { rooms: [] };
      else if (path === '/me' && route.request().method() === 'DELETE') { deletes++; json = { player: { ...player, nick: 'Test after ' + deletes } }; }
      else if (path === '/me') json = { player };
      await route.fulfill({ json });
    });
    const url = 'http://127.0.0.1:8231/?notitle&nosw&noscene&seed=11&api=http://127.0.0.1:8231/mock-api';
    const keys = ['sudam.scen', 'sudam.opp', 'sudam.opts'];
    const saved = ['{"d-board":1}', '{"dongi":{"w":1,"l":0,"s":1}}', '{"sfx":45}'];
    await page.addInitScript(({ keys, saved }) => {
      keys.forEach((k, i) => localStorage.setItem(k, saved[i]));
      window.__testDeleteAttempts = 0;
      const nativeFetch = window.fetch.bind(window);
      window.fetch = (url, init) => {
        if (init?.method === 'DELETE' && new URL(url, location.href).pathname === '/mock-api/me')
          window.__testDeleteAttempts++;
        return nativeFetch(url, init);
      };
    }, { keys, saved });
    const boot = async () => {
      await page.goto(url);
      await page.waitForFunction(() => window.__rtsBooted && window.__rts.renderer.info.render.calls > 0);
    };
    const record = () => page.evaluate(keys => keys.map(k => localStorage.getItem(k)), keys);
    const reset = page.locator('#oReset');
    const checkSaved = async label => {
      const got = await record();
      if (JSON.stringify(got) !== JSON.stringify(saved)) failures.push(label);
    };
    const attempts = () => page.evaluate(() => window.__testDeleteAttempts);
    const acknowledged = n => page.waitForFunction(n =>
      document.querySelector('#nWho').textContent === 'Test after ' + n, n);
    const deleteResponse = () => page.waitForResponse(r =>
      r.url().endsWith('/mock-api/me') && r.request().method() === 'DELETE');

    await boot();
    await page.click('#mOpt');
    await reset.focus();
    await withConfirmationClock(page, async advance => {
      await page.keyboard.down('Enter');
      assert.deepEqual(await record(), saved, 'first Enter only displays a warning');
      await advance(100);
      await page.keyboard.down('Enter'); // auto-repeat: same physical key, not a second press
      await page.keyboard.up('Enter');
      await checkSaved('holding Enter erased local progress');
    });

    await boot();
    await page.click('#mOpt');
    await withConfirmationClock(page, async (advance, transition) => {
      await reset.click();
      // At the inclusive confirmation boundary, the previous warning is
      // still armed; a real screen transition must use the native event clock.
      await advance(5000);
      await transition(async () => {
        await page.keyboard.press('Escape');
        await page.locator('#title').waitFor();
      });
      // Simulate a click already queued before the menu was dismissed.
      await reset.dispatchEvent('click');
      await checkSaved('queued click after Escape erased local progress');
      await transition(async () => {
        await page.click('#mOpt');
        await page.locator('#opts').waitFor();
      });
      await reset.click();
      await checkSaved('re-opening settings did not require a fresh warning');
      // After expiry, even an intentional click may only start a fresh window.
      await advance(5001);
      await reset.click();
      assert.deepEqual(await record(), saved, 'expired reset confirmation must only re-arm');
      await advance(5000);
      await reset.click();
      assert.deepEqual(await record(), [null, null, saved[2]], 'valid reset at 5000ms clears progress, not options');
    });

    // A confirmed reset erases every kind of player data the game keeps (its PLAYER_DATA list), in storage and in the
    // copies the game holds in memory, and keeps what belongs to the device.
    const player_data = { 'sudam.best': '{"cap":37}', 'sudam.hints': '{"tap":1}', 'sudam.scenes': '{"d-board":1,"grad":1}', 'sudam.prologue': '1',
      'sudam.fails': '{"pz-river":2}', 'sudam.skip': '{"pz-eye":1}', 'sudam.learn': '{"press":3}', 'sudam.mind': '{"n":3,"home":1}' };
    await page.addInitScript((data) => { for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v); }, player_data);
    await boot();
    await page.click('#mOpt');
    await withConfirmationClock(page, async advance => {
      await reset.click(); await advance(100); await reset.click();
    });
    const left = await page.evaluate((ks) => ks.filter((k) => localStorage.getItem(k) !== null), [...keys.slice(0, 2), ...Object.keys(player_data)]);
    assert.deepEqual(left, [], 'a confirmed reset left player data in storage');
    assert.equal(await page.evaluate(() => localStorage.getItem('sudam.opts')), saved[2], 'a confirmed reset erased the options');
    await page.keyboard.press('Escape'); await page.click('#mScen');
    assert.equal(await page.locator('#scenCards .stamp.hz').count(), 0, 'lessons still won in memory after a reset');

    await boot();
    await page.click('#m2P'); await page.click('#nDev'); await page.click('#nAcctBtn');
    await page.waitForFunction(() => document.querySelector('#nAcct').classList.contains('on'));
    // Wait for the fixture history to render, not an arbitrary 200ms:
    // its late onlineShow() would otherwise invalidate the warning.
    await page.waitForFunction(() => document.querySelector('#nRec').textContent.length > 0);
    const remove = page.locator('#nDelete');
    await remove.focus();
    await withConfirmationClock(page, async advance => {
      await page.keyboard.down('Enter');
      const warning = await page.locator('#nMsg').textContent();
      assert.ok(warning); assert.equal(await attempts(), 0);
      await advance(100);
      await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');
      assert.equal(await attempts(), 0, 'holding Enter sent an account deletion request');
      await advance(5001);
      await page.keyboard.press('Enter');
      assert.equal(await attempts(), 0, 'expired account confirmation must only re-arm');
      assert.equal(await page.locator('#nMsg').textContent(), warning);
      await advance(5000);
      const response = deleteResponse();
      await page.keyboard.press('Enter'); // released and pressed again
      await response;
      await acknowledged(1);
      assert.equal(await attempts(), 1, 'two separate Enter presses must send exactly one deletion request');
      assert.equal(deletes, 1);
    });
    // Both onboarding cancellation buttons use the same destructive API.
    // A click queued just before the screen changed must not delete an
    // already-approved account or delete an account from outside the lobby.
    for (const id of ['nConNo', 'nGCancel']) {
      assert.equal(await page.locator('#' + id).isVisible(), false);
      const before = await attempts();
      await page.locator('#' + id).dispatchEvent('click');
      if (await attempts() !== before) failures.push('hidden ' + id + ' requested account deletion');
    }
    // Keep intentional cancellation available for each of its own states.
    for (const [state, id] of [['consent', 'nConNo'], ['guardian', 'nGCancel']]) {
      player.state = state;
      await page.keyboard.press('Escape');
      await page.click('#m2P');
      await page.locator('#' + id).waitFor();
      const before = deletes;
      const response = deleteResponse();
      await page.locator('#' + id).click();
      await response;
      await acknowledged(before + 1);
      assert.equal(deletes, before + 1, 'valid ' + state + ' decline must reach server');
      await page.keyboard.press('Escape');
      const after = await attempts();
      await page.locator('#' + id).dispatchEvent('click');
      if (await attempts() !== after) failures.push('dismissed ' + state + ' cancellation requested account deletion');
      await page.click('#m2P');
      await page.locator('#' + id).waitFor();
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, [], 'destructive confirmation must require distinct, visible actions');
    console.log('destructive confirmation: repeat, hidden and dismissed actions, 5000/5001ms boundaries, acknowledged requests ok');
  } finally { await page.close(); }
}
module.exports = destructiveConfirm;
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    try { await destructiveConfirm(browser); } finally { await browser.close(); }
  })().catch(e => { console.error(e); process.exitCode = 1; });
}
