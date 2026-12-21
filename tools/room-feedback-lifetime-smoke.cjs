// Invitations and the delayed rival name are presentation effects of one
// waiting room or one match, not of the next screen or match.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
async function roomFeedback(browser, seed = 181) {
  const cases = [];
  for (const action of ['current', 'cancel', 'rejoin', 'back', 'ready']) {
    for (const failed of [false, true]) {
      const page = await browser.newPage({ viewport: { width: 1100, height: 650 } });
      const sockets = [], errors = [];
      page.on('pageerror', e => errors.push(e.message));
      try {
        await page.addInitScript(() => {
          localStorage.setItem('sudam.session', JSON.stringify({ refresh: 'fixture' }));
          window.__prompts = [];
          window.prompt = (...a) => { window.__prompts.push(a); return null; };
          Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
            writeText: url => new Promise((resolve, reject) => { window.__copy = { url, resolve, reject }; })
          }});
        });
        const player = { id: 1, state: 'ok', nick: 'Fixture', rating: { r: 1500, rd: 350, games: 0 } };
        await page.route('**/room-feedback/**', async route => {
          const path = new URL(route.request().url()).pathname.slice('/room-feedback'.length);
          const json = path === '/config' ? { v: 1, legal: {} } :
            path === '/auth/refresh' ? { access: 'fixture', refresh: 'fixture', player } :
            path === '/me' ? { player } : path === '/me/games' ? { record: { rated: { w: 0, l: 0, d: 0 } }, games: [] } :
            path === '/ticket' ? { ticket: 'fixture' } : { rooms: [] };
          await route.fulfill({ json });
        });
        await page.routeWebSocket('**/room-feedback/play?**', ws => {
          sockets.push(ws);
          ws.send(JSON.stringify({ s: 'joined', seat: 'fixture', code: 'ABC12' + sockets.length }));
        });
        await page.goto(BASE + '?notitle&nosw&noscene&norender&lang=en&seed=' + seed + '&api=' + encodeURIComponent(new URL('room-feedback', BASE).href), { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.__rtsBooted);
        const click = id => page.evaluate(id => document.getElementById(id).click(), id);
        const enter = async () => {
          await click('m2P');
          await page.waitForFunction(() => document.querySelector('#nLobby').classList.contains('on'));
        };
        const join = async expected => {
          await click('nFriend');
          await page.waitForFunction(code => window.__rts.NET.state === 'waiting' && window.__rts.NET.code === code, expected);
        };
        await enter(); await join('ABC121');
        await page.clock.install();
        await page.evaluate(() => {
          const b = document.querySelector('#nCopy'), handler = b.onclick;
          b.onclick = (...args) => window.__copyDone = handler.apply(b, args);
          window.__toasts = [];
          new MutationObserver(records => {
            for (const record of records) for (const node of record.addedNodes) window.__toasts.push(node.textContent);
          }).observe(document.querySelector('#toast'), { childList: true, subtree: true });
        });
        await click('nCopy');
        await page.waitForFunction(() => !!window.__copy);
        if (action === 'cancel' || action === 'rejoin') {
          await click('nCancel');
          await page.waitForFunction(() => window.__rts.NET.state === null);
          if (action === 'rejoin') await join('ABC122');
        } else if (action === 'back') {
          await page.evaluate(() => window.__rts.onBack());
          await enter();
        } else if (action === 'ready') {
          // Freeze before delivering ready. Observe its synchronous screen
          // transition via the DOM rather than polling on the paused clock.
          await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 5000));
          await page.evaluate(() => {
            window.__readyDone = new Promise(resolve => {
              const panel = document.querySelector('#online');
              const obs = new MutationObserver(() => {
                if (window.__rts.NET.role === 'guest' && panel.classList.contains('hidden')) { obs.disconnect(); resolve(); }
              });
              obs.observe(panel, { attributes: true, attributeFilter: ['class'] });
            });
          });
          sockets[0].send(JSON.stringify({ s: 'ready', role: 'guest', seed, kind: 'friend', peer: 'OldFixtureRival' }));
          let deadline;
          try {
            await Promise.race([page.evaluate(() => window.__readyDone),
              new Promise((_, reject) => { deadline = setTimeout(() => reject(Error('ready did not replace lobby')), 8000); })]);
          } finally { clearTimeout(deadline); }
        }
        const result = await page.evaluate(async failed => {
          const copy = window.__copy;
          if (failed) copy.reject(new Error('clipboard unavailable')); else copy.resolve();
          await window.__copyDone; await Promise.resolve();
          return { prompts: window.__prompts.length, copied: window.__toasts.includes('Invite link copied'), url: copy.url };
        }, failed);
        const want = action === 'current';
        cases.push({ seed, action, failed, ...result, ok: result.prompts === +(want && failed) && result.copied === (want && !failed) && result.url.endsWith('room=ABC121') });
        if (action === 'ready') {
          // A normal live match still receives its introduction; a match
          // ended before the deadline must not get an obsolete rival toast.
          if (failed) await page.evaluate(() => window.__rts.endGame(-1, 'cut'));
          const rivalShown = () => page.evaluate(() => window.__toasts.some(s => s.includes('OldFixtureRival')));
          await page.clock.runFor(1599);
          const before = await rivalShown();
          await page.clock.runFor(1);
          const rival = await rivalShown();
          cases.push({ seed, action: failed ? 'ended-peer' : 'live-peer', before, rival, ok: !before && rival === !failed });
        }
        assert.deepEqual(errors, []);
      } finally { await page.close(); }
    }
  }
  for (const c of cases) console.log(JSON.stringify(c));
  console.log('room feedback seed ' + seed + ': ' + cases.filter(c => c.ok).length + '/' + cases.length);
  assert.ok(cases.every(c => c.ok), 'obsolete invitation or rival feedback');
}
module.exports = roomFeedback;
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    try { await roomFeedback(browser); } finally { await browser.close(); }
  })().catch(e => { console.error(e); process.exitCode = 1; });
}
