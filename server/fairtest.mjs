// The checks the drawing device makes on the boards the 판주 sends (src/fair.js).   node server/fairtest.mjs
import assert from 'node:assert/strict';
import { makeFair } from '../src/fair.js';
const cfg = { kiMax: 120, kingHP: 100 }, dt = 1 / 15;
const run = (boards, n = 600, bend = () => {}) => {
  const f = makeFair(cfg); let found = [];
  for (let i = 1; i <= n; i++) {
    const head = { n: i, full: i === 300 ? 1 : 0, tl: 180 - i * dt, score: [10, 12], terr: [8, 12], pri: [2, 0], ki: [50, 60], hp: [100, 90] };
    const sol = [{ id: 1, x: 100 + (i % 300) * 1.5, y: 100 }, { id: 2, x: 400, y: 100 + (i % 300) * 2 }], ctx = { dt, cap: [400, 400], count: [200, 210], land: [8, 12], komi: [0, 0] };
    bend(i, head, sol, ctx); found = found.concat(f.see({ head, sol, gone: [] }, ctx));
  }
  return found;
};
assert.deepEqual(run(), []); // fair play (30 units a second), and a full board again halfway: nothing
assert.deepEqual(run(0, 600, (i, h) => { h.score = [h.score[0] + 40, h.score[1]]; }), ['score']);
assert.deepEqual(run(0, 600, (i, h, s, c) => { if (i > 100) c.land = [30, 12]; }), ['score']); // land that is not what was drawn
assert.deepEqual(run(0, 600, (i, h) => { if (i > 50 && i < 60) h.score = [h.score[0] + 40, h.score[1]]; }), []); // a few boards off: let go
assert.deepEqual(run(0, 600, (i, h) => { h.ki = [300, 60]; }), ['max']);
assert.deepEqual(run(0, 600, (i, h, s, c) => { c.count = [460, 210]; }), ['cap']);
assert.deepEqual(run(0, 600, (i, h, s, c) => { c.count = [440, 210]; }), []); // within the relief margin
assert.deepEqual(run(0, 600, (i, h, s) => { s[0].x = 100 + (i % 300) * 6; }), ['speed']); // 90 units a second
assert.deepEqual(run(0, 600, (i, h) => { if (i % 100 === 0) h.pri = [0, 0]; }), ['back']);
console.log('fair ok');
