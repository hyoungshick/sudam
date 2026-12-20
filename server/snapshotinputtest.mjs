// A full board is an authoritative refresh of the SAME match, not a new hand.
// A guest can pick or lead a band while the host's full board is in flight.
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';

const H = await loadGame('?notitle&nosw&norender&noscene&seed=11');
const O = await loadGame('?notitle&nosw&norender&noscene&seed=11');
let snap, sent = [];
H.NET.link = { open: true, waiting: 0, send() {}, sendBin(b) { snap = b; } };
O.NET.link = { open: true, send(m) { sent.push(m); H.netHostInput(m); } };
function full() {
  H.NET.full = true;
  H.netHostTick(1); O.netApply(snap);
}
function start(seed) {
  H.netStart('host', seed); O.netStart('guest', seed);
  const k = H.G.sides[1].king, x = k.x - 90, y = k.y;
  H.scenarioAPI().group(1, x, y, 6, 'hold', 'pick');
  full();
  return [x, y];
}
const down = (id, x, y, at) => O.pressAt(id, x, y, false, x, y, at);
const tap = (id, x, y, at) => { const action = down(id, x, y, at); O.releaseAt(id, false, at + 40); return action; };
const results = [];
for (const mode of ['selection', 'pick-in-flight', 'drag', 'partial-loss', 'no-selection', 'old-match']) {
  const [x, y] = start(11);
  let picked, action;
  if (mode !== 'no-selection' && mode !== 'old-match') {
    tap(1, x, y, 1000);
    assert.equal(down(2, x, y, 1100), 'pick');
    picked = O.G.soldiers.filter(s => s.team === 1 && s.mode === 'cmd');
    assert.ok(picked.length);
    if (mode !== 'pick-in-flight') O.releaseAt(2, false, 1140);
    if (mode === 'drag') {
      assert.equal(down(3, x - 100, y + 30, 1600), 'move');
      O.moveAt(3, x - 150, y + 40);
    }
    if (mode === 'partial-loss') H.G.soldiers = H.G.soldiers.filter(s => s.id !== picked[0].id);
  }
  const old = snap;
  if (mode === 'old-match') {
    start(12);
    const board = O.G.soldiers.slice(); O.netApply(old);
    results.push([mode, O.G.soldiers.every((s, i) => s === board[i])]);
    continue;
  }
  full();
  const surviving = picked?.filter(s => O.NET.byId.has(s.id)) || [];
  const sameObjects = surviving.every(s => O.NET.byId.get(s.id) === s && O.G.soldiers.includes(s));
  if (mode === 'no-selection') {
    results.push([mode, !O.G.sel && O.G.soldiers.length === H.G.soldiers.length]);
    continue;
  }
  if (mode === 'pick-in-flight') O.releaseAt(2, false, 1140);
  if (mode === 'drag') {
    const before = sent.length; O.releaseAt(3, false, 1700);
    results.push([mode, sameObjects, sent.slice(before).some(m => m.t === 'le'), !O.G.cmds[1]]);
    continue;
  }
  action = tap(3, x - 150, y + 40, 1600);
  results.push([mode, sameObjects, action, surviving.length > 0]);
}
console.log('snapshot input identity seed 11:', JSON.stringify(results));
assert.deepEqual(results, [
  ['selection', true, 'move', true],
  ['pick-in-flight', true, 'move', true],
  ['drag', true, true, true],
  ['partial-loss', true, 'move', true],
  ['no-selection', true],
  ['old-match', true],
]);
