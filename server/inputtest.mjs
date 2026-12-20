// A double tap consumes exactly two taps and must leave other fingers alone.
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
const R = await loadGame('?notitle&nosw&norender&noscene&seed=11');
const start = () => {
  R.newGame('ai', true, { opp: R.OPPONENTS[0] });
  R.G.aiOn = false;
  return R.G.sides[0].king;
};
const down = (id, x, y, at) => R.pressAt(id, x, y, false, ...R.scr(x, y), at);
function tap(id, x, y, at) {
  const action = down(id, x, y, at);
  R.releaseAt(id, false, at + 40);
  return action;
}
for (const finger of [1, 7]) {
  const k = start(), x = k.x + 90, y = k.y;
  R.scenarioAPI().group(0, x, y, 6, 'hold', 'pick');
  assert.equal(down(finger, x + 20, y + 150, 1000), 'hold');
  for (let i = 0; i < 8; i++) R.step(1 / 30);
  const count = R.G.holds.get(finger).count;
  assert.ok(count > 0);
  tap(2, x, y, 1100);
  assert.equal(tap(3, x, y, 1200), 'pick');
  assert.ok(R.G.sel?.list.length);
  assert.equal(R.G.holds.get(finger)?.count, count, 'selection cancelled another finger');
  R.releaseAt(finger, false, 1450);
  assert.equal(R.G.sides[0].pending, count);
}
for (const sameId of [true, false]) {
  start();
  const { x, y } = R.G.sides[1].king;
  const series = [0,1,2,3].map(i => tap(sameId ? 1 : i + 1, x, y, 1000 + 100 * i));
  assert.deepEqual(series, ['deny','charge','deny','charge']);
}
console.log('multi-touch and repeated taps ok');

// A new drag supersedes the previous drag for this team. Lifting or moving
// the earlier finger must no longer steer the replacement command.
for (const finishFirst of [true, false]) {
  const k = start(), x = k.x + 90, y = k.y;
  R.scenarioAPI().group(0, x, y, 6, 'hold', 'drag');
  tap(1, x, y, 1000);
  assert.equal(down(2, x, y, 1100), 'pick');
  R.moveAt(2, x + 80, y);
  tap(3, x, y, 1200);
  assert.equal(down(4, x, y, 1300), 'pick');
  R.moveAt(4, x + 50, y + 50);
  const current = R.G.cmds[0];
  R.moveAt(2, x - 50, y);
  assert.equal(current.x, x + 50, 'old finger steered the new command');
  if (finishFirst) R.releaseAt(2, false, 1400);
  assert.equal(R.G.cmds[0], current);
  R.releaseAt(4, false, 1500);
  if (!finishFirst) R.releaseAt(2, false, 1600);
  assert.equal(R.G.cmds[0], null);
  assert.equal(R.G.stats.cmd, 1);
}
console.log('overlapping drags ok');

// Only a second tap on the destination can revise a just-issued order.
// A separate double tap elsewhere must not cancel it or turn it into an attack.
const orders = [];
for (const target of ['other band', 'empty ground', 'same destination', 'occupied destination']) {
  const k = start(), x = k.x + 90, y = k.y, dest = k.x + 300, other = k.x + 550;
  R.scenarioAPI().group(0, x, y, 6, 'hold', 'first');
  if (target === 'other band' || target === 'occupied destination') {
    R.scenarioAPI().group(0, target === 'other band' ? other : dest, y, 6, 'hold', 'second');
  }
  tap(1, x, y, 1000);
  assert.equal(tap(2, x, y, 1100), 'pick');
  const band = R.G.sel.list;
  assert.equal(tap(3, dest, y, 1300), 'move');
  assert.ok(band.every(s => s.march));
  const separate = target === 'other band' || target === 'empty ground';
  if (separate) tap(4, other, y, 1420);
  const action = tap(5, separate ? other : dest, y, 1540);
  orders.push([target, action, R.G.stats.cmd, band.every(s => s.march), band.some(s => !!s.atk)]);
}
assert.deepEqual(orders, [
  ['other band', 'pick', 1, true, false],
  ['empty ground', 'deny', 1, true, false],
  ['same destination', 'atk', 1, true, true],
  ['occupied destination', 'pick', 0, false, false],
]);
console.log('double taps only revise their own order');

// Returning to the starting point does not turn a swipe into a king tap.
for (const offset of [14, 15, 100]) {
  start();
  const { x, y } = R.G.sides[1].king;
  assert.equal(down(41, x, y, 1000), 'deny');
  R.moveAt(41, x, y + offset);
  R.moveAt(41, x, y);
  R.releaseAt(41, false, 1180);
  assert.equal(tap(42, x, y, 1250), offset < 15 ? 'charge' : 'deny', 'excursion ' + offset);
  if (offset >= 15) assert.equal(tap(43, x, y, 1350), 'charge');
}

// A fast closed stroke ends where it began, but is not the first tap
// of a double tap. The next press must still be able to start a seal.
{
  const k = start(), x = k.x + 110, y = k.y + 150;
  assert.equal(down(1, x, y, 3000), 'hold');
  for (const [dx, dy] of [[110, 0], [110, 80], [0, 80], [0, 0]]) {
    R.moveAt(1, x + dx, y + dy);
  }
  R.releaseAt(1, false, 3250);
  assert.equal(R.G.stats.line, 1);
  assert.equal(down(1, x, y, 3400), 'hold', 'closed stroke consumed the next press');
  assert.ok(R.G.holds.has(1));
  R.releaseAt(1, false, 3800);
}

await import('./terminalinputtest.mjs');

await import('./snapshotinputtest.mjs');

await import('./commandeoltest.mjs');
