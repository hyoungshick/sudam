// Seeded multi-touch fuzzer for the board. Serve the checkout on port 8231,
// then: node tools/fuzz-input.cjs [seeds] [steps]
// Fingers press, drag (also off the board and back), flick, double-tap, get
// cancelled or lose capture; the window loses focus, the game is paused,
// restarted or ended in the middle of gestures. Invariants:
//   - no page error, no non-finite state, ki within [0, max]
//   - a lifted, cancelled or lost finger leaves no seal behind, and does not
//     cancel another finger's seal
//   - with no finger down, no band is being led (G.cmds empty)
//   - pause, blur and the end of the game leave no input active
//   - a charge or an attack-move only follows two taps at the same spot
//   - events of fingers from a previous game have no effect on the next
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';

async function fuzz(browser, seed, steps) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(BASE + '?notitle&nosw&noscene&seed=' + seed, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__rtsBooted && window.__rts.renderer.info.render.calls > 0);
    const out = await page.evaluate(async ({ seed, steps }) => {
      const r = window.__rts, canvas = document.querySelector('#c');
      r.AU.running = () => false; // beats follow the stepped game clock, not the wall-clock audio
      let s = seed * 2654435761 >>> 0 || 1;
      const rnd = (n) => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) % n; };
      const trace = [], counts = {};
      const fire = (type, id, p, extra) => canvas.dispatchEvent(new PointerEvent(type, Object.assign({ pointerId: id, pointerType: 'touch', clientX: p[0], clientY: p[1], bubbles: true, isPrimary: id === 11 }, extra)));
      const count = (k) => { counts[k] = (counts[k] || 0) + 1; };
      const fail = (what, extra) => { throw new Error(JSON.stringify({ seed, what, extra, trace: trace.slice(-16) })); };
      const start = (mode) => {
        r.newGame(mode, true, { opp: r.OPPONENTS[rnd(3)] }); r.G.aiOn = false; r.G.readyAt = -1e9;
        // gather a few bands first, so picks, orders and charges have soldiers to work with
        const G0 = r.G;
        for (let n = 0; n < 4; n++) {
          const tm = G0.mode === '2p' ? n % 2 : 0, k = G0.sides[tm].king, pos = r.scr(k.x + (tm ? -1 : 1) * (90 + n * 45), k.y + (n % 2 ? 90 : -90));
          fire('pointerdown', 90 + n, pos); for (let t = 0; t < 70; t++) r.step(1 / 30); fire('pointerup', 90 + n, pos);
          for (let t = 0; t < 30; t++) r.step(1 / 30);
        }
        G0.readyAt = -1e9;
      };
      start(rnd(3) ? 'ai' : '2p');
      let g = r.G, paused = false;
      const active = new Map();            // id -> [x, y] screen position while down
      let lastTapUp = null;                // last quick, unmoved lift of any finger (the game's lastTap)
      const disp = new Map(), second = new Set(), origin = new Map();
      const track = (id, pos) => { const o = origin.get(id); disp.set(id, Math.max(disp.get(id) || 0, o ? Math.hypot(pos[0] - o[0], pos[1] - o[1]) : 0)); };
      const own = () => {
        const tm = g.mode === '2p' ? rnd(2) : 0, k = g.sides[tm].king, mine = g.soldiers.filter((q) => q.team === tm);
        if (mine.length && rnd(3) === 0) { const q = mine[rnd(mine.length)]; return r.scr(q.x, q.y); }
        return r.scr(k.x + (tm ? -1 : 1) * (40 + rnd(260)), k.y + rnd(301) - 150);
      };
      const enemyKing = () => { const k = g.sides[1].king; return r.scr(k.x, k.y); };
      const near = (a, b) => a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 60;
      const quiet = () => g.holds.size === 0 && !g.cmds.some(Boolean);
      const blocked = () => paused || g.over || r.G !== g;
      const terminalState = () => JSON.stringify({ stats: g.stats, tap: g.tap.t, sel: !!g.sel, learn: localStorage.getItem('sudam.learn') });
      for (let i = 0; i < steps; i++) {
        const finished = g.over ? terminalState() : null, previous = g;
        const a = rnd(22), id = 11 + rnd(3), p = active.get(id);
        const before = { atk: g.stats.atk || 0, dtap: g.stats.dtap || 0, cmd: g.stats.cmd || 0, sel: !!g.sel, command: g.cmds.some(Boolean) };
        let what = '', down = null, consumed = null;
        if (a <= 5 && !p) {
          const pos = rnd(6) === 0 ? enemyKing() : (lastTapUp && rnd(3) === 0 ? [lastTapUp[0] + rnd(21) - 10, lastTapUp[1] + rnd(21) - 10] : own());
          down = pos; active.set(id, pos); origin.set(id, pos); disp.set(id, 0); second.delete(id);
          consumed = lastTapUp && near(lastTapUp, pos) ? lastTapUp : null; if (consumed) { lastTapUp = null; second.add(id); }
          fire('pointerdown', id, pos); what = 'down'; count('down');
          if (g.holds.has(id)) count('seal');
        } else if (a <= 8 && p) {
          const k = rnd(5), pos = k === 0 ? [-200, -200] : k === 1 ? [p[0] + rnd(13) - 6, p[1] + rnd(13) - 6] : own();
          active.set(id, pos); track(id, k === 0 ? [1e6, 1e6] : pos); fire('pointermove', id, pos); what = k === 0 ? 'move off board' : 'move'; count('move');
        } else if (a === 9 && p) {
          // out and straight back: a returning swipe is not a tap
          const back = p.slice(); disp.set(id, 1e6); fire('pointermove', id, own()); fire('pointermove', id, back); what = 'swipe back'; count('swipeBack');
        } else if (a <= 13 && p) {
          const type = a === 13 ? (rnd(2) ? 'pointercancel' : 'lostpointercapture') : 'pointerup';
          const others = [...g.holds.keys()].filter((k) => k !== id);
          const tapLike = type === 'pointerup' && (disp.get(id) || 0) < 10 && !second.has(id);
          fire(type, id, p); active.delete(id); what = type; count(type);
          if (!blocked()) {
            if (g.holds.has(id)) fail('a lifted finger left its seal', { id, type });
            if (!others.every((k) => g.holds.has(k) || g.over)) fail('one finger cancelled another', { id, others });
          }
          if (tapLike) lastTapUp = origin.get(id);
        } else if (a === 14) {
          lastTapUp = null; r.onBack(); paused = !!document.getElementById('pause') && !document.getElementById('pause').classList.contains('hidden'); what = paused ? 'pause' : 'back'; count('back');
          if (paused && !quiet()) fail('pause left input active');
        } else if (a === 15 && !blocked()) {
          lastTapUp = null; window.dispatchEvent(new Event('blur')); what = 'blur'; count('blur');
          if (!quiet()) fail('blur left input active');
        } else if (a === 16 && rnd(5) === 0) {
          what = 'restart'; count('restart');
          if (paused) { r.onBack(); paused = false; }
          const old = g; start(rnd(3) ? 'ai' : '2p'); g = r.G;
          // the old game's fingers lift late
          for (const [k, q] of active) fire(rnd(2) ? 'pointerup' : 'pointermove', k, q);
          active.clear(); lastTapUp = null;
          if (g === old || !quiet()) fail('fingers of the last game reached the new one');
        } else if (a === 17 && !g.over && rnd(4) === 0) {
          what = 'game ends'; count('end'); r.endGame(rnd(2), 'king');
          if (g.holds.size) fail('the end of the game left a seal');
        } else if (a >= 18 && !p && !blocked()) {
          // two quick taps: on our soldiers (a pick, then maybe an order) or on the rival king (a charge)
          const pos = rnd(3) ? own() : enemyKing(), id2 = id;
          lastTapUp = null; origin.set(id2, pos); disp.set(id2, 0); second.delete(id2);
          fire('pointerdown', id2, pos); fire('pointerup', id2, pos); lastTapUp = pos;
          const pos2 = [pos[0] + rnd(21) - 10, pos[1] + rnd(21) - 10];
          down = pos2; consumed = lastTapUp; lastTapUp = null; second.add(id2); origin.set(id2, pos2); disp.set(id2, 0);
          active.set(id2, pos2); fire('pointerdown', id2, pos2); what = 'double tap'; count('doubleTap');
        } else {
          what = 'tick'; if (!paused && !g.over) for (let t = 0; t < 12; t++) r.step(1 / 30);
        }
        trace.push([i, what, id, down || p || null]);
        if (finished && g === previous && r.G === g && terminalState() !== finished) fail('a finished game accepted an input', { what, before: finished, after: terminalState() });
        if (r.G === g && what === 'pointerup' && !before.command &&
            ((g.stats.cmd || 0) > before.cmd || (g.sel && !before.sel))) fail('a lift without a live command made an order or pick', { id, what });
        if (r.G === g && (g.stats.cmd || 0) > before.cmd) count('order');
        if (r.G === g && g.sel && !before.sel) count('pick');
        if ((g.stats.atk || 0) > before.atk || (g.stats.dtap || 0) > before.dtap) {
          count('charge');
          if (!down) fail('a charge without a press', { what });
          if (!consumed && !before.sel) fail('a charge without two taps at the same spot or a picked band', { down });
        }
        if (!g.sides.every((sd) => Number.isFinite(sd.ki) && sd.ki >= -1e-6 && sd.ki <= r.CFG.kiMax + 1e-6 && Number.isFinite(sd.king.x) && Number.isFinite(sd.king.y))) fail('ki or king out of range');
        if (!g.soldiers.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))) fail('non-finite soldier');
        if (!active.size && !blocked() && g.cmds.some(Boolean) && g.mode !== '2p') fail('a band is still led with no finger down');
      }
      for (const [k, q] of active) fire('pointercancel', k, q);
      if (!g.over && r.G === g && g.holds.size) fail('seals left after every finger was cancelled');
      return counts;
    }, { seed, steps });
    if (errors.length) throw new Error(JSON.stringify({ seed, what: 'page error', errors }));
    return out;
  } finally { await page.close(); }
}

async function main() {
  const { chromium } = require('playwright-core');
  const seeds = +(process.argv[2] || 30), steps = +(process.argv[3] || 300), from = +(process.argv[4] || 1);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const failures = [], total = {};
  try {
    try { await require('./terminal-input-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.log('terminal input FAIL', e.message); }
    try { await require('./command-lifetime-smoke.cjs')(browser); }
    catch (e) { failures.push(e.message); console.log('command lifetime FAIL', e.message); }
    for (let seed = from; seed < from + seeds; seed++) {
      try { const c = await fuzz(browser, seed, steps); for (const [k, v] of Object.entries(c)) total[k] = (total[k] || 0) + v; }
      catch (e) { failures.push(e.message); console.log('seed', seed, 'FAIL', e.message.slice(0, 1500)); }
    }
  } finally { await browser.close(); }
  console.log(`${seeds} seeds x ${steps} steps, ${failures.length} failed`, JSON.stringify(total));
  if (failures.length) process.exitCode = 1;
}
module.exports = fuzz;
if (require.main === module) main().catch((e) => { console.error(e); process.exitCode = 1; });
