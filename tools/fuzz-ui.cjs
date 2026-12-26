// Seeded screen fuzzer: random buttons, held keys, Back, forced game ends and
// main-thread stalls (so input is handled late, as on a busy phone).
// Serve the checkout on port 8231, then: node tools/fuzz-ui.cjs [seeds] [steps]
// Invariants checked after every step:
//   - no page error
//   - at most one screen is visible
//   - nothing is stuck: no screen and no live game, or a finished game whose
//     result never shows
//   - saved progress is erased only after two presses of the reset button
//     while the settings screen is open
//   - match voices are not heard where there is no match (title, lists, setup)
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
const SCREENS = ['title', 'reveal', 'maps', 'roster', 'setup', 'scen', 'brief', 'rules', 'pause', 'over', 'ending', 'opts', 'prologue', 'online'];
const QUIET = new Set(['title', 'maps', 'roster', 'setup', 'scen', 'online', 'opts', 'rules']);
const PROGRESS = ['sudam.scen', 'sudam.opp', 'sudam.learn'];

function rng(seed) { let s = seed * 2654435761 >>> 0 || 1; return (n) => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) % n; }; }

async function state(page) {
  return page.evaluate(({ SCREENS, PROGRESS }) => {
    const r = window.__rts, G = r && r.G;
    const shown = SCREENS.filter((id) => { const el = document.getElementById(id); return el && !el.classList.contains('hidden'); });
    const prog = {}; for (const k of PROGRESS) prog[k] = localStorage.getItem(k);
    const cause = G && G.over ? (window.__fz.ended.has(G) ? 'fuzz' : G.over.how) : '';
    const resets = window.__fz.resets.splice(0);
    return { resets, shown, cause, live: !!(G && !G.over), over: !!(G && G.over), game: G ? G.__id || (G.__id = Math.random()) : 0, prog, voices: window.__fz.voices.splice(0) };
  }, { SCREENS, PROGRESS });
}

