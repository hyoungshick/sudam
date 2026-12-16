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
