// The guest can still see a band that the host has already lost in battle.
// Rejecting that stale selection must never steer or revise some other band.
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
const H = await loadGame('?notitle&nosw&norender&noscene&seed=11');
const O = await loadGame('?notitle&nosw&norender&noscene&seed=11');
let snapshot;
H.NET.link = { open: true, waiting: 0, send() {}, sendBin(b) { snapshot = b; } };
O.NET.link = { open: true, send(m) { if (!m.s) H.netHostInput(m); } };
const down = (id, p, at) => O.pressAt(id, p.x, p.y, false, ...O.scr(p.x, p.y), at);
const up = (id, at) => O.releaseAt(id, false, at);
const tap = (id, p, at) => { const action = down(id, p, at); up(id, at + 40); return action; };
const setup = (stale = true) => {
  H.netStart('host', 11); O.netStart('guest', 11);
  const K = H.G.sides[1].king;
  const a = { x: K.x - 90, y: K.y }, b = { x: K.x - 360, y: K.y - 130 };
  const c = { x: K.x - 400, y: K.y + 170 };
  H.scenarioAPI().group(1, a.x, a.y, 6, 'hold', 'a');
  H.scenarioAPI().group(1, b.x, b.y, 6, 'hold', 'b');
  H.scenarioAPI().group(1, c.x, c.y, 6, 'hold', 'c');
  H.NET.full = true; H.netHostTick(1); O.netApply(snapshot);
  const old = H.G.soldiers.filter(s => s.tag === 'a');
  // No new snapshot yet: only the host knows the second band was lost.
  if (stale) H.G.soldiers = H.G.soldiers.filter(s => s.tag !== 'b');
  return { a, b, c, old };
};
{
  const { a, b, old } = setup();
  tap(1, a, 1000); assert.equal(down(2, a, 1100), 'pick');
  O.NET.lmAt = -1000; O.moveAt(2, a.x, a.y + 100);
  assert.ok(H.G.cmds[1]?.move, 'the first drag is active');
  tap(3, b, 1700); assert.equal(down(4, b, 1800), 'pick');
  assert.ok(!H.G.cmds[1], 'rejected replacement left the old host drag active');
  const orders = old.map(s => [s.ax, s.ay, s.march]);
  O.NET.lmAt = -1000; O.moveAt(4, b.x - 80, b.y + 80); up(4, 2050); up(2, 2100);
  assert.deepEqual(old.map(s => [s.ax, s.ay, s.march]), orders, 'the stale drag redirected the first band');
}
for (const revision of ['attack', 'undo']) {
  const { a, b, c, old } = setup();
  tap(1, a, 3000); assert.equal(tap(2, a, 3100), 'pick');
  const dest = { x: a.x, y: a.y + 160 };
  assert.equal(tap(3, dest, 3700), 'move');
  assert.ok(old.every(s => s.march && !s.atk));
  const orders = old.map(s => [s.ax, s.ay, s.march, !!s.atk]);
  tap(4, b, 4300); assert.equal(tap(5, b, 4400), 'pick');
  const staleDest = revision === 'attack' ? { x: b.x, y: b.y - 160 } : c;
  assert.equal(tap(6, staleDest, 5000), 'move');
  assert.equal(tap(7, staleDest, 5100), revision === 'attack' ? 'atk' : 'pick');
  assert.deepEqual(old.map(s => [s.ax, s.ay, s.march, !!s.atk]), orders, `stale ${revision} changed the prior band`);
}
// Normal, acknowledged commands still support revising a destination by two taps.
for (const revision of ['attack', 'undo']) {
  const { a, c, old } = setup(false);
  tap(1, a, 6000); assert.equal(tap(2, a, 6100), 'pick');
  const dest = revision === 'attack' ? { x: a.x, y: a.y + 160 } : c;
  assert.equal(tap(3, dest, 6700), 'move');
  assert.ok(old.every(s => s.march && !s.atk));
  assert.equal(tap(4, dest, 6800), revision === 'attack' ? 'atk' : 'pick');
  assert.ok(old.every(s => revision === 'attack' ? s.march && s.atk : !s.march && !s.atk), `valid ${revision} no longer worked`);
}
console.log('stale guest band orders do not affect other soldiers');
