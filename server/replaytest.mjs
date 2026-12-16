// Run the actual animation callback as well as the simulation. R.step alone never
// accesses the Three.js objects that are deliberately left out of snapshots.
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
const R = await loadGame('?notitle&nosw&norender&noscene&seed=11');
const frame = () => {
  const q = globalThis.__HEADLESS.frames, index = q.findLastIndex(f => f.name === 'frame');
  assert.ok(index >= 0, 'game requested the next frame');
  q.splice(index, 1)[0](performance.now());
};
const run = n => { for (let i = 0; i < n; i++) R.step(1 / 30); };
const fresh = () => {
  R.newGame('ai', false, { opp: R.OPPONENTS[0] });
  R.G.aiOn = false;
  return R.G.sides[0].king;
};
// Enter each lesson on its real board, draw it, pause, resume and switch lessons.
for (let i = 0; i < R.SCENARIOS.length; i++) {
  R.startScenario(i, true);
  assert.equal(R.G.scen, R.SCENARIOS[i]);
  frame(); R.onBack(); R.onBack(); frame();
}
const k = fresh(), x = k.x + 90, y = k.y;
R.scenarioAPI().group(0, x, y, 6, 'hold', 'pick');
run(236);
for (const at of [1000, 1100]) {
  R.pressAt(1, x, y, false, 220, 190, at);
  R.releaseAt(1, false, at + 40);
}
const ring = R.G.pickFx.ring;
assert.ok(R.G.sel.list.length);
R.beginHold(2, 0, x + 30, y + 110);
run(6);
const h = R.G.holds.get(2);
assert.ok(h.count > 0);
const expectedKi = R.G.sides[0].ki + h.count * h.mult * R.CFG.kiCost;
R.placeLine(1, [[1400,400],[1550,400]], 12, false);
run(1);
assert.equal(R.SNAPS.length, 3);
assert.ok(R.G.sides[0].ki < expectedKi, 'taking a snapshot does not refund the live hand');
R.onBack(); R.onBack();
run(490);
R.endGame(1, 'king');
const turn = R.TURN;
assert.equal(turn.snap, R.SNAPS[2]);
for (let retry = 0; retry < 3; retry++) {
  R.playTurn(turn);
  assert.equal(ring.parent, null);
  assert.ok(!R.G.sel && !R.G.pickFx && !R.G.soldiers.some(s => s.sel));
  assert.equal(R.G.holds.size, 0);
  assert.equal(R.G.sides[0].ki, expectedKi);
  assert.equal(R.G.barracks.find(b => b.anchors).stroke.parent, R.scene);
  frame(); frame();
  R.endGame(1, 'king');
}

// The audio clock starts slightly negative and continues while a solo game is paused.
const king = fresh();
let audio = -0.09;
R.AU.running = () => true;
R.AU.clockTime = () => audio;
R.step(0.01);
assert.equal(R.G.sweepCol, 0);
audio = 0; R.step(0.01);
R.beginHold(3, 0, king.x + 90, king.y);
for (let i = 0; i < 17; i++) { audio += 0.05; R.step(0.05); }
R.endHold(3, false, false, 850);
const queued = R.G.sides[0].pending, before = R.G.clock;
assert.ok(queued >= 4);
R.onBack(); audio += 2; R.onBack(); R.step(0.01);
assert.equal(R.G.sides[0].pending, queued);
assert.ok(Math.abs(R.G.clock - before - 0.01) < 1e-8);
for (let i = 0; i < 3; i++) { audio += 0.05; R.step(0.05); }
assert.equal(R.G.sides[0].pending, queued - 1, 'normal beat resumes');
console.log('replay and pause ok');
