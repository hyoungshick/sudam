// End-of-match input ownership in the real headless rules.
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
// A result can be decided by the clock or another device while a finger
// is still down. Its eventual lift is not a completed move or a pick.
const failures = [];
for (const lesson of [false, true]) for (const dragged of [false, true]) {
  if (lesson) R.newGame('ai', true, { scenario: R.SCENARIOS.find(s => s.id === 'first-game') });
  else start();
  R.G.aiOn = false;
  const k = R.G.sides[0].king, x = k.x + 90, y = k.y;
  R.scenarioAPI().group(0, x, y, 6, 'hold', 'terminal');
  tap(101, x, y, 5000);
  assert.equal(down(102, x, y, 5100), 'pick');
  if (dragged) R.moveAt(102, x + 80, y + 30);
  assert.ok(R.G.cmds[0]);
  R.endGame(0, 'score');
  const before = { stats: { ...R.G.stats }, tap: R.G.tap.t, sel: !!R.G.sel, learn: localStorage.getItem('sudam.learn') };
  R.releaseAt(102, false, 5300);
  const after = { stats: { ...R.G.stats }, tap: R.G.tap.t, sel: !!R.G.sel, learn: localStorage.getItem('sudam.learn') };
  const label = `${lesson ? 'lesson' : 'rival'} ${dragged ? 'drag' : 'pick'}`;
  console.log(label, JSON.stringify({ before, after }));
  if (JSON.stringify(after) !== JSON.stringify(before)) failures.push(label);
}
// In an online match the guest must not send a late command either.
for (const role of ['host', 'guest']) for (const dragged of [false, true]) {
  const sent = [];
  R.NET.link = { open: true, waiting: 0, send: m => sent.push(m), sendBin() {}, close() {} };
  R.netStart(role, 11);
  const tm = R.ME, k = R.G.sides[tm].king, x = k.x + (tm ? -90 : 90), y = k.y;
  R.scenarioAPI().group(tm, x, y, 6, 'hold', 'terminal-net');
  tap(101, x, y, 6000);
  assert.equal(down(102, x, y, 6100), 'pick');
  if (dragged) R.moveAt(102, x + 50, y + 60);
  assert.ok(R.G.cmds[tm]);
  R.endGame(0, 'score');
  const state = () => ({ stats: { ...R.G.stats }, tap: R.G.tap.t, sel: !!R.G.sel, sent: sent.length, learn: localStorage.getItem('sudam.learn') });
  const before = state(); R.releaseAt(102, false, 6300); const after = state();
  const label = `${role} ${dragged ? 'drag' : 'pick'}`;
  console.log(label, JSON.stringify({ before, after }));
  if (JSON.stringify(after) !== JSON.stringify(before)) failures.push(label);
}
assert.deepEqual(failures, [], 'finished match accepted a late lift');
console.log('finished rival, lesson, host and guest reject late picks and orders');