async function fuzz(browser, seed, steps) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, locale: 'ko-KR' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.dismiss());
  await page.addInitScript((all) => {
    window.__fz = { voices: [], ended: new WeakSet(), resets: [] };
    // clicks the page let through (registered last, on the way back up): the controls that really acted
    window.addEventListener('click', (e) => {
      const b = e.target && e.target.closest && e.target.closest('#oReset');
      if (b) window.__fz.resets.push({ opts: !document.getElementById('opts').classList.contains('hidden'), erased: localStorage.getItem('sudam.learn') === null });
    });
    if (sessionStorage.getItem('fz.seeded')) return; sessionStorage.setItem('fz.seeded', '1');
    const opp = all ? { dongi: { w: 1, l: 0, s: 2 }, dolsoe: { w: 1, l: 1, s: 1 }, hunjang: { w: 2, l: 0, s: 3 }, guksu: { w: 1, l: 3, s: 1 } } : { dongi: { w: 1, l: 0, s: 1 } };
    try { localStorage.clear(); localStorage.setItem('sudam.scen', JSON.stringify({ 'first-game': 1 })); localStorage.setItem('sudam.opp', JSON.stringify(opp)); localStorage.setItem('sudam.learn', JSON.stringify({ press: 3 })); } catch (_) {}
  }, seed % 2 === 0);
  const rnd = rng(seed), log = [];
  const fail = (what, extra) => { throw new Error(JSON.stringify({ seed, what, extra, last: log.slice(-14) })); };
  try {
    await page.goto(BASE + '?notitle&nosw&noscene&lang=ko&seed=' + seed, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__rtsBooted && window.__rts && !document.getElementById('title').classList.contains('hidden'));
    await page.evaluate(() => {
      const AU = window.__rts.AU, say = AU.say.bind(AU);
      AU.say = (k, ...a) => { const r = window.__rts, G = r.G;
        const shown = [...document.querySelectorAll('section, div')].filter((el) => el.id && !el.classList.contains('hidden') && ['title','maps','roster','setup','scen','online','opts','rules','over','pause'].includes(el.id)).map((el) => el.id);
        window.__fz.voices.push({ k, shown, game: !!G, over: !!(G && G.over) }); return say(k, ...a); };
    });
    const controls = () => page.evaluate(() => { for (const el of document.querySelectorAll('[data-fz]')) delete el.dataset.fz; return [...document.querySelectorAll('button, [role=button], .card, .opp-card, .scen-card, .opp')]
      .filter((b) => { if (b.disabled || b.closest('.hidden')) return false; const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && getComputedStyle(b).visibility !== 'hidden' && getComputedStyle(b).pointerEvents !== 'none'; })
      .filter((b) => !b.closest('a[href]') && !['oPrivacy', 'oPpol', 'oOss', 'oAbout', 'nExport'].includes(b.id))
      .map((b, k) => { const r = b.getBoundingClientRect(); return [k, b.id || b.className, Math.round(r.x + r.width / 2), Math.round(r.y + Math.min(r.height / 2, 20))]; }); });
    let resetPresses = [], overSince = 0, idleSince = 0, prev = await state(page);
    for (let i = 0; i < steps; i++) {
      const a = rnd(100);
      let what;
      if (a < 12) {
        // a burst: several inputs land together while the page is busy, the way a
        // phone delivers taps queued behind a slow frame
        const n = 2 + rnd(3), picks = [];
        const ids = await controls();
        for (let k = 0; k < n && ids.length; k++) picks.push(ids[rnd(ids.length)]);
        what = 'burst ' + picks.map((p) => p[1]).join(',');
        const busy = page.evaluate(() => { const t = performance.now(); while (performance.now() - t < 300); });
        await page.waitForTimeout(5);
        const queued = []; for (const p of picks) queued.push(page.mouse.click(p[2], p[3]).catch(() => {}));
        if (rnd(2)) queued.push(page.keyboard.press(rnd(2) ? 'Escape' : 'Enter'));
        await Promise.all([busy, ...queued]);
      } else if (a < 45) {
        // a visible, enabled control
        const ids = await controls();
        if (false) await page.evaluate(() => [...document.querySelectorAll('button, [role=button], .card, .opp-card, .scen-card')]
          .filter((b) => { if (b.disabled || b.closest('.hidden')) return false; const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && getComputedStyle(b).visibility !== 'hidden' && getComputedStyle(b).pointerEvents !== 'none'; })
          .filter((b) => !b.closest('a[href]') && !['oPrivacy', 'oPpol', 'oOss', 'oAbout', 'nExport'].includes(b.id))
          .map((b, k) => { b.dataset.fz = String(k); return [k, b.id || b.className]; }));
        if (!ids.length) { what = 'noButton'; }
        else {
          const [k, name, cx, cy] = ids[rnd(ids.length)];
          const jank = rnd(4) === 0;
          what = 'click ' + name + (jank ? ' (busy)' : '');
          const click = page.mouse.click(cx, cy).catch(() => {});
          if (jank) await Promise.all([page.evaluate(() => { const t = performance.now(); while (performance.now() - t < 350); }), click]); else await click;
        }
      } else if (a < 55) { what = 'Escape'; await page.keyboard.press('Escape'); }
      else if (a < 60) { what = 'Escape held'; await page.keyboard.down('Escape'); await page.keyboard.down('Escape'); await page.keyboard.up('Escape'); }
      else if (a < 66) { what = 'Enter held'; await page.keyboard.down('Enter'); await page.keyboard.down('Enter'); await page.keyboard.down('Enter'); await page.keyboard.up('Enter'); }
      else if (a < 74) { what = 'back'; await page.evaluate(() => window.__rts.onBack()); }
      else if (a < 80) {
        // the match ends at a random moment, also with a menu open
        what = 'end game';
        await page.evaluate((w) => { const r = window.__rts; const menu = [...document.querySelectorAll('#pause, #opts, #rules')].some((el) => !el.classList.contains('hidden'));
          // offline the clock stops under a menu, so a match only ends with the board in view
          if (r.G && !r.G.over && !r.NET.role && !menu) { window.__fz.ended.add(r.G); r.endGame(w, 'king'); } }, rnd(3) - 1);
      } else if (a < 90) {
        what = 'tap board';
        await page.evaluate((p) => { const c = document.querySelector('#c'), x = 120 + p % 600, y = 60 + (p * 7) % 280;
          for (const type of ['pointerdown', 'pointerup']) c.dispatchEvent(new PointerEvent(type, { pointerId: 30, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })); }, rnd(100000));
      } else { what = 'wait'; await page.waitForTimeout(200 + rnd(700)); }
      await page.waitForTimeout(rnd(3) ? 20 : 200);
      const s = await state(page);
      log.push([i, what, s.shown.join('+') || (s.live ? 'game' : s.over ? 'over-board' : 'none')]);
      if (errors.length) fail('page error', errors);
      if (s.shown.length > 1) fail('two screens at once', s.shown);
      // offline, a match ends by the fuzzer's hand, a fallen king, the clock or a lesson's own rule: never by a stale resignation
      if (s.over && !['fuzz', 'king', 'score', 'kings', 'scenario', 'time'].includes(s.cause) && s.game !== prev.game) fail('a new match ended at once', s.cause);
      if (s.over && s.cause === 'resign') fail('an offline match was resigned', s);
      for (const v of s.voices) if (!v.game || v.shown.some((id) => QUIET.has(id))) fail('match voice outside a match', v);
      for (const r of s.resets) resetPresses.push({ i, opts: r.opts, erased: r.erased });
      const erased = PROGRESS.filter((k) => prev.prog[k] && !s.prog[k]);
      if (erased.length) {
        // each erasing press must follow an arming press on the open settings screen
        const at = resetPresses.findIndex((p) => p.erased);
        const before = at > 0 ? resetPresses.slice(0, at).filter((p) => p.opts && !p.erased) : [];
        if (at < 0 || !resetPresses[at].opts || !before.length) fail('progress erased without a confirmed reset', { erased, resetPresses });
        resetPresses = resetPresses.slice(at + 1).map((p) => Object.assign(p, { erased: false }));
        await page.evaluate(() => { localStorage.setItem('sudam.scen', JSON.stringify({ 'first-game': 1 })); localStorage.setItem('sudam.opp', JSON.stringify({ dongi: { w: 1, l: 0, s: 1 } })); localStorage.setItem('sudam.learn', JSON.stringify({ press: 3 })); });
        for (const k of PROGRESS) s.prog[k] = 'restored';
      }
      for (const k of PROGRESS) if (!s.prog[k]) s.prog[k] = null;
      // liveness, judged over time: a finished board must reach its result
      const now = Date.now();
      if (!s.shown.length && s.over) { overSince = overSince || now; if (now - overSince > 9000) fail('result screen never came', s); } else overSince = 0;
      if (!s.shown.length && !s.live && !s.over) { idleSince = idleSince || now; if (now - idleSince > 4000) fail('no screen and no game', s); } else idleSince = 0;
      prev = s;
    }
    assert.deepEqual(errors, []);
    if (process.env.FZ_TRACE) { const seen = {}; for (const l of log) seen[l[2]] = (seen[l[2]] || 0) + 1; console.log(JSON.stringify(seen)); console.log(log.map((l) => l[1]).join(' | ').slice(0, 3000)); }
    return log.length;
  } finally { await page.close(); }
}

