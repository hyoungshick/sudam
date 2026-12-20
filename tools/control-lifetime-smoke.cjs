// Keyboard actions and queued clicks obey one active-control rule, including
// lobby subpanels which change without replacing the outer screen.
const assert = require('node:assert/strict');
module.exports = async function controlLifetime(browser, seed = 31) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 650 } });
  const errors = [], failures = [];
  page.on('pageerror', e => errors.push(e.message));
  const player = { id: 1, state: 'ok', nick: 'Fixture', nickFree: true, rating: { r: 1500, rd: 350, games: 0 } };
  try {
    await page.route('**/control-api/**', async route => {
      const path = new URL(route.request().url()).pathname.slice('/control-api'.length);
      let json = {}, status = 200;
      if (path === '/config') json = { v: 1, legal: {}, dev: true };
      else if (path === '/auth/dev') json = { access: 'fixture', refresh: 'fixture', player };
      else if (path === '/me/games') json = { record: { rated: { w: 0, l: 0, d: 0 } }, games: [] };
      else if (path === '/rooms') json = { rooms: [] };
      else if (path === '/me') json = { player };
      else if (path === '/ticket' || path === '/me/nick') { json = { error: 'slow' }; status = 429; }
      await route.fulfill({ json, status });
    });
    await page.goto('http://127.0.0.1:8231/?notitle&nosw&noscene&seed=' + seed + '&api=http://127.0.0.1:8231/control-api');
    await page.waitForFunction(() => window.__rtsBooted && window.__rts.MAP);
    await page.click('#m2P'); await page.click('#nDev');
    await page.waitForFunction(() => document.querySelector('#nRec').textContent.length > 0);
    await page.evaluate(() => {
      const a = window.__rts.ACC;
      window.__controlCalls = { ticket: 0, setNick: 0, dev: 0 };
      window.__controlDone = { ticket: 0, setNick: 0, dev: 0 };
      for (const key of Object.keys(window.__controlCalls)) {
        const fn = a[key];
        a[key] = async (...args) => {
          window.__controlCalls[key]++;
          try { return await fn(...args); }
          finally { window.__controlDone[key]++; }
        };
      }
    });
    const calls = key => page.evaluate(key => window.__controlCalls[key], key);
    const done = (key, n) => page.waitForFunction(({ key, n }) => window.__controlDone[key] >= n, { key, n });
    const repeat = async (input, key, value) => {
      await page.fill(input, value);
      await page.locator(input).dispatchEvent('keydown', { key: 'Enter', isComposing: true });
      let start = await calls(key);
      if (start !== 0) failures.push([key, 'IME Enter submitted', start]);
      await done(key, start);
      await page.keyboard.down('Enter');
      await done(key, start + 1);
      await page.waitForFunction(() => document.querySelector('#nMsg').textContent.length > 0);
      await page.keyboard.down('Enter'); // same physical key, after the request completed
      await page.keyboard.up('Enter');
      let n = await calls(key);
      if (n !== start + 1) failures.push([key, 'held Enter', n - start]);
      await done(key, n);
      await page.keyboard.press('Enter'); // a genuine second activation is allowed
      await done(key, n + 1);
      if (await calls(key) !== n + 1) failures.push([key, 'fresh Enter']);
    };
    await repeat('#nCode', 'ticket', 'ABC');
    await page.click('#nAcctBtn'); await page.click('#nRename');
    await repeat('#nNickIn', 'setNick', 'Renamed');
    // The input and its button are hidden by a state change within #online.
    // Simulate the queued keyboard/click events arriving on the old elements.
    const beforeTicket = await calls('ticket'), beforeDev = await calls('dev');
    await page.locator('#nCode').dispatchEvent('keydown', { key: 'Enter' });
    const afterTicket = await calls('ticket');
    await done('ticket', afterTicket);
    await page.locator('#nDev').dispatchEvent('click');
    const afterDev = await calls('dev');
    await done('dev', afterDev);
    if (afterTicket !== beforeTicket || afterDev !== beforeDev)
      failures.push(['hidden controls', beforeTicket, afterTicket, beforeDev, afterDev]);
    if (failures.length || errors.length) console.error(JSON.stringify({ seed, failures, errors }));
    assert.deepEqual({ failures, errors }, { failures: [], errors: [] }, 'control lifetime seed ' + seed);
    console.log('lobby control lifetime seed', seed, 'ok');
  } finally { await page.close(); }
};
