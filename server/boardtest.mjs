// Whole games between rivals, with every step checked against what the rulebook promises: nobody stands in the river,
// on the rim or off the board, no army over its cap, ki and the kings' strength within bounds, and a final score that is
// land plus prisoners with the higher side winning. Then the plan of a line whose stroke crosses water and mountains.
// node boardtest.mjs [rival rival seed] plays one other game
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
import { W, H, T, cellIndex, isMapSpec } from '../src/map.js';
import { squadSlot } from '../src/squads.js';

const [a = 'guksu', b = 'dongi', seed = '203'] = process.argv.slice(2);
const R = await loadGame(`?notitle&nosw&norender&noscene&autoplay&opp0=${a}&opp1=${b}&seed=${seed}`), C = R.CFG;
const cell = (x, y) => R.MAP.grid[cellIndex(x, y)];
// the hosts of a line: legal ground only, however far apart the corners of the stroke are
{
  const y = 60, x = R.riverX(y), line = R.lineAnchors([[x - 160, y], [x + 160, y]], 24).anchors;
  assert.equal(line.length, 24, 'every soldier paid for has a place');
  for (const [px, py] of line) assert.ok(![T.RIVER, T.FORD, T.BRIDGE, T.MOUNT, T.STONE, T.EDGE].includes(cell(px, py)), `a line stands on ground ${cell(px, py)} at ${px | 0},${py | 0}`);
  const near = Math.min(...line.flatMap((p, i) => line.slice(i + 1).map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))));
  assert.ok(near > 3, `soldiers of a broken line are spread out, not piled on its bank (${near.toFixed(1)})`);
}
const G = R.G; let n = 0;
while (!G.over && n++ < 30 * 200) {
  R.step(1 / 30); const at = `${a} v ${b} seed ${seed} at ${G.time.toFixed(1)}s`, count = [0, 0];
  for (const s of G.soldiers) {
    count[s.team]++;
    assert.ok(s.x >= 0 && s.y >= 0 && s.x < W && s.y < H, `${at}: a soldier off the board (${s.x}, ${s.y})`);
    const c = cell(s.x, s.y); assert.ok(c !== T.RIVER && c !== T.EDGE, `${at}: a soldier (${s.mode}) stands in ${c === T.RIVER ? 'the river' : 'the rim'} (${s.x | 0}, ${s.y | 0})`);
  }
  for (const sd of G.sides) {
    assert.ok(count[sd.team] <= C.cap, `${at}: ${count[sd.team]} soldiers`);
    assert.ok(sd.ki >= -1e-6 && sd.ki <= C.kiMax + 1e-6, `${at}: ki ${sd.ki}`);
    const k = sd.king, c = cell(k.x, k.y); assert.ok(k.hp >= 0 && k.hp <= C.kingHP && c !== T.RIVER && c !== T.EDGE, `${at}: king ${k.hp} on ${c}`);
  }
}
assert.ok(G.over, 'the game ends');
for (const t of [0, 1]) assert.equal(G.score[t], G.terr[t] + G.prisoners[t] + G.komi[t], 'the score is land and prisoners');
if (G.over.how === 'score') assert.equal(G.over.winner, G.score[0] === G.score[1] ? -1 : G.score[0] > G.score[1] ? 0 : 1, 'the higher score wins');
// a stationary squad with a plan still spreads its soldiers out rather than piling them on one point
{
  const sq = { id: 1, team: 0, x: 500, y: 400, vx: 0, vy: 0, n: 10, cx: 500, cy: 400, plan: { kind: 'rally', x: 520, y: 400 }, near: false };
  const pts = [0, 1, 2, 3, 4].map((k) => squadSlot({ k, team: 0, x: 500, y: 400 }, sq));
  const minGap = Math.min(...pts.flatMap((p, i) => pts.slice(i + 1).map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))));
  assert.ok(minGap > 3, `stationary squad soldiers piled onto one point (${minGap.toFixed(1)})`);
}
// empty terrain blobs are rejected before varySpec can divide by zero
assert.equal(isMapSpec({ ...R.MAP.spec, mountains: [[]] }), false, 'empty mountain blob accepted');
assert.equal(isMapSpec({ ...R.MAP.spec, forests: [[]] }), false, 'empty forest blob accepted');
assert.equal(isMapSpec({ ...R.MAP.spec, stones: [[]] }), false, 'empty stone blob accepted');
console.log(`boardtest: ${a} v ${b}, ${Math.round(G.time)} s, ${G.score.join(' to ')}, every step in order`);
process.exit(0);