// The offline screen walk cannot reach account operations. This seeded
// response-order walk uses a local fixture in Chromium, not the public API.
// Test both the account model and the lobby's controls after racing responses.
async function fuzzAccount(browser, seed) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 650 } });
  const errors = [], failed = [];
  page.on('pageerror', e => errors.push(e.message));
  const latch = () => { let release; const promise = new Promise(r => { release = r; }); return { promise, release }; };
  const rnd = rng(seed), reads = [];
  let player = { id: 1, state: 'ok', nick: 'Fuzz', nickFree: true, rating: { r: 1500, rd: 350, games: 0 } };
  let holdRead = false, access = 'fixture', refreshes = 0, race = null;
  try {
    await page.route('**/fuzz-api/**', async route => {
      const path = new URL(route.request().url()).pathname.slice('/fuzz-api'.length);
      const method = route.request().method(); let json = {};
      if (race && [race.first, race.second].includes(path)) {
        const key = route.request().headers().authorization;
        if (key === 'Bearer ' + race.expired && path === race.second) {
          race.old401.release(); await race.deliver401.promise;
          await route.fulfill({ status: 401, json: {} }); return;
        }
        if (key === 'Bearer ' + access && access !== race.expired && path === race.first && !race.retryHeld) {
          race.retryHeld = true; race.retry.release(); await race.dispatchRetry.promise;
        }
        // The account server only accepts the most recently rotated key.
        if (key !== 'Bearer ' + access || key === 'Bearer ' + race.expired) {
          await route.fulfill({ status: 401, json: {} }); return;
        }
      }
      if (path === '/config') json = { v: 1, legal: {}, dev: true };
      else if (path === '/auth/dev') json = { access, refresh: access, player };
      else if (path === '/auth/refresh') { access = 'fixture-turned-' + ++refreshes; json = { access, refresh: access, player }; }
      else if (path === '/me/games') json = { record: { rated: { w: 0, l: 0, d: 0 } }, games: [] };
      else if (path === '/rooms') json = { rooms: [] };
      else if (path === '/me/export') json = { player: { id: 1, nick: player.nick, joined: 1 } };
      else if (path === '/me' && method === 'DELETE') { player = { ...player, state: 'leaving', deleteAt: 1800000000000 }; json = { player }; }
      else if (path === '/me/restore') { player = { ...player, state: 'ok' }; json = { player }; }
      else if (path === '/me/nick') { player = { ...player, nick: route.request().postDataJSON().nick }; json = { player }; }
      else if (path === '/me') {
        json = { player };
        if (holdRead) { const gate = latch(); reads.push(gate); await gate.promise; }
      }
      await route.fulfill({ json });
    });
    const url = BASE + '?notitle&nosw&noscene&seed=' + seed + '&api=' + encodeURIComponent(new URL('fuzz-api', BASE).href);
    await page.goto(url);
    await page.waitForFunction(() => window.__rtsBooted && window.__rts.renderer.info.render.calls > 0);
    await page.click('#m2P'); await page.click('#nDev');
    await page.waitForFunction(() => document.querySelector('#nRec').textContent.length > 0);
    await page.click('#nAcctBtn');
    // Archive data is for the download, never the live UI model.
    const download = page.waitForEvent('download'); await page.click('#nExport'); await download;
    if (await page.evaluate(() => window.__rts.ACC.player.state) !== 'ok') failed.push('export replaced live profile');
    // The account panel must still respond after a successful download.
    await page.click('#nDelete');
    if (!(await page.locator('#nMsg').textContent())) failed.push('delete confirmation stopped responding after export');
    await page.evaluate(() => window.__rts.ACC.me());
    // Each historical response is sampled before the next mutation; vary the
    // number of concurrent reads and their delivery order by seed.
    const settle = async (method, expected, arg) => {
      holdRead = true;
      const n = 2 + rnd(3), start = reads.length;
      await page.evaluate(n => { window.__profileReads = Array.from({ length: n }, () => window.__rts.ACC.me()); }, n);
      const until = Date.now() + 8000;
      while (reads.length < start + n) { if (Date.now() > until) throw Error('fixture did not capture profile reads'); await new Promise(r => setTimeout(r, 10)); }
      holdRead = false;
      await page.evaluate(({ method, arg }) => window.__rts.ACC[method](arg), { method, arg });
      const order = reads.slice(start);
      while (order.length) order.splice(rnd(order.length), 1)[0].release();
      await page.evaluate(() => Promise.all(window.__profileReads));
      const actual = await page.evaluate(() => { const p = window.__rts.ACC.player; return [p.state, p.nick]; });
      if (JSON.stringify(actual) !== JSON.stringify(expected)) failed.push({ method, expected, actual });
      await page.evaluate(() => window.__rts.ACC.me());
    };
    await settle('remove', ['leaving', 'Fuzz']);
    await settle('restore', ['ok', 'Fuzz']);
    await settle('setNick', ['ok', 'Fuzz2'], 'Fuzz2');
    // An expired 401 from one call can arrive AFTER another call renewed
    // its session and started retrying. The late failure must not rotate
    // the valid key away from the first retry or erase stored credentials.
    // Reverse the endpoints by seed; release only on captured requests.
    const paths = rnd(2) ? ['/me', '/me/games'] : ['/me/games', '/me'];
    race = { first: paths[0], second: paths[1], expired: access, old401: latch(), deliver401: latch(), retry: latch(), dispatchRetry: latch(), retryHeld: false };
    const call = (path, slot) => page.evaluate(({ path, slot }) => {
      const a = window.__rts.ACC;
      window[slot] = (path === '/me' ? a.me() : a.games()).catch(e => ({ error: e.message }));
    }, { path, slot });
    const waitGate = async (gate, label) => {
      let timer;
      try { await Promise.race([gate.promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(label)), 8000); })]); }
      finally { clearTimeout(timer); }
    };
    await call(race.second, '__renewSecond');
    await waitGate(race.old401, 'expired response was not captured');
    await call(race.first, '__renewFirst');
    await waitGate(race.retry, 'renewed retry was not captured');
    race.deliver401.release();
    const second = await page.evaluate(() => window.__renewSecond);
    race.dispatchRetry.release();
    const first = await page.evaluate(() => window.__renewFirst);
    const auth = await page.evaluate(() => ({ player: window.__rts.ACC.player?.id, stored: !!localStorage.getItem('sudam.session'), access: !!window.__rts.ACC.access }));
    if (refreshes !== 1 || first.status !== 200 || second.status !== 200 || auth.player !== 1 || !auth.stored || !auth.access) failed.push({ race: paths, refreshes, statuses: [first.status, second.status], auth });
    race = null;
    assert.deepEqual(failed, [], 'account renewal response order (seed ' + seed + ')');
    // The delayed GET can also be the lobby re-entry itself. Once restored,
    // its actual visible controls must reflect the latest server state.
    await page.keyboard.press('Escape');
    holdRead = true; const start = reads.length;
    await page.click('#m2P');
    const until = Date.now() + 8000;
    while (reads.length === start) { if (Date.now() > until) throw Error('fixture did not capture lobby re-entry'); await new Promise(r => setTimeout(r, 10)); }
    holdRead = false;
    await page.evaluate(() => window.__rts.ACC.remove());
    reads[start].release();
    await page.waitForFunction(() => window.__rts.ACC.config?.v === 1);
    if (!await page.locator('#nRestore').isVisible()) failed.push('late lobby read hid restoration control');
    assert.deepEqual(errors, []);
    assert.deepEqual(failed, [], 'account profile response order (seed ' + seed + ')');
  } finally { race?.deliver401.release(); race?.dispatchRetry.release(); for (const gate of reads) gate.release(); await page.close(); }
}

