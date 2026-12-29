// Serve the checkout with python3 -m http.server 8231 --bind 127.0.0.1
// With playwright-core and Chromium installed: node tools/browser-smoke.cjs
// Set CHROMIUM_PATH to use a system Chromium instead of Playwright's installation.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, locale: 'ko-KR'
    });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', m => { if (/THREE.WebGLProgram: Shader Error/.test(m.text())) errors.push(m.text()); });
    await page.goto('http://127.0.0.1:8231/?notitle&nosw&noscene&seed=11');
    await page.waitForFunction(() => window.__rtsBooted && window.__rts.renderer.info.render.calls > 0);
    await page.tap('#mScen');
    await page.waitForFunction(() => window.__rts.G?.time > 0);
    // A second down without an up is keyboard auto-repeat. Holding Escape
    // must neither resume the game nor back out of two menus at once.
    const holdEscape = async () => {
      await page.keyboard.down('Escape');
      await page.keyboard.down('Escape');
      await page.keyboard.up('Escape');
      return page.locator('#pause').isVisible();
    };
    assert.equal(await holdEscape(), true, 'holding Escape resumed the match');
    await page.tap('#pOpt');
    await page.locator('#opts').waitFor();
    assert.equal(await holdEscape(), true, 'holding Escape skipped the pause menu');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#pause').isVisible(), false);

    await page.tap('#btnPause');
    await page.locator('#pResume').waitFor();
    for (const [width, height] of [[844, 390], [568, 320], [640, 280]]) {
      await page.setViewportSize({width, height});
      const clipped = await page.evaluate(() => [...document.querySelectorAll('#pause button')]
        .filter(b => b.getBoundingClientRect().bottom > innerHeight || b.getBoundingClientRect().top < 0)
        .map(b => b.id));
      if (clipped.length) errors.push(width + 'x' + height + ' clipped ' + clipped);
    }
    await page.setViewportSize({ width: 844, height: 390 });
    await page.tap('#pResume');
    await page.waitForFunction(() => performance.now() - window.__rts.G.readyAt > 600);

    // Send several touch IDs through the canvas handlers without depending on the machine's frame rate.
    const gestures = await page.evaluate(() => {
      const r = window.__rts, canvas = document.querySelector('#c');
      const k = r.G.sides[0].king;
      const fire = (type, id, dx, dy) => {
        const [clientX, clientY] = r.scr(k.x + dx, k.y + dy);
        canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX, clientY, bubbles: true }));
      };
      fire('pointerdown', 13, 110, 150);
      const second = r.G.holds.has(13);
      fire('lostpointercapture', 13, 110, 150);
      const released = !r.G.holds.has(13);
      fire('pointercancel', 13, 110, 150);
      fire('pointerdown', 10, 110, 150);
      const started = r.G.holds.has(10);
      for (const id of [11, 12]) {
        fire('pointerdown', id, 90, 0);
        fire('pointerup', id, 90, 0);
      }
      const kept = r.G.holds.has(10);
      fire('pointercancel', 10, 110, 150);
      fire('pointerdown', 14, 110, 150);
      const beforeBlur = r.G.holds.has(14);
      window.dispatchEvent(new Event('blur'));
      return { started, kept, second, released, beforeBlur, remaining: r.G.holds.size };
    });
    console.log({ gestures, errors });
    assert.deepEqual(gestures, { started: true, kept: true, second: true, released: true, beforeBlur: true, remaining: 0 });

    // A denied press that moves only on release must not be a first tap.
    const deniedDrag = await page.evaluate(() => {
      const r = window.__rts, canvas = document.querySelector('#c');
      const k = r.G.sides[1].king, before = r.G.stats.dtap;
      r.scenarioAPI().group(0, k.x - 100, k.y, 6, 'hold', 'denied-drag');
      const fire = (type, id, dy) => {
        const [clientX, clientY] = r.scr(k.x, k.y + dy);
        canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX, clientY, bubbles: true }));
      };
      fire('pointerdown', 24, 0);
      const held = r.G.holds.has(24);
      fire('pointerup', 24, 190);
      fire('pointerdown', 25, 0);
      fire('pointerup', 25, 0);
      window.dispatchEvent(new Event('blur'));
      return { held, charges: r.G.stats.dtap - before };
    });
    console.log({ deniedDrag });
    assert.deepEqual(deniedDrag, { held: false, charges: 0 }, 'a skipped drag on the rival king counted as a tap');

    // Pointer capture can deliver positions outside the board, where the
    // terrain ray has no hit. An off-board swipe must not become a king tap.
    const offBoardDrag = await page.evaluate(() => {
      const r = window.__rts, canvas = document.querySelector('#c');
      const k = r.G.sides[1].king;
      const [x, y] = r.scr(k.x, k.y);
      const fire = (type, id, outside = false) => canvas.dispatchEvent(new PointerEvent(type, {
        pointerId: id, pointerType: 'touch', clientX: outside ? innerWidth + 100 : x,
        clientY: outside ? -100 : y, bubbles: true
      }));
      const attempt = (mode) => {
        window.dispatchEvent(new Event('blur'));
        const before = r.G.stats.dtap;
        fire('pointerdown', 41);
        if (mode === 'return') fire('pointermove', 41, true);
        fire('pointerup', 41, mode === 'release');
        fire('pointerdown', 42); fire('pointerup', 42);
        return r.G.stats.dtap - before;
      };
      const result = ['release', 'return', 'tap'].map(attempt);
      window.dispatchEvent(new Event('blur'));
      return result;
    });
    console.log({ offBoardDrag });
    assert.deepEqual(offBoardDrag, [0, 0, 1], 'off-board swipe counted as a tap, or a true double tap was lost');

    // A browser can coalesce an outward-and-return swipe into a single move
    // whose final coordinates equal the press. The intermediate sample is
    // still a drag, even though a seal could not start on the enemy king.
    const coalescedDrag = await page.evaluate(() => {
      const r = window.__rts, canvas = document.querySelector('#c');
      const k = r.G.sides[1].king;
      const ev = (type, id, dy) => {
        const [clientX, clientY] = r.scr(k.x, k.y + dy);
        return new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX, clientY, bubbles: true });
      };
      const attempt = (dy) => {
        window.dispatchEvent(new Event('blur'));
        const before = r.G.stats.dtap;
        canvas.dispatchEvent(ev('pointerdown', 31, 0));
        const move = ev('pointermove', 31, 0);
        Object.defineProperty(move, 'getCoalescedEvents', { value: () =>
          [ev('pointermove', 31, dy), ev('pointermove', 31, 0)] });
        canvas.dispatchEvent(move);
        canvas.dispatchEvent(ev('pointerup', 31, 0));
        canvas.dispatchEvent(ev('pointerdown', 32, 0));
        canvas.dispatchEvent(ev('pointerup', 32, 0));
        return r.G.stats.dtap - before;
      };
      const result = [attempt(190), attempt(2)];
      window.dispatchEvent(new Event('blur'));
      return result;
    });
    console.log({ coalescedDrag });
    assert.deepEqual(coalescedDrag, [0, 1], 'coalesced swipe counted as a tap, or tap jitter stopped a true double tap');

    // The release may be the first sample past the drag threshold.
    const drag = await page.evaluate(() => {
      const r = window.__rts, canvas = document.querySelector('#c');
      const k = r.G.sides[0].king, x = k.x + 90, y = k.y;
      r.scenarioAPI().group(0, x, y, 1, 'hold', 'release');
      const unit = r.G.soldiers.at(-1), before = r.G.stats.cmd;
      const fire = (type, pointerId, dy) => {
        const [clientX, clientY] = r.scr(x, y + dy);
        canvas.dispatchEvent(new PointerEvent(type, { pointerId, pointerType: 'touch', clientX, clientY, bubbles: true }));
      };
      fire('pointerdown', 21, 0);
      fire('pointerup', 21, 0);
      fire('pointerdown', 22, 0);
      const picked = unit.mode === 'cmd';
      fire('pointerup', 22, 120);
      return { picked, orders: r.G.stats.cmd - before, selected: !!r.G.sel, moved: unit.ay > y + 90 };
    });
    console.log({ drag });
    assert.deepEqual(drag, { picked: true, orders: 1, selected: false, moved: true });
    // A fast stroke may have no pointermove before the finger lifts.
    const stroke = await page.evaluate(() => {
      const r = window.__rts, canvas = document.querySelector('#c');
      const k = r.G.sides[0].king, before = r.G.stats.line;
      const fire = (type, dy) => {
        const [clientX, clientY] = r.scr(k.x + 110, k.y + dy);
        canvas.dispatchEvent(new PointerEvent(type, { pointerId: 23, pointerType: 'touch', clientX, clientY, bubbles: true }));
        return [clientX, clientY];
      };
      const [x, y] = fire('pointerdown', -190);
      const h = r.G.holds.get(23);
      const [u, v] = fire('pointerup', 190);
      return { started: !!h, px: Math.hypot(u - x, v - y), length: h?.len, lines: r.G.stats.line - before };
    });
    console.log({ stroke });
    assert.ok(stroke.started && stroke.px > 110);
    assert.equal(stroke.lines, 1, 'lost long stroke without a pointermove');
    assert.ok(stroke.length > 300, 'stroke missed its release position');


    for (let i = 0; i < 2; i++) {
      await page.tap('#btnPause');
      await page.tap('#pRestart');
      await page.waitForFunction(() => window.__rts.G?.scen === window.__rts.SCENARIOS[0] &&
        performance.now() - window.__rts.G.readyAt > 600);
      assert.equal(await page.evaluate(() => window.__rts.G.holds.size), 0);
    }
    await page.tap('#btnPause'); await page.tap('#pQuit');
    await page.locator('#title').waitFor();
    // Stub only the Android exit bridge. A first Back soon after startup,
    // or after visiting another screen, must never exit the app.
    const exits = await page.evaluate(() => {
      const original = window.Capacitor;
      let n = 0, now = 500;
      window.Capacitor = { Plugins: { App: { exitApp() { n++; } } } };
      Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
      try {
        const back = () => { window.__rts.onBack(); return n; };
        const first = back();
        now = 800;
        const second = back();
        now = 3000;
        const next = back();
        document.querySelector('#mOpt').click();
        back();
        return [first, second, next, back()];
      } finally {
        delete performance.now;
        window.Capacitor = original;
      }
    });
    console.log({ exits });
    assert.deepEqual(exits, [0, 1, 1, 1]);
    // Exercise the same persisted records a returning player opens. A stale
    // reveal callback must not consume the scene after leaving the roster.
    const reload = async () => {
      await page.reload();
      await page.waitForFunction(() => window.__rtsBooted && window.__rts.renderer.info.render.calls > 0);
    };
    await page.evaluate(() => {
      const rivals = window.__rts.OPPONENTS.filter(o => !o.hidden);
      const scores = Object.fromEntries(rivals.map(o => [o.id, { w: 1, l: 0, s: 2 }]));
      localStorage.setItem('sudam.opp', JSON.stringify(scores));
    });
    await reload();
    const left = await page.evaluate(async () => {
      document.querySelector('#mPlay').click();
      window.__rts.onBack();
      await new Promise(resolve => setTimeout(resolve, 450));
      return { title: !document.querySelector('#title').classList.contains('hidden'),
        revealed: !!JSON.parse(localStorage.getItem('sudam.opp'))._revealed };
    });
    console.log({ left });
    assert.deepEqual(left, { title: true, revealed: false });
    await page.tap('#mPlay');
    await page.locator('#reveal').waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sudam.opp'))._revealed), true);
    await page.evaluate(() => {
      localStorage.setItem('sudam.opp', JSON.stringify({ dongi: { w: 2, s: 9 }, dolsoe: { w: 1, l: 2, s: 2 } }));
      localStorage.setItem('sudam.opts', JSON.stringify({ music: 'bad', sfx: 35 }));
    });
    await reload();
    const recovered = await page.evaluate(() => {
      const r = window.__rts;
      document.querySelector('#mPlay').click();
      const roster = !document.querySelector('#roster').classList.contains('hidden');
      r.newGame('ai', false, { opp: r.OPPONENTS[0] });
      r.endGame(1, 'score');
      const record = JSON.parse(localStorage.getItem('sudam.opp'));
      return { roster, music: r.AU.musicVol, sfx: r.AU.sfxVol, first: record.dongi, second: record.dolsoe };
    });
    console.log({ recovered, errors });
    assert.deepEqual(recovered, { roster: true, music: 1, sfx: 0.35,
      first: { w: 2, l: 1, s: 3 }, second: { w: 1, l: 2, s: 2 } });
    // Drive the real link callbacks without contacting a relay. The result is
    // populated immediately but revealed later, so replies can precede it.
    await page.evaluate(() => localStorage.setItem('sudam.map', 'deep-mountains'));
    await page.goto('http://127.0.0.1:8231/?notitle&nosw&noscene');
    await page.waitForFunction(() => window.__rtsBooted && window.__rts.MAP);
    const rematch = await page.evaluate(async () => {
      const r = window.__rts, original = window.WebSocket, sent = [];
      let socket;
      window.WebSocket = class {
        constructor() { socket = this; this.readyState = 1; }
        send(raw) { if (typeof raw === 'string') sent.push(JSON.parse(raw)); }
        close() { this.readyState = 3; this.onclose(); }
      };
      try { r.netJoin('test'); } finally { window.WebSocket = original; }
      socket.onopen();
      const receive = (s, fields = {}) => socket.onmessage({ data: JSON.stringify({ s, ...fields }) });
      const again = document.querySelector('#rAgain');
      const ready = seed => receive('ready', { role: 'host', seed, kind: 'open' });
      const localMap = r.MAP.key;
      if (!localMap.startsWith('spec:deep-mountains:')) throw Error('saved map not loaded');
      receive('joined', { seat: 'local' });
      ready(77);
      if (r.MAP.key !== 'seed:77') throw Error('relay map not loaded');
      // The host keeps simulating while its pause menu is visible. A
      // resignation can arrive before an already queued Quit click.
      const click = id => document.getElementById(id).click();
      const hidden = id => document.getElementById(id).classList.contains('hidden');
      click('btnPause');
      if (hidden('pause')) throw Error('expected the host pause menu');
      socket.onmessage({ data: JSON.stringify({ t: 'rs' }) });
      const closedPause = hidden('pause');
      click('pQuit');
      const keptResult = r.G?.over?.winner === 0 && r.G.over.how === 'resign';
      r.netHostTick(1);
      const reported = sent.filter(m => m.s === 'over' && m.w === 0 && m.how === 'resign').length;
      const initial = again.textContent;
      receive('again');
      const invited = again.textContent !== initial;
      const waitForResult = async () => {
        const start = performance.now();
        while (hidden('over')) {
          if (performance.now() - start > 10000) throw Error('result never shown');
          await new Promise(resolve => requestAnimationFrame(resolve));
        }
      };
      await waitForResult();
      again.click();
      const waiting = again.disabled;
      again.click();
      const requests = sent.filter(m => m.s === 'again').length;
      ready(78);
      const match = r.G;
      click('pQuit');
      // A queued result click can arrive after the relay starts the rematch.
      again.click();
      if (sent.filter(m => m.s === 'again').length !== requests) throw Error('stale result requested a further rematch');
      click('rQuit');
      const fresh = r.G === match && !r.G.over && r.NET.state === 'playing' && socket.readyState === 1;
      if (!fresh) throw Error('stale result quit the new online match');
      click('btnPause'); click('pOpt');
      if (hidden('opts')) throw Error('expected settings over the online game');
      r.endGame(1, 'score');
      const closedOptions = hidden('opts');
      const reset = !again.disabled && again.textContent === initial;
      receive('gone');
      const gone = again.disabled, goneLabel = again.textContent;
      ready(79);
      r.endGame(0, 'score');
      const capacitor = window.Capacitor;
      let exits = 0;
      window.Capacitor = { Plugins: { App: { exitApp() { exits++; } } } };
      try { r.onBack(); r.onBack(); } finally { window.Capacitor = capacitor; }
      await waitForResult();
      again.click();
      socket.close();
      const disconnected = again.disabled && again.textContent === goneLabel && gone;
      // Use a fresh link for the server-restart case.
      const MockSocket = socket.constructor;
      window.WebSocket = MockSocket;
      try { r.netJoin('new-table'); } finally { window.WebSocket = original; }
      socket.onopen();
      ready(80);
      r.endGame(1, 'score');
      receive('error', { why: 'restart' });
      const closed = again.disabled && again.textContent === goneLabel;
      receive('ready', { role: 'guest', seed: 81, kind: 'quick' });
      r.endGame(0, 'score');
      receive('gone');
      const quick = !again.disabled && again.textContent !== goneLabel;
      r.newGame('ai', false, { opp: r.OPPONENTS[0] });
      return { reported, fresh, closedPause, keptResult, closedOptions, exits, closed, quick, invited, waiting, requests, reset, gone, disconnected, restored: r.MAP.key === localMap };
    });
    console.log({ rematch });
    assert.deepEqual(rematch, { reported: 1, fresh: true, closedPause: true, keptResult: true, closedOptions: true, exits: 0,
      closed: true, quick: true, invited: true, waiting: true, requests: 1, reset: true,
      gone: true, disconnected: true, restored: true });
    // Enter from the roster so the result buttons have a real restart target.
    const terrain = await page.evaluate(() => {
      const r = window.__rts, click = s => document.querySelector(s).click();
      click('#btnPause'); click('#pQuit'); click('#mPlay'); click('#oppCards button'); click('#btnStart');
      const key = r.MAP.key;
      r.endGame(0, 'score');
      return key;
    });
    await page.locator('#over').waitFor();
    const retry = await page.evaluate(key => {
      const r = window.__rts, click = s => document.querySelector(s).click();
      const result = r.G;
      click('#rNext');
      click('#rAgain');
      if (r.G !== result || document.querySelector('#setup').classList.contains('hidden')) throw Error('stale retry dismissed setup');
      click('#btnNewMap'); click('#mapCards [data-id="river-bend"]'); click('#mapUse');
      r.onBack();
      const preserved = !!r.G && r.G === result && !document.querySelector('#over').classList.contains('hidden');
      click('#rAgain');
      const restarted = r.G;
      click('#rAgain'); click('#rNew'); click('#rNext'); click('#rQuit');
      const same = r.G === restarted && r.MAP.key === key && r.G.opp.id === 'dongi' &&
        document.querySelector('#setup').classList.contains('hidden');
      r.endGame(0, 'score');
      return { preserved, same };
    }, terrain);
    await page.locator('#over').waitFor();
    const next = await page.evaluate(async () => {
      const r = window.__rts, click = s => document.querySelector(s).click();
      click('#rNext'); click('#btnStart');
      const switched = r.MAP.key.startsWith('spec:river-bend:') && r.G.opp.id === 'dolsoe' && !r.G.over;
      const calls = [], say = r.AU.say;
      r.AU.say = line => calls.push(line);
      try {
        click('#btnPause'); click('#pQuit');
        await new Promise(resolve => setTimeout(resolve, 450));
      } finally { r.AU.say = say; }
      return { switched, lateStart: calls.includes('battle-start') };
    });
    console.log({ retry, next });
    assert.deepEqual(retry, { preserved: true, same: true });
    assert.deepEqual(next, { switched: true, lateStart: false });
    // Exercise story navigation with scenes enabled. Reproduce a queued
    // Continue click after Back and a hint requested before the intro timer.
    // Every lesson before 강가의 무리 is done. The second day's scene opens its first lesson (집과 금빛 선);
    // 강가의 무리 itself starts on the board.
    await page.evaluate(() => { const r = window.__rts, done = {}; for (const sc of r.SCENARIOS) { if (sc.id === 'pz-river') break; done[sc.id] = 1; } localStorage.setItem('sudam.scen', JSON.stringify(done)); });
    // A requested hint must still play after the 1.5s automatic-line cutoff.
    await page.route('**/pz-river-hint-*.mp3', async route => {
      await new Promise(resolve => setTimeout(resolve, 2000));
      await route.continue();
    });
    await page.goto('http://127.0.0.1:8231/?notitle&nosw&seed=11');
    await page.waitForFunction(() => window.__rtsBooted && window.__rts.MAP);
    const lesson = await page.evaluate(() => {
      const r = window.__rts, click = selector => document.querySelector(selector).click();
      const card = id => `#scenCards .card[data-lesson="${id}"]`;
      const river = card('pz-river'), day = card('d-land');
      click('#mScen'); click(day);
      if (document.querySelector('#prologue').classList.contains('hidden')) throw Error('scene not shown');
      r.onBack();
      const list = !document.querySelector('#scen').classList.contains('hidden');
      click('#prGo');
      const cancelled = !r.G && !JSON.parse(localStorage.getItem('sudam.scenes') || '{}')['d-land'];
      if (!list || !cancelled) throw Error('dismissed lesson advanced');
      click(day);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      if (document.querySelector('#scen').classList.contains('hidden')) throw Error('Escape lost lesson list');
      click(river);
      if (r.G?.scen?.id !== 'pz-river') throw Error('river lesson did not start on the board');
      click('#btnHint');
      return { list, cancelled };
    });
    assert.deepEqual(lesson, { list: true, cancelled: true });
    // Restart while the hint is actually playing, after the scheduled
    // introduction has had a chance to overwrite it.
    await page.waitForFunction(() => {
      const { G, AU } = window.__rts;
      return G.tutor?.key === 'pz.river.hint' && performance.now() - G.tutor.at > 1000 && AU.voiceWait() > 1;
    });
    const remaining = await page.evaluate(() => {
      document.querySelector('#btnPause').click();
      document.querySelector('#pRestart').click();
      return window.__rts.AU.voiceWait();
    });
    assert.ok(remaining < 0.05, 'previous hint still playing after restart: ' + remaining + 's');
    await page.waitForFunction(() => window.__rts.G.tutor?.key === 'pz.river.intro');
    console.log({ lesson, remaining });
    // The first drill is read at the player's pace: each 다음 shows the next line and marks part of the
    // screen, Enter works like the button, and the last one leads on to the next drill.
    await page.goto('http://127.0.0.1:8231/?notitle&nosw&noscene&seed=11');
    await page.waitForFunction(() => window.__rtsBooted && window.__rts.MAP);
    await page.evaluate(() => { localStorage.removeItem('sudam.scen'); window.__rts.startScenario(0, true); });
    const marks = [];
    for (let i = 0; i < 10; i++) {
      await page.waitForFunction(i => window.__rts.G.scState.i === i && !document.querySelector('#tutorNext').classList.contains('hidden'), i);
      await page.waitForTimeout(550);
      marks.push(await page.evaluate(() => [...document.querySelectorAll('.hl')].map(e => e.id || e.firstElementChild?.id).join(',')));
      if (i === 3) await page.keyboard.press('Enter');
      else await page.locator('#tutorNext').dispatchEvent('pointerdown');
    }
    await page.waitForFunction(() => window.__rts.G?.scen?.id === window.__rts.SCENARIOS[1].id, null, { timeout: 10000 });
    console.log({ marks });
    assert.deepEqual(marks, ['', '', 'nameL,scoreL', 'scoreL,scoreR', 'kiL', 'metaL', 'hpL', 'metaL', 'timer', 'sideR']);
    assert.deepEqual(errors, []);
    // Release the first WebGL renderer before starting the independent fixtures.
    await page.close();
    await require('./destructive-confirm-smoke.cjs')(browser);
    await require('./sync-consent-smoke.cjs')(browser);
    // A device that cannot keep anything (private mode, storage full) still plays, and says so once, on the title.
    {
      const p2 = await browser.newPage({ viewport: { width: 844, height: 390 } });
      const errs = []; p2.on('pageerror', (e) => errs.push(e.message));
      await p2.addInitScript(() => { Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; });
      await p2.goto('http://127.0.0.1:8231/?notitle&nosw&noscene&lang=ko&seed=3');
      await p2.waitForFunction(() => window.__rtsBooted && document.getElementById('toast').style.opacity === '1', null, { timeout: 5000 });
      const note = await p2.evaluate(() => [document.getElementById('toast').textContent, getComputedStyle(document.getElementById('toast')).display]);
      assert.match(note[0], /저장되지 않아요/); assert.notEqual(note[1], 'none');
      assert.deepEqual(errs, []);
      await p2.close();
      // and on a first visit, where the ident lies over everything until it is touched, the note comes after it
      const p3 = await browser.newPage({ viewport: { width: 844, height: 390 } });
      await p3.addInitScript(() => { Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; });
      await p3.goto('http://127.0.0.1:8231/?nosw&noscene&lang=ko&seed=3');
      await p3.waitForFunction(() => window.__rtsBooted && document.getElementById('ident')); await p3.waitForTimeout(1500);
      assert.notEqual(await p3.evaluate(() => document.getElementById('toast').style.opacity), '1', 'the note is said behind the ident');
      await p3.mouse.click(420, 200);
      await p3.waitForFunction(() => { const i = document.getElementById('ident'), el = document.getElementById('toast'); return (!i || i.classList.contains('out')) && el.style.opacity === '1' && /저장되지 않아요/.test(el.textContent); }, null, { timeout: 15000 });
      await p3.close();
    }
    // A short deterministic gate fits the existing CI time budget; ASTRA
    // also runs the full 20-seed suite standalone on each bug hunt.
    await require('./lifecycle-stress.cjs')(browser, 4);
    await require('./scenery-smoke.cjs')(browser);
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
