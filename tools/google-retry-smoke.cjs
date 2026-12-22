// A transient sign-in failure must not consume nonce quotas in a tight loop,
// or strand the player with an empty Google sign-in area. Exercise nonce,
// widget-load and token failures through the same visit-owned retry control.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
module.exports = async function googleRetry(browser, seed = 193) {
  const results = [];
  for (const mode of ['nonce-empty', 'nonce-http', 'nonce-network', 'script-error', 'script-invalid', 'token-http', 'token-network']) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 650 }, locale: 'en-US' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
      await page.addInitScript(mode => {
        const f = window.__retry = { scriptDone: false, nonce: 0, tokens: 0, scripts: 0, draws: [], callbacks: [], block: true };
        const google = { accounts: { id: {
          initialize(o) { f.draws.push(o.nonce); f.callbacks.push(o.callback); },
          renderButton(el) { const b = document.createElement('button'); b.dataset.fixture = '1'; b.textContent = 'Fixture Google'; el.appendChild(b); }
        } } };
        if (!mode.startsWith('script-')) window.google = google;
        const append = Node.prototype.appendChild;
        Node.prototype.appendChild = function(el) {
          if (el.tagName === 'SCRIPT' && el.src === 'https://accounts.google.com/gsi/client') {
            f.scripts++; queueMicrotask(() => {
              try {
                if (f.scripts === 1) { if (mode === 'script-invalid') el.onload(); else el.onerror(); }
                else { window.google = google; el.onload(); }
              } finally { f.scriptDone = true; }
            });
            return el;
          }
          return append.call(this, el);
        };
        const original = window.fetch;
        const res = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
        window.fetch = async (url, ...args) => {
          const path = String(url).split('/retry-fixture/')[1];
          if (!path) return original(url, ...args);
          if (path === 'config') return res({v:1, legal:{}, googleClientId:'fixture', dev:true});
          if (path === 'auth/nonce') {
            const n = ++f.nonce;
            // Detect an unsolicited retry without flooding or racing the test.
            if (n > 1 && f.block) return new Promise(() => {});
            if (n === 1 && mode.startsWith('nonce-')) {
              if (mode === 'nonce-network') throw Error('network unavailable');
              return mode === 'nonce-http' ? res({error:'slow'}, 429) : res({});
            }
            return res({nonce:'nonce-' + n});
          }
          if (path === 'auth/google') {
            if (++f.tokens === 1 && mode.startsWith('token-')) {
              if (mode === 'token-network') throw Error('network unavailable');
              return res({error:'token'}, 401);
            }
            return res({access:'fixture-access',refresh:'fixture-refresh',player:{id:'fixture',state:'ok',nick:'Fixture'}});
          }
          return res({});
        };
      }, mode);
      await page.goto(BASE + '?notitle&nosw&noscene&lang=en&seed=' + seed + '&api=' + encodeURIComponent(new URL('retry-fixture', BASE).href));
      await page.waitForFunction(() => window.__rtsBooted && window.__rts.renderer.info.render.calls > 0);
      await page.click('#m2P');
      if (mode.startsWith('token-')) {
        await page.waitForFunction(() => window.__retry.draws.length === 1);
        await page.evaluate(() => window.__retry.callbacks[0]({credential:'fixture-rejected'}));
      }
      // A completed failure publishes a message (or an erroneous retry already began).
      await page.waitForFunction(() => window.__retry.nonce > 1 || window.__retry.scriptDone || (window.__retry.nonce > 0 && document.querySelector('#nMsg').textContent && !/connecting|loading/i.test(document.querySelector('#nMsg').textContent)));
      const failure = await page.evaluate(() => ({
        nonce:window.__retry.nonce, message:document.querySelector('#nMsg').textContent,
        retry:!!document.querySelector('#nGoogle button:not([data-fixture])')
      }));
      const result = {mode, failure, errors, ok:false};
      results.push(result);
      if (failure.nonce !== 1 || !failure.retry || !failure.message) continue;
      await page.evaluate(() => {
        const f = window.__retry; f.block = false;
        f.old = document.querySelector('#nGoogle button:not([data-fixture])');
      });
      await page.click('#nGoogle button:not([data-fixture])');
      await page.waitForFunction(() => window.__retry.draws.includes('nonce-2'));
      const recovered = await page.evaluate(() => ({nonce:window.__retry.nonce, message:document.querySelector('#nMsg').textContent}));
      await page.keyboard.press('Escape');
      await page.click('#m2P');
      await page.waitForFunction(() => window.__retry.draws.includes('nonce-3'));
      const stale = await page.evaluate(async () => {
        const f = window.__retry;
        f.old.click(); // a retired retry control cannot start a new request
        await Promise.resolve();
        return f.nonce;
      });
      await page.evaluate(() => {
        const f = window.__retry;
        f.callbacks.at(-1)({credential:'fixture-accepted'});
      });
      await page.waitForFunction(() => window.__rts.ACC.player?.id === 'fixture' && document.querySelector('#nLobby').classList.contains('on'));
      result.recovered = recovered; result.stale = stale; result.signedIn = true;
      result.ok = recovered.nonce === 2 && !recovered.message && stale === 3 && !errors.length;
    } finally { await page.close(); }
  }
  console.log('Google retry seed ' + seed + ': ' + JSON.stringify(results));
  assert.deepEqual(results.filter(r => !r.ok), [], 'sign-in failure must allow one explicit retry');
};
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => {
    const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try { await module.exports(browser); } finally { await browser.close(); }
  })().catch(e => { console.error(e); process.exitCode = 1; });
}
