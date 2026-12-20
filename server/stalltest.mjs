// The relay can remain open without delivering the host's board. In that
// case the guest must still start recovery, even before the first snapshot.
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
import { decodeSnap } from '../src/net.js';

const H = await loadGame('?notitle&nosw&norender&noscene&seed=11');
const O = await loadGame('?notitle&nosw&norender&noscene&seed=11');
let snapshot, drops = 0;
H.NET.link = { open: true, waiting: 0, send() {}, sendBin(b) { snapshot = b; } };
// Deliver the guest's full request through the real host input gate.
// Rejoin requires a full board before subsequent deltas are valid.
O.NET.link = { open: true, send(m) { H.netHostInput(m); }, drop() { drops++; } };
// Use the actual game tick with a controlled monotonic clock, not a sleep.
let now = 1000;
Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
try {
  H.netStart('host', 11);
  O.netStart('guest', 11);
  now = 10999; O.step(1 / 30);
  assert.equal(drops, 0, 'a guest still within the grace period disconnected');
  now = 11001; O.step(1 / 30);
  const initial = drops;
  O.step(1 / 30);
  assert.equal(drops, initial, 'recovery was requested again on the next frame');
  // A complete board after rejoining must refresh the watchdog too. Its
  // handling clears the old board and network counters before drawing it.
  O.netPeer({ s: 'rejoined' });
  H.netHostTick(1);
  assert.ok(snapshot);
  assert.equal(decodeSnap(snapshot, H.G.settled.length).head.full, 1);
  O.netApply(snapshot);
  now += 9999; O.step(1 / 30);
  const before = drops - initial;
  now += 2; O.step(1 / 30);
  const full = drops - initial;
  // A normal board arriving while the link is healthy extends the grace period.
  O.netPeer({ s: 'rejoined' });
  H.netHostTick(1);
  assert.equal(decodeSnap(snapshot, H.G.settled.length).head.full, 1);
  O.netApply(snapshot);
  now += 9000; O.step(1 / 30);
  H.netHostTick(1);
  assert.equal(decodeSnap(snapshot, H.G.settled.length).head.full, 0);
  O.netApply(snapshot);
  now += 9000; O.step(1 / 30);
  const refreshed = drops - initial - full;
  now += 1001; O.step(1 / 30);
  const delta = drops - initial - full - refreshed;
  assert.deepEqual({ initial, before, full, refreshed, delta }, { initial: 1, before: 0, full: 1, refreshed: 0, delta: 1 });
} finally { delete performance.now; }
console.log('guest snapshot stall recovery ok');