async function main() {
  const { chromium } = require('playwright-core');
  const seeds = +(process.argv[2] || 12), steps = +(process.argv[3] || 70), from = +(process.argv[4] || 1);
  // CI runs the random play and the regression checks after it as two jobs: FUZZ_PART is seeds or checks; without it, both
  const part = process.env.FUZZ_PART || 'all'; assert.ok(['all', 'seeds', 'checks'].includes(part), 'FUZZ_PART is seeds or checks, not ' + part);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const failures = []; let cacheOK = true, googleOK = true;
  try {
    if (part !== 'checks') for (let seed = from; seed < from + seeds; seed++) {
      try { await fuzz(browser, seed, steps); await fuzzAccount(browser, seed); await require('./tutor-lifetime-smoke.cjs')(browser, seed); console.log('seed', seed, 'ok'); }
      catch (e) { failures.push(e.message); console.log('seed', seed, 'FAIL', e.message.slice(0, 1500)); }
    }
    if (part === 'seeds') { console.log(`${seeds} seeds x ${steps} steps, ${failures.length} failed`); if (failures.length) process.exitCode = 1; return; }
    try { await require('./account-feedback-lifetime-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('account feedback lifetime FAIL', e); }
    try { await require('./nickname-lifetime-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('nickname lifetime FAIL', e); }
    try { await require('./control-lifetime-smoke.cjs')(browser, from + seeds); }
    catch (e) { failures.push(e.message); console.error('control lifetime FAIL', e); }
    try { await require('./board-control-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('board control lifetime FAIL', e); }
    try { await require('./tutor-key-routing-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('tutor key routing FAIL', e); }
    try { await require('./recorded-result-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('recorded result FAIL', e); }
    try { await require('./terminal-seat-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('terminal seat FAIL', e); }
    try { await require('./snapshot-input-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('snapshot input FAIL', e); }
    try { await require('./invite-resume-smoke.cjs')(browser, from); console.log('invitation resume: 8 cases ok'); }
    catch (e) { googleOK = false; console.error('invitation resume FAIL', e); }
    try { await require('./room-feedback-lifetime-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('room feedback lifetime FAIL', e); }
    try { await require('./lobby-join-lifetime-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('lobby join lifetime FAIL', e); }
    try { await require('./google-lifetime-smoke.cjs')(browser); console.log('Google lobby lifetime: 6 cases ok'); }
    catch (e) { googleOK = false; console.error('Google lobby lifetime FAIL', e); }
    try { await require('./google-retry-smoke.cjs')(browser, 193); }
    catch (e) { failures.push(e.message); console.error('Google retry FAIL', e); }
    try { await require('./map-load-smoke.cjs')(browser); await require('./map-editor-load-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('map load FAIL', e); }
    try { await require('./map-deadline-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('map startup deadline FAIL', e); }
    try { await require('./boot-recovery-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('late startup recovery FAIL', e); }
    try { await require('./map-metadata-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.error('map metadata FAIL', e); }
    // The branch checkout is tested against the actual latest main release when supplied.
    // CI's single checkout still exercises the existing installation fixture.
    if (process.env.SUDAM_BASE_CHECKOUT) {
      try { await require('./sw-upgrade-smoke.cjs')(browser, process.env.SUDAM_BASE_CHECKOUT); }
      catch (e) { cacheOK = false; console.log('service worker upgrade FAIL', e.message); }
    }
    try { await require('./sw-install-smoke.cjs')(browser); }
    catch (e) { cacheOK = false; console.log('service worker FAIL', e.message); }
  } finally { await browser.close(); }
  console.log(part === 'checks' ? `regression checks, ${failures.length} failed` : `${seeds} seeds x ${steps} steps, ${failures.length} failed`);
  if (failures.length || !cacheOK || !googleOK) process.exitCode = 1;
}
module.exports = fuzz;
module.exports.fuzzAccount = fuzzAccount;
if (require.main === module) main().catch((e) => { console.error(e); process.exitCode = 1; });
