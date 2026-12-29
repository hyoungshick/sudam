// The Google widget belongs to one lobby visit, including its nonce, script
// initialization and token callback. Use a local API and a mock GIS widget.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
const latch = () => { let release; const promise = new Promise(r => { release = r; }); return { promise, release }; };
async function googleLifetime(browser) {
  const failures = [];
  for (const order of ['during-config', 'after-new-widget', 'old-error', 'old-token', 'old-script', 'in-flight-token']) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 650 } });
    const errors = [], gates = [], config = [], nonce = [], auth = [], authGates = [];
    page.on('pageerror', e => errors.push(e.message));
    const wait = async (a, n) => {
      const until = Date.now() + 10000;
      while (a.length < n) { if (Date.now() > until) throw Error(order + ': request not captured'); await new Promise(r => setTimeout(r, 10)); }
      return a[n - 1];
    };
    try {
      await page.addInitScript(order => {
        window.__gis = { draws: [], callbacks: [], consumed: [], loaders: [] };
        // the game gives a request up after ten seconds; on a slow machine this test holds one back for longer than that,
        // so here it is given a minute
        const later = window.setTimeout; window.setTimeout = (f, ms, ...a) => later(f, ms === 10000 ? 60000 : ms, ...a);
        const oldFetch = window.fetch;
        window.fetch = async (...args) => {
          const res = await oldFetch(...args);
          if (String(args[0]).endsWith('/auth/nonce')) {
            const json = res.json.bind(res);
            res.json = async () => { const body = await json(); setTimeout(() => window.__gis.consumed.push(body.tag), 0); return body; };
          }
          return res;
        };
        const google = { accounts: { id: {
          initialize(o) { window.__gis.draws.push(o.nonce); window.__gis.callbacks.push(o.callback); },
          renderButton(el) { const b = document.createElement('button'); b.textContent = 'Fixture Google'; el.appendChild(b); }
        } } };
        if (order !== 'old-script') window.google = google;
        else {
          const append = document.head ? document.head.appendChild : Node.prototype.appendChild;
          Node.prototype.appendChild = function (el) {
            if (el.tagName === 'SCRIPT' && el.src === 'https://accounts.google.com/gsi/client') {
              window.__gis.loaders.push(() => { window.google = google; el.onload(); }); return el;
            }
            return append.call(this, el);
          };
        }
      }, order);
      await page.route('**/google-fixture/**', async route => {
        const path = new URL(route.request().url()).pathname.split('/google-fixture')[1];
        let json = {};
        if (path === '/config') {
          const gate = latch(); gates.push(gate); config.push(gate); await gate.promise;
          json = { v:1, legal:{}, googleClientId:'fixture-client', dev:true };
        } else if (path === '/auth/nonce') {
          const n = nonce.length + 1, gate = latch(); gates.push(gate); nonce.push(gate); await gate.promise;
          json = { tag:n, nonce: n === 1 && order === 'old-error' ? '' : 'nonce-' + n };
        } else if (path === '/auth/google') {
          const data = route.request().postDataJSON(); auth.push(data);
          if (data.idToken === 'started-fixture-token') { const gate = latch(); gates.push(gate); authGates.push(gate); await gate.promise; }
          json = ['current-fixture-token','started-fixture-token'].includes(data.idToken) ? { access:'fixture-access', refresh:'fixture-refresh', player:{id:'fixture',state:'ok',nick:'Fixture',rating:{r:1500,rd:350,games:0}} } : { error:'fixture' };
        }
        await route.fulfill({json});
      });
      await page.goto(BASE + '?notitle&nosw&noscene&seed=1&api=' + encodeURIComponent(new URL('google-fixture', BASE).href));
      await page.waitForFunction(() => window.__rtsBooted && window.__rts.renderer.info.render.calls > 0);
      const enter = async n => { await page.click('#m2P'); (await wait(config,n)).release(); return wait(nonce,n); };
      const old = await enter(1);
      const consume = n => page.waitForFunction(n => window.__gis.consumed.includes(n), n);
      if (order === 'old-token' || order === 'in-flight-token') { old.release(); await consume(1); await page.waitForFunction(() => window.__gis.draws.length === 1); }
      if (order === 'in-flight-token') { await page.evaluate(() => { window.__gis.callbacks[0]({credential:'started-fixture-token'}); }); await wait(authGates,1); }
      if (order === 'old-script') { old.release(); await consume(1); await page.waitForFunction(() => window.__gis.loaders.length === 1); }
      await page.keyboard.press('Escape');
      await page.click('#m2P');
      const nextConfig = await wait(config,2);
      if (order === 'during-config') { old.release(); await consume(1); }
      nextConfig.release();
      const nextNonce = await wait(nonce,2);
      nextNonce.release(); await consume(2);
      if (order === 'old-script') { await page.waitForFunction(() => window.__gis.loaders.length === 2); await page.evaluate(() => window.__gis.loaders[1]()); }
      await page.waitForFunction(() => window.__gis.draws.includes('nonce-2'));
      if (order === 'old-script') await page.evaluate(() => window.__gis.loaders[0]());
      if (order === 'after-new-widget' || order === 'old-error') { old.release(); await consume(1); }
      if (order === 'old-token') {
        // A popup may finish after Back, even after another sign-in screen opens.
        await page.evaluate(async () => { window.__gis.callbacks[0]({credential:'obsolete-fixture-token'}); await new Promise(r => setTimeout(r,0)); });
        // A current callback still works.
        await page.evaluate(() => window.__gis.callbacks[1]({credential:'current-fixture-token'}));
        await wait(auth,1);
        await page.waitForFunction(() => window.__rts.ACC.player?.state === 'ok' && document.querySelector('#nLobby').classList.contains('on'));
      }
      if (order === 'in-flight-token') {
        authGates[0].release();
        await page.waitForFunction(() => window.__rts.ACC.player?.state === 'ok' && document.querySelector('#nLobby').classList.contains('on'));
      }
      const result = await page.evaluate(() => ({draws:window.__gis.draws, message:document.querySelector('#nMsg').textContent}));
      const expected = order === 'old-token' || order === 'in-flight-token' ? ['nonce-1','nonce-2'] : ['nonce-2'];
      if (errors.length || JSON.stringify(result.draws) !== JSON.stringify(expected) || (order === 'old-error' && result.message) || (order === 'old-token' && (auth.length !== 1 || auth[0].idToken !== 'current-fixture-token'))) failures.push({order,errors,result,auth});
    } finally { for (const gate of gates) gate.release(); await page.close(); }
  }
  assert.deepEqual(failures, [], 'obsolete sign-in visit affected the current lobby');
}
module.exports = googleLifetime;
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => { const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] }); try { await googleLifetime(browser); console.log('Google lobby lifetime: 6 cases ok'); } finally { await browser.close(); } })().catch(e => { console.error(e); process.exitCode = 1; });
}
