// Seeded fuzzer for the online game: two copies of the game, the 판주 and the other device, linked through a simulated
// link whose delay changes, which drops and comes back, and over which tables start a rematch while messages are still
// on their way. Both hands press, draw, lead bands and double-tap at random. Checks:
//   - nothing throws, and the state stays finite
//   - after a rematch, until the other device presses again, nothing it sent for the last match makes a seal or leads a
//     band on the 판주's new board, and no board of the last match reaches the other device
//   - once every finger is lifted and every message has arrived, neither side keeps a seal of the other device
//   node server/netfuzz.mjs [seeds] [steps]
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
import { decodeSnap } from '../src/net.js';

for (const ev of ['uncaughtException', 'unhandledRejection']) process.on(ev, (e) => { console.log('::error::netfuzz: ' + String(e && e.stack || e).replace(/\n/g, ' ').slice(0, 400)); process.exit(1); });
const clone = (m) => JSON.parse(JSON.stringify(m));
const DT = 1 / 30;

async function run(seed, steps) {
  let s = seed * 2654435761 >>> 0 || 1;
  const rnd = (n) => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) % n; };
  const H = await loadGame('?notitle&nosw&norender&noscene'), O = await loadGame('?notitle&nosw&norender&noscene');
  // the link: messages keep their order (one socket each way) and arrive after the delay of their moment
  let now = 0, lat = 60, up = true, dropNext = false;
  const toHost = [], toGuest = [];
  const lastAt = { h: 0, g: 0 };
  const post = (q, side, f) => { if (!up) return; const at = Math.max(lastAt[side], now + lat); lastAt[side] = at; q.push([at, f]); };
  // (the relay tells the other device a game is over even when the last board was lost: its 'over')
  H.NET.link = { open: true, waiting: 0, send: (m) => { if (m && m.s === 'over') { const f = () => { if (O.G && !O.G.over && O.NET.role) O.endGame(-1, 'cut'); }; f.relay = true; post(toGuest, 'g', f); } }, sendBin: (b) => {
    const c = b.slice(0), head = decodeSnap(c, H.G.settled.length).head, full = head.full;
    if (dropNext && !full && !head.over) { dropNext = false; return; }
    post(toGuest, 'g', () => {
      const match = O.NET.match, before = full ? new Map(O.NET.byId) : [];
      const n = O.NET.n, blockedDelta = !O.G.over && head.g === match &&
        (head.n <= n || (!full && (O.NET.full || head.n !== n + 1)));
      O.netApply(c);
      if (blockedDelta && O.NET.n !== n) fail('a stale or discontinuous board advanced the guest', { n, next: head.n, full });
      if (O.NET.match === match) for (const [id, soldier] of before) {
        const current = O.NET.byId.get(id);
        if (current && current.team === soldier.team && current !== soldier) fail('a board refresh replaced a surviving soldier object', { id, match });
      }
    });
  }, close() {}, drop() {} };
  globalThis.__msgs = []; let guestEnds = 0;
  O.NET.link = { open: true, waiting: 0, send: (m) => { if (!m.s) { const c = clone(m); if (c.t === 'le') guestEnds++; globalThis.__msgs.push([Math.round(now), c.t, c.id, c.q, c.ms]); if (globalThis.__msgs.length > 40) globalThis.__msgs.shift(); post(toHost, 'h', () => H.netHostInput(c)); } }, sendBin: () => {}, close() {}, drop() {} };
  let match = 1000 + seed;
  H.netStart('host', match); O.netStart('guest', match);
  const trace = [], fail = (what, extra) => { throw new Error(JSON.stringify({ seed, what, extra, trace: trace.slice(-14) })); };
  const down = new Map(); // guest finger id -> [x, y]
  const hostDown = new Map();
  let fresh = true, lastTap = null, nextId = 1;
  const guestSpot = () => { const k = O.G.sides[1].king, mine = O.G.soldiers.filter((q) => q.team === 1);
    if (mine.length && rnd(3) === 0) { const q = mine[rnd(mine.length)]; return [q.x, q.y]; }
    return [k.x - (40 + rnd(260)), k.y + rnd(301) - 150]; };
  const hostSpot = () => { const k = H.G.sides[0].king; return [k.x + 40 + rnd(260), k.y + rnd(301) - 150]; };
  const deliver = () => {
    for (const q of [toHost, toGuest]) while (q.length && q[0][0] <= now) q.shift()[1]();
  };
  const frame = () => { now += DT * 1000; deliver(); H.step(DT); H.netHostTick(DT); O.step(DT); }; // (the frame loop goes on after the end: the last board says it is over)
  for (let i = 0; i < 60; i++) frame();
  for (let i = 0; i < steps; i++) {
    const a = rnd(24), id = 1 + rnd(3);
    let what = 'frame';
    if (a <= 5 && !down.has(id) && !O.G.over) {
      const p = rnd(4) === 0 && lastTap ? [lastTap[0] + rnd(9) - 4, lastTap[1] + rnd(9) - 4] : guestSpot();
      O.pressAt(id, p[0], p[1], false, p[0], p[1]); down.set(id, p); fresh = false; what = 'guest down';
    } else if (a <= 8 && down.has(id)) {
      const p = down.get(id), q = [p[0] - rnd(40), p[1] + rnd(41) - 20]; O.moveAt(id, q[0], q[1]); down.set(id, q); what = 'guest move';
    } else if (a <= 11 && down.has(id)) {
      const p = down.get(id);
      const terminal = () => JSON.stringify({ stats: O.G.stats, tap: O.G.tap.t, sel: !!O.G.sel, q: O.NET.q });
      const finished = O.G.over ? terminal() : null, cmd = O.G.cmds[1], ends = guestEnds;
      O.releaseAt(id, false); down.delete(id); lastTap = p; what = 'guest up';
      if (!cmd && guestEnds !== ends) fail('a lift without a live command sent a band end', { id, ends, guestEnds });
      if (finished && terminal() !== finished) fail('a late guest lift changed the finished game or sent input', { before: finished, after: terminal() });
    } else if (a === 12 && hostDown.size < 2 && !H.G.over) {
      const hid = 50 + rnd(2); if (!hostDown.has(hid)) { const p = hostSpot(); H.pressAt(hid, p[0], p[1], false, p[0], p[1]); hostDown.set(hid, p); what = 'host down'; }
    } else if (a === 13 && hostDown.size) {
      const [hid] = hostDown.keys(); H.releaseAt(hid, false); hostDown.delete(hid); what = 'host up';
    } else if (a === 14) { lat = [0, 30, 80, 200, 450][rnd(5)]; what = 'delay ' + lat; }
    else if (a === 15 && rnd(3) === 0) {
      // the other device's link drops and comes back: what was on its way still arrives
      // what was on its way over the old link either arrived before the other side heard of the new one, or was lost with it
      what = 'rejoin';
      const lost = rnd(2) === 0; for (const q of [toHost, toGuest]) { const pend = q.splice(0); if (!lost) for (const m of pend) m[1](); }
      lastAt.h = lastAt.g = now;
      O.netPeer({ s: 'rejoined' }); H.netPeer({ s: 'back' });
      // the relay tells a device that comes back after the end that the game is over
      if (H.G.over && !O.G.over) O.endGame(-1, 'cut');
      for (const f of down.keys()) O.releaseAt(f, false); down.clear();
    } else if (a === 16 && rnd(4) === 0) {
      // a rematch while messages of the last match are still on their way (the fingers of the last match lift late)
      what = 'rematch'; match++;
      // the relay's own words come in order on one link: its 'over' of the last game before its 'ready' of the next
      for (let k = 0; k < toGuest.length; k++) if (toGuest[k][1].relay) { toGuest[k][1](); toGuest.splice(k--, 1); }
      for (const f of hostDown.keys()) H.releaseAt(f, false); hostDown.clear();
      H.netStart('host', match); O.netStart('guest', match);
      for (const f of down.keys()) O.releaseAt(f, false); down.clear();
      fresh = true; lastTap = null; nextId++;
    } else if (a === 17 && !H.G.over && rnd(6) === 0) { what = 'game ends'; H.endGame(rnd(2), 'king'); }
    else if (a === 18 && !H.G.over) { what = 'full board'; H.NET.full = true; }
    else if (a === 19 && !H.G.over && !O.G.over) { what = 'lost delta'; dropNext = true; }
    frame();
    trace.push([i, what]);
    if (fresh && !O.G.over && !H.G.over) {
      const theirs = [...H.G.holds.values()].filter((h) => h.team === 1);
      if (theirs.length) fail('an input of the last match made a seal on the new board', theirs.length);
      if (H.G.cmds[1]) fail('an input of the last match leads a band on the new board');
    }
    for (const g of [H.G, O.G]) {
      if (!g.sides.every((sd) => Number.isFinite(sd.ki) && Number.isFinite(sd.king.x) && Number.isFinite(sd.king.y))) fail('non-finite side');
      if (!g.soldiers.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))) fail('non-finite soldier');
    }
    // every so often: lift everything, let the link drain, and look for seals left behind
    if (i % 60 === 59) {
      for (const f of down.keys()) O.releaseAt(f, false); down.clear();
      for (const f of hostDown.keys()) H.releaseAt(f, false); hostDown.clear();
      for (let k = 0; k < 40; k++) frame();
      if (!H.G.over && [...H.G.holds.values()].some((h) => h.team === 1)) fail('the 판주 kept a seal of the other device after every finger lifted', { host: [...H.G.holds].filter(([, h]) => h.team === 1).map(([k, h]) => [k, h.count, !!h.line, h.t, Math.round(h.x), Math.round(h.y)]), guest: [...O.G.holds].map(([k, h]) => [k, h.team, h.wire]), log: (globalThis.__msgs || []).slice(-12) });
      // A deliberately lost delta needs a round trip for a complete board.
      // Check the guest after it has accepted a board produced after all
      // the lifts reached the host, not during the recovery's latency.
      const target = H.NET.n;
      for (let k = 0; k < 90 && !H.G.over && !O.G.over && (O.NET.full || O.NET.n < target); k++) frame();
      if (!H.G.over && !O.G.over && (O.NET.full || O.NET.n < target)) fail('the complete board did not restore continuity', { target, accepted: O.NET.n, pending: O.NET.full });
      if (!O.G.over && O.G.holds.size) fail('the other device kept a seal after every finger lifted', { n: O.G.holds.size, holds: [...O.G.holds].map(([k, h]) => [k, h.team, h.count, !!h.line, !!h.net, h.wire]), hover: !!H.G.over, down: [...down.keys()] });
      trace.push([i, 'settled']);
      if (H.G.over || O.G.over) { for (let k = 0; k < toGuest.length; k++) if (toGuest[k][1].relay) { toGuest[k][1](); toGuest.splice(k--, 1); } match++; H.netStart('host', match); O.netStart('guest', match); fresh = true; for (let k = 0; k < 30; k++) frame(); }
    }
  }
}

await import('./snapshotcontinuitytest.mjs');
await import('./recoveryretrytest.mjs');
await import('./terminalrejointest.mjs');

const seeds = +(process.argv[2] || 12), steps = +(process.argv[3] || 600);
let failed = 0;
const from = +(process.argv[4] || 1);
for (let seed = from; seed < from + seeds; seed++) {
  try { await run(seed, steps); } catch (e) { failed++; console.log('seed', seed, 'FAIL', String(e.message).slice(0, 1200)); }
}
console.log(`netfuzz: ${seeds} seeds x ${steps} steps, ${failed} failed`);
assert.equal(failed, 0);
process.exit(0);
