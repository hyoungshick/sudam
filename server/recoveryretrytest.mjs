// The response to a full-board request can be lost just like a delta.
// Exercise the guest watchdog with a deterministic monotonic clock.
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
const H = await loadGame('?notitle&nosw&norender&noscene&seed=41');
const O = await loadGame('?notitle&nosw&norender&noscene&seed=41');
let now = 1000, packet, asks, drops, loseRequest;
Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
H.NET.link = { open: true, waiting: 0, send() {}, sendBin(b) { packet = b; } };
O.NET.link = { open: true, send(m) {
  if (m.t === 'full') { asks++; if (loseRequest) { loseRequest = false; return; } }
  H.netHostInput(m);
}, drop() { drops++; } };
const next = () => { packet = null; H.netHostTick(1); return packet; };
const advance = ms => { now += ms; O.step(1 / 30); };
const cases = [];
try {
  for (const mode of ['normal', 'lost-request', 'lost-full', 'damaged-full', 'terminal-full', 'rematch', 'rejoin', 'permanent-loss']) {
    now += 1000; asks = drops = 0; loseRequest = mode === 'lost-request';
    H.netStart('host', 41); O.netStart('guest', 41);
    O.netApply(next());
    const n = O.NET.n, lastGood = O.NET.gotAt;
    const k = H.G.sides[1].king;
    H.scenarioAPI().group(1, k.x - 90, k.y, 6, 'hold', 'dropped band');
    next(); // lost delta
    if (mode === 'terminal-full') H.endGame(0, 'king');
    const delta = next(); O.netApply(delta);
    const pending = asks === 1 && O.NET.n === n && O.NET.gotAt === lastGood;
    const first = next();
    if (mode === 'normal' && first) O.netApply(first);
    else if (mode === 'damaged-full' && first) O.netApply(first.slice(0, first.byteLength - 1));
    // Further out-of-order packets before the retry boundary must not
    // cause a storm of requests or advance the last accepted board.
    if (mode !== 'normal') O.netApply(delta);
    if (mode === 'rematch') {
      H.netStart('host', 42); O.netStart('guest', 42); O.netApply(next());
    } else if (mode === 'rejoin') {
      O.netPeer({ s: 'rejoined' }); H.netPeer({ s: 'back' }); next(); // lost rejoin reply
    }
    advance(1999);
    const noSpam = asks === (mode === 'rejoin' ? 2 : 1);
    advance(1);
    const retries = asks;
    if (['lost-request', 'lost-full', 'damaged-full', 'terminal-full', 'rejoin'].includes(mode)) {
      const recovery = next(); if (recovery) O.netApply(recovery);
    }
    advance(2200);
    if (mode === 'permanent-loss') {
      // The retry does not pretend a fresh board arrived, so the original
      // 10s dead-link watchdog still fires on permanent failure.
      const preserved = O.NET.gotAt === lastGood && O.NET.n === n;
      advance(5801);
      cases.push({ mode, pending, noSpam, preserved, retries, asks, drops, ok: pending && noSpam && preserved && retries === 2 && asks === 3 && drops === 1 });
      continue;
    }
    const complete = O.NET.n === H.NET.n && O.G.soldiers.length === H.G.soldiers.length &&
      (mode !== 'terminal-full' || O.G.over?.winner === 0);
    const expected = ['normal', 'rematch'].includes(mode) ? 1 : mode === 'rejoin' ? 3 : 2;
    cases.push({ mode, pending, noSpam, complete, retries, asks, drops, ok: pending && noSpam && complete && retries === expected && asks === expected && drops === 0 });
  }
} finally { delete performance.now; }
console.log('snapshot recovery retry seed 41:', JSON.stringify(cases));
assert.ok(cases.every(r => r.ok));
