// The online game under a bad link and odd moments, in real time: two copies of the game linked through a delay, one the
// 판주 and one the other device, each at its own frame rate. Checks that the same stroke gives the same army at
// 50 to 500 ms, at 20 and 60 frames a second; that a stroke cut by a lost link leaves nothing behind on the 판주 and
// gives its ki back; that the other device left in the background catches up; that two kings falling together and a
// king falling as the time runs out are judged right; and that a table plays twenty games in a row.
//   node server/robusttest.mjs
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
import { startRelay } from './relay.mjs';

// on CI, a failure is said where it can be read without the log
for (const ev of ['uncaughtException', 'unhandledRejection']) process.on(ev, (e) => { console.log('::error::robusttest: ' + String(e && e.message || e).replace(/\n/g, ' ').slice(0, 300)); process.exit(1); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const army = (G, tm) => { let n = G.sides[tm].pending; for (const s of G.soldiers) if (s.team === tm) n++; for (const h of G.holds.values()) if (h.team === tm) n += h.count; return n; };
const holdsOf = (G, tm) => [...G.holds.entries()].filter(([, h]) => h.team === tm);
const clone = (m) => JSON.parse(JSON.stringify(m));

// two games linked through a link `lat` ms each way; each side steps at its own rate in real time
async function pair(seed, { lat = 0, hostHz = 30, guestHz = 30 } = {}) {
  const H = await loadGame('?notitle&nosw&norender&noscene'), O = await loadGame('?notitle&nosw&norender&noscene');
  const P = { H, O, lat, up: true, guestAsleep: false, queued: [] };
  const later = (f) => { if (!P.up) return; if (P.lat) setTimeout(() => { if (P.up) f(); }, P.lat); else f(); };
  const toGuest = (f) => later(() => { if (P.guestAsleep) P.queued.push(f); else f(); });
  H.NET.link = { open: true, waiting: 0, send: () => {}, sendBin: (b) => { const c = b.slice(0); toGuest(() => O.netApply(c)); }, close() {}, drop() {} };
  O.NET.link = { open: true, waiting: 0, send: (m) => { if (!m.s) { const c = clone(m); later(() => H.netHostInput(c)); } }, sendBin: () => {}, close() {}, drop() {} };
  H.netStart('host', seed); O.netStart('guest', seed);
  for (let i = 0; i < 90; i++) { H.step(1 / 30); H.netHostTick(1 / 30); O.step(1 / 30); }
  // the frame loop, in real time
  const hd = 1 / hostHz, gd = 1 / guestHz; let last = performance.now(), ha = 0, ga = 0;
  P.timer = setInterval(() => {
    const now = performance.now(), el = Math.min(0.25, (now - last) / 1000); last = now; ha += el; ga += el;
    while (ha >= hd) { ha -= hd; if (!H.G.over) { H.step(hd); H.netHostTick(hd); } }
    while (ga >= gd) { ga -= gd; if (!P.guestAsleep) O.step(gd); }
  }, 4);
  P.stop = () => clearInterval(P.timer);
  P.wake = () => { P.guestAsleep = false; for (const f of P.queued.splice(0)) f(); };
  return P;
}

// a straight stroke of `len` drawn over `ms` by side tm on game R, beside its king
async function stroke(R, tm, ms, id, len = 200, dx = 0) {
  const k = R.G.sides[tm].king, x = k.x + (tm ? -70 : 70) + dx, y0 = k.y - len / 2;
  R.beginHold(id, tm, x, y0);
  const n = Math.max(4, Math.round(ms / 33));
  for (let i = 1; i <= n; i++) { await sleep(ms / n); R.moveHold(id, x, y0 + len * i / n); }
  R.endHold(id, false);
}

const rows = [];
// 1. the same stroke, the same army, whatever the link and the frame rate
for (const [lat, hostHz, guestHz] of [[50, 30, 30], [100, 30, 30], [200, 30, 30], [500, 30, 30], [100, 60, 20], [100, 20, 60]]) {
  for (const [ms, len] of [[400, 200], [1200, 200], [800, 0], [2000, 0]]) { // a line, and a seal held still (its count is its time)
    const P = await pair(4242, { lat, hostHz, guestHz }), { H, O } = P;
    const before = [army(H.G, 0), army(H.G, 1)];
    await Promise.all([stroke(H, 0, ms, 'a' + ms, len), stroke(O, 1, ms, 'b' + ms, len)]);
    await sleep(lat * 2 + 900);
    const got = [army(H.G, 0) - before[0], army(H.G, 1) - before[1]];
    rows.push({ test: len ? 'line' : 'seal', lat, hostHz, guestHz, ms, host: got[0], other: got[1], left: holdsOf(H.G, 1).length });
    P.stop();
    assert.ok(got[0] >= 4, JSON.stringify(rows.at(-1)));
    assert.ok(Math.abs(got[0] - got[1]) <= 2, 'the same stroke gives the same army: ' + JSON.stringify(rows.at(-1)));
    assert.equal(holdsOf(H.G, 1).length, 0, 'no stroke left open on the 판주: ' + JSON.stringify(rows.at(-1)));
    // the other device agrees on the kings, once the last board has reached it
    H.netHostTick(1); await sleep(lat + 60); for (let i = 0; i < 20; i++) O.step(1 / 30);
    for (const tm of [0, 1]) { const a = H.G.sides[tm].king, b = O.G.sides[tm].king; assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 6, 'king ' + tm); }
  }
}

// 2. the link drops while the other device is pressing; it lets go while cut off, and comes back
{
  const P = await pair(777, { lat: 60 }), { H, O } = P;
  const k = O.G.sides[1].king, x0 = k.x - 70, y0 = k.y;
  const ki0 = H.G.sides[1].ki;
  O.beginHold('q', 1, x0, y0);
  await sleep(700);
  const caught = holdsOf(H.G, 1).reduce((n, [, h]) => n + h.count, 0);
  assert.ok(caught > 0, 'the 판주 is gathering for the press');
  P.up = false; H.netPeer({ s: 'away' }); // the link is cut: the 판주 is told the other device went away
  await sleep(1500);
  assert.equal(holdsOf(H.G, 1).length, 0, 'the 판주 drops the press when the other device goes away');
  O.endHold('q', false); // let go while cut off (lost)
  const kiAway = H.G.sides[1].ki;
  assert.ok(kiAway >= ki0 - 1, `the ki spent on the press comes back (${ki0.toFixed(1)} → ${kiAway.toFixed(1)})`);
  P.up = true; H.netPeer({ s: 'back' }); O.netPeer({ s: 'rejoined' });
  await sleep(300);
  // a new press with the same finger, somewhere else: it is placed where it was made, not where the old one was
  const x1 = x0 - 60;
  O.beginHold('q', 1, x1, y0 + 40); await sleep(600);
  const now = holdsOf(H.G, 1);
  assert.equal(now.length, 1, 'one press on the 판주'); assert.ok(Math.abs(now[0][1].x - x1) < 2, `at the new place (${now[0][1].x} vs ${x1})`);
  O.endHold('q', false); await sleep(600);
  assert.equal(holdsOf(H.G, 1).length, 0);
  rows.push({ test: 'cut while pressing', caught, ki0: +ki0.toFixed(1), kiAway: +kiAway.toFixed(1) });
  P.stop();
}

// 3. the other device goes to the background for three seconds (no frames, the boards wait) and comes back
{
  const P = await pair(11, { lat: 80 }), { H, O } = P;
  P.guestAsleep = true;
  await stroke(H, 0, 600, 'bg'); await sleep(2400);
  P.wake(); await sleep(800);
  const a = H.G.soldiers.length, b = O.G.soldiers.length;
  rows.push({ test: 'background 3 s', host: a, other: b });
  assert.ok(Math.abs(a - b) <= 3, `the other device caught up (${a} vs ${b})`);
  assert.ok(Math.abs(H.G.timeLeft - O.G.timeLeft) < 1, 'the clock too');
  P.stop();
}

// 4. both kings fall in the same frame, and a king falls as the time runs out
{
  const R = await loadGame('?notitle&nosw&norender&noscene&seed=5');
  const fresh = () => { R.newGame(); for (let i = 0; i < 60; i++) R.step(1 / 30); };
  for (let i = 0; i < 6; i++) {
    fresh(); const G = R.G;
    G.sides[0].king.hp = -1; G.sides[1].king.hp = -1; R.step(1 / 30);
    assert.ok(G.over, 'the game is over');
    assert.equal(G.over.how, 'kings', 'both kings down: the game is counted');
    const s = G.score; assert.equal(G.over.winner, s[0] === s[1] ? -1 : s[0] > s[1] ? 0 : 1, 'the count decides: ' + JSON.stringify(s));
    rows.push({ test: 'two kings', winner: G.over.winner, score: s.join(':') });
  }
  for (const tm of [0, 1]) {
    fresh(); const G = R.G;
    G.timeLeft = 0.001; G.sides[tm].king.hp = -1; R.step(1 / 30);
    assert.equal(G.over.how, 'king', 'the king falls before the time is counted'); assert.equal(G.over.winner, 1 - tm);
  }
  rows.push({ test: 'time and king', ok: true });
}

// 5. a friend's table: twenty games in a row
{
  const PORT = 18797, wss = startRelay(PORT);
  const open = (q) => new Promise((res, rej) => { const ws = new WebSocket(`ws://localhost:${PORT}/?room=${q}`); ws.got = []; ws.waiters = [];
    ws.onmessage = (e) => { if (typeof e.data !== 'string') return; const m = JSON.parse(e.data); const w = ws.waiters.shift(); if (w) w(m); else ws.got.push(m); }; ws.onopen = () => res(ws); ws.onerror = rej; });
  const next = async (ws, s) => { for (;;) { const m = ws.got.length ? ws.got.shift() : await new Promise((r) => ws.waiters.push(r)); if (!s || m.s === s) return m; } };
  const a = await open('AGAIN20'); await next(a, 'joined'); const b = await open('AGAIN20'); await next(b, 'joined');
  let ra = await next(a, 'ready'), rb = await next(b, 'ready'); const seeds = new Set([ra.seed]);
  for (let g = 0; g < 20; g++) {
    const host = ra.role === 'host' ? a : b, w = g % 3 === 0 ? -1 : g % 2;
    host.send(JSON.stringify({ s: 'over', w, how: 'score' })); (host === a ? b : a).send(JSON.stringify({ s: 'over', w, how: 'score' }));
    await sleep(20);
    a.send(JSON.stringify({ s: 'again' })); assert.equal((await next(b, 'again')).s, 'again');
    b.send(JSON.stringify({ s: 'again' }));
    ra = await next(a, 'ready'); rb = await next(b, 'ready');
    assert.equal(ra.seed, rb.seed); assert.notEqual(ra.role, rb.role); seeds.add(ra.seed);
  }
  rows.push({ test: 'twenty games', boards: seeds.size });
  assert.ok(seeds.size >= 15, 'a new board each time');
  a.close(); b.close(); wss.close();
}

console.table(rows);
console.log('robust ok');
process.exit(0);
