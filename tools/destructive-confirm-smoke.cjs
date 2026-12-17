// A real browser must require two separate activations for destructive actions.
// All account requests below are local Playwright fixtures, never production.
const assert = require('node:assert/strict');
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
      else if (path === '/me/games') json = { record: { rated: null }, games: [] };
      else if (path === '/rooms') json = { rooms: [] };
      else if (path === '/me' && route.request().method() === 'DELETE') { deletes++; json = { player }; }
      else if (path === '/me') json = { player };
      await route.fulfill({ json });
    });
    const url = 'http://127.0.0.1:8231/?notitle&nosw&noscene&seed=11&api=http://127.0.0.1:8231/mock-api';
    const keys = ['sudam.scen', 'sudam.opp', 'sudam.opts'];
    const saved = ['{"d-board":1}', '{"dongi":{"w":1,"l":0,"s":1}}', '{"sfx":45}'];
    await page.addInitScript(({ keys, saved }) => keys.forEach((k, i) => localStorage.setItem(k, saved[i])), { keys, saved });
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
    await boot();
    await page.click('#mOpt');
    await reset.focus();
    await page.keyboard.down('Enter');
    assert.deepEqual(await record(), saved, 'first Enter only displays a warning');
    await page.keyboard.down('Enter'); // auto-repeat: same physical key, not a second press
    await page.keyboard.up('Enter');
    await checkSaved('holding Enter erased local progress');

    await boot();
    await page.click('#mOpt'); await reset.click();
    await page.keyboard.press('Escape');
    // Simulate a click already queued before the menu was dismissed.
    await reset.dispatchEvent('click');
    await checkSaved('queued click after Escape erased local progress');
    await page.click('#mOpt'); await reset.click();
    if (JSON.stringify(await record()) === JSON.stringify(saved)) {
      await reset.click();
      assert.deepEqual(await record(), [null, null, saved[2]], 'two clicks intentionally clear progress, not options');
    } else failures.push('re-opening settings did not require a fresh warning');

    await boot();
    await page.click('#m2P'); await page.click('#nDev'); await page.click('#nAcctBtn');
    await page.waitForFunction(() => document.querySelector('#nAcct').classList.contains('on'));
    // Allow the fixture's initial history refresh to settle before arming.
    await page.waitForTimeout(200);
    const remove = page.locator('#nDelete');
    await remove.focus();
    await page.keyboard.down('Enter');
    const warning = await page.locator('#nMsg').textContent();
    assert.ok(warning); assert.equal(deletes, 0);
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await page.waitForTimeout(200);
    if (deletes !== 0) failures.push('holding Enter sent an account deletion request');
    else {
      const response = page.waitForResponse(r => r.url().endsWith('/mock-api/me') && r.request().method() === 'DELETE');
      await page.keyboard.press('Enter'); // released and pressed again
      await response;
      assert.equal(deletes, 1, 'two separate Enter presses must send exactly one deletion request');
    }
    // Both onboarding cancellation buttons use the same destructive API.
    // A click queued just before the screen changed must not delete an
    // already-approved account or delete an account from outside the lobby.
    for (const id of ['nConNo', 'nGCancel']) {
      assert.equal(await page.locator('#' + id).isVisible(), false);
      const before = deletes;
      await page.locator('#' + id).dispatchEvent('click');
      await page.waitForTimeout(300);
      if (deletes !== before) failures.push('hidden ' + id + ' requested account deletion');
    }
    // Keep intentional cancellation available for each of its own states.
    for (const [state, id] of [['consent', 'nConNo'], ['guardian', 'nGCancel']]) {
      player.state = state;
      await page.keyboard.press('Escape');
      await page.click('#m2P');
      await page.locator('#' + id).waitFor();
      const before = deletes;
      const response = page.waitForResponse(r => r.url().endsWith('/mock-api/me') && r.request().method() === 'DELETE');
      await page.locator('#' + id).click();
      await response;
      assert.equal(deletes, before + 1, 'valid ' + state + ' decline must reach server');
      await page.waitForTimeout(150);
      await page.keyboard.press('Escape');
      const after = deletes;
      await page.locator('#' + id).dispatchEvent('click');
      await page.waitForTimeout(300);
      if (deletes !== after) failures.push('dismissed ' + state + ' cancellation requested account deletion');
      await page.click('#m2P');
      await page.locator('#' + id).waitFor();
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, [], 'destructive confirmation must require distinct, visible actions');
    console.log('destructive confirmation: Enter repeat, dismissed reset, fresh warning and intentional confirmations ok');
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
