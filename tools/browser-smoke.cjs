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

    for (let i = 0; i < 2; i++) {
      await page.tap('#btnPause');
      await page.tap('#pRestart');
      await page.waitForFunction(() => window.__rts.G?.scen?.id === 'first-game' &&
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
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
