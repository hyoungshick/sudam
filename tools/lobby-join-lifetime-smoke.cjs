// Automatic joins (a shared room, a quick rematch, or choosing a nickname)
// run without a join button. The account can be exited while its ticket
// is in flight. The lobby must retire the pending join before the account
// request, not merely when the logout/delete response comes back.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
const latch = () => { let release; const promise = new Promise(r => { release = r; }); return { promise, release }; };
async function wait(gate, label) {
  let timer;
  try { await Promise.race([gate.promise, new Promise((_, reject) => { timer = setTimeout(() => reject(Error(label)), 8000); })]); }
  finally { clearTimeout(timer); }
}
async function lobbyJoinLifetime(browser) {
  const results = [];
  for (const [seed, action, ticketFirst] of [
    [11, 'logout', true], [12, 'logout', false], [13, 'delete', true],
    [14, 'delete', false], [15, 'back', true], [16, 'normal', true],
  ]) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 650 } });
    const config = latch(), configGo = latch(), ticket = latch(), ticketGo = latch(), exit = latch(), exitGo = latch(), linked = latch();
    const errors = []; let socket, connections = 0;
    page.on('pageerror', e => errors.push(e.message));
    const player = { id: 1, state: 'ok', nick: 'Fuzz', nickFree: true, rating: { r: 1500, rd: 350, games: 0 } };
    try {
      await page.addInitScript(() => localStorage.setItem('sudam.session', JSON.stringify({ refresh: 'fixture' })));
      await page.route('**/join-api/**', async route => {
        const path = new URL(route.request().url()).pathname.slice('/join-api'.length), method = route.request().method();
        let json = {};
        if (path === '/config') { config.release(); await configGo.promise; json = { v: 1, legal: {}, dev: true }; }
        else if (path === '/auth/refresh') json = { access: 'fixture', refresh: 'fixture', player };
        else if (path === '/me' && method === 'GET') json = { player };
        else if (path === '/me/games') json = { record: { rated: { w: 0, l: 0, d: 0 } }, games: [] };
        else if (path === '/rooms') json = { rooms: [] };
        else if (path === '/ticket') { ticket.release(); await ticketGo.promise; json = { ticket: 'fixture-ticket' }; }
        else if (path === '/auth/logout' || path === '/me' && method === 'DELETE') {
          exit.release(); await exitGo.promise; json = path === '/me' ? { player: { ...player, state: 'leaving', deleteAt: 1800000000000 } } : { ok: true };
        }
        await route.fulfill({ json });
      });
      await page.routeWebSocket('**/join-api/play?**', ws => {
        socket = ws; connections++;
        ws.send(JSON.stringify({ s: 'joined', seat: 'fixture', code: 'ABC123' }));
        linked.release();
      });
      await page.goto(BASE + '?notitle&nosw&noscene&seed=' + seed + '&room=ABC123&api=' + encodeURIComponent(new URL('join-api', BASE).href));
      await wait(config, 'automatic lobby did not load config');
      // Observe completion of real account requests, not a wall-clock sleep.
      await page.evaluate(() => {
        const a = window.__rts.ACC;
        for (const method of ['ticket', 'signOut', 'remove']) {
          const call = a[method];
          a[method] = async (...args) => { try { return await call(...args); } finally { window['__joinDone_' + method] = true; } };
        }
      });
      configGo.release();
      await wait(ticket, 'automatic join did not request a ticket');
      const settled = name => page.waitForFunction(name => window['__joinDone_' + name] === true, name);
      const state = () => page.evaluate(() => {
        const { ACC, NET, G } = window.__rts;
        return { account: ACC.player?.state || null, net: NET.state || null, role: NET.role || null, linked: !!NET.link, game: !!G };
      });
      if (action === 'normal') {
        ticketGo.release(); await settled('ticket'); await wait(linked, 'current ticket did not open its room');
        socket.send(JSON.stringify({ s: 'ready', role: 'guest', seed, kind: 'friend' }));
        await page.waitForFunction(() => window.__rts.NET.role === 'guest');
        results.push([seed, action, await state(), connections]);
      } else if (action === 'back') {
        await page.keyboard.press('Escape'); ticketGo.release(); await settled('ticket');
        results.push([seed, action, await state(), connections]);
      } else {
        // Wait for the history response's onlineShow before arming deletion:
        // it can otherwise clear the confirmation message between clicks.
        await page.waitForFunction(() => document.querySelector('#nRec').textContent.length > 0);
        // Dispatch the real DOM controls in a single browser task. This test
        // is about HTTP response ordering, not physical pointer latency;
        // trusted input/repeat rules have their own browser coverage.
        await page.evaluate(async action => {
          const click = id => {
            const el = document.getElementById(id);
            if (!el || !el.getClientRects().length || el.disabled) throw Error('control unavailable: ' + id);
            el.click();
          };
          click('nAcctBtn');
          if (action !== 'delete') { click('nOut'); return; }
          const base = performance.now();
          const clock = now => Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
          try {
            clock(base); click('nDelete');
            if (!document.querySelector('#nMsg').textContent) throw Error('delete warning was not armed');
            // Let nDo release the first, synchronous confirmation action.
            await Promise.resolve();
            clock(base + 100); click('nDelete');
          } finally { delete performance.now; }
        }, action);
        await wait(exit, 'account exit did not reach the API, seed ' + seed);
        const method = action === 'delete' ? 'remove' : 'signOut';
        if (ticketFirst) { ticketGo.release(); await settled('ticket'); exitGo.release(); await settled(method); }
        else { exitGo.release(); await settled(method); ticketGo.release(); await settled('ticket'); }
        // A room opened before completion of logout can still send ready.
        // The invariant also detects a connecting link before it opens.
        const after = await state();
        results.push([seed, action, after, connections]);
        if (socket) socket.send(JSON.stringify({ s: 'ready', role: 'guest', seed, kind: 'friend' }));
      }
      assert.deepEqual(errors, []);
    } finally {
      configGo.release(); ticketGo.release(); exitGo.release();
      await page.close();
    }
  }
  console.log('lobby ticket lifetime:', JSON.stringify(results));
  const quiet = account => ({ account, net: null, role: null, linked: false, game: false });
  assert.deepEqual(results, [
    [11, 'logout', quiet(null), 0], [12, 'logout', quiet(null), 0],
    [13, 'delete', quiet('leaving'), 0], [14, 'delete', quiet('leaving'), 0],
    [15, 'back', quiet('ok'), 0],
    [16, 'normal', { account: 'ok', net: 'playing', role: 'guest', linked: true, game: true }, 1],
  ]);
}
module.exports = lobbyJoinLifetime;
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
    try { await lobbyJoinLifetime(browser); } finally { await browser.close(); }
  })().catch(e => { console.error(e); process.exitCode = 1; });
}
