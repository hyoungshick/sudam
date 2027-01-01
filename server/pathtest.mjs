// Finding the way: what the field promises whoever walks it, on every board the game can be played on.
// 1. Open ground is crossed in a straight line at any angle, not in a leg at 45 degrees and a leg along the grid.
// 2. The heading read from a field never points at water, rock or the rim: the walker and the field agree on where
//    one can go. (They once did not: the field would not cut a corner of the river, the walker tried to, and a squad sent
//    at the king stood at the bank until the game ended.)
// 3. From any ground the field reaches, a walker gets nearer with every step and arrives.
// 4. Slow ground still costs what it did: a ford is waded only when the bridge is far.
// node pathtest.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { W, H, CELL, GW, GH, N, T, SPEED, FAR, cellIndex, genMap, buildMap, pathField, flowDir, stepTo, groundAt } from '../src/map.js';

const blank = () => ({ grid: new Uint8Array(N), slope: null });
// walk from (x, y) down the field at a soldier's pace for a frame; returns the length walked, or dies if a step fails
const STEP = 1.1;
function walk(m, field, x, y, tx, ty, max, why) {
  const o = { x, y }; let len = 0;
  for (let i = 0; i < max; i++) {
    if (Math.hypot(o.x - tx, o.y - ty) < CELL * 1.5) return len;
    const [ux, uy] = flowDir(field, o.x, o.y), px = o.x, py = o.y;
    assert.ok(ux || uy, `${why}: no heading at ${px.toFixed(1)},${py.toFixed(1)} on the way to ${tx | 0},${ty | 0}`);
    assert.ok(stepTo(m, o, px + ux * STEP, py + uy * STEP), `${why}: held at ${px.toFixed(1)},${py.toFixed(1)} heading ${ux.toFixed(2)},${uy.toFixed(2)} on the way to ${tx | 0},${ty | 0}`);
    assert.ok(groundAt(m, o.x, o.y), `${why}: stepped off the ground at ${o.x.toFixed(1)},${o.y.toFixed(1)}`);
    len += Math.hypot(o.x - px, o.y - py);
  }
  return -1;
}

// ---------------------------------------------------------------- 1. straight over open ground, at any angle
{
  const m = blank(), sx = 905, sy = 425; let worst = 0;
  for (let deg = 0; deg < 360; deg += 7.5) {
    const a = deg * Math.PI / 180, tx = sx + Math.cos(a) * 380, ty = sy + Math.sin(a) * 380, f = pathField(m, tx, ty, null, null);
    const len = walk(m, f, sx, sy, tx, ty, 2000, 'open ground'), straight = Math.hypot(tx - sx, ty - sy) - CELL * 1.5;
    assert.ok(len > 0, `open ground: never arrived at ${deg} degrees`);
    worst = Math.max(worst, len / straight);
    // the cost of the way is its length, whichever way it points (a count of grid steps is 8 % over at 22.5 degrees)
    const cost = f[cellIndex(sx, sy)] * CELL / 380;
    assert.ok(cost > 0.97 && cost < 1.04, `open ground: ${deg} degrees costs ${cost.toFixed(3)} of its length`);
  }
  assert.ok(worst < 1.03, `open ground is crossed in a straight line (the longest way round was ${worst.toFixed(3)} of it)`);
  console.log(`open ground: the longest way round is ${worst.toFixed(3)} of the straight line`);
}

// ---------------------------------------------------------------- 2 and 3. every board: headings on ground only, and every walk arrives
const boards = [];
for (const seed of [1, 5, 11, 42, 203, 777, 4242]) boards.push([`seed ${seed}`, genMap(seed)]);
const dir = new URL('../maps/', import.meta.url);
for (const name of readdirSync(dir)) if (name.endsWith('.json') && name !== 'index.json') boards.push([name, buildMap(JSON.parse(readFileSync(new URL(name, dir), 'utf8')))]);
assert.ok(boards.length >= 14, 'the hand-made boards are tested too');

let walks = 0, heads = 0;
for (const [name, m] of boards) {
  const ground = (c) => SPEED[m.grid[c]] > 0, X = (c) => (c % GW) * CELL, Y = (c) => ((c / GW) | 0) * CELL;
  const goals = [[m.home[0].x, m.home[0].y], [m.home[1].x, m.home[1].y]];
  for (let c = 37; c < N; c += 1999) if (ground(c)) goals.push([X(c) + 5, Y(c) + 5]); // a handful of other places
  for (const [tx, ty] of goals) {
    const f = pathField(m, tx, ty, null, null);
    for (let c = 0; c < N; c++) {
      const cx = c % GW, cy = (c / GW) | 0;
      if (!ground(c)) { assert.ok(f[c] >= FAR, `${name}: the field stands on ${m.grid[c]}`); continue; }
      if (f[c] >= FAR) continue; // ground cut off from this goal
      // the heading points only at neighbours that are ground
      const [ux, uy] = flowDir(f, X(c) + 5, Y(c) + 5); heads++;
      if (c !== cellIndex(tx, ty)) assert.ok(ux || uy, `${name}: no way down from ${cx},${cy}`);
      if (ux) assert.ok(ground(c + Math.sign(ux)), `${name}: the heading at ${cx},${cy} points east or west at no ground`);
      if (uy) assert.ok(ground(c + Math.sign(uy) * GW), `${name}: the heading at ${cx},${cy} points north or south at no ground`);
      // where the ground ends is where a walker was held: from every corner of such a cell it still gets nearer
      let edge = cx === 0 || cy === 0 || cx === GW - 1 || cy === GH - 1;
      for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) if (!ground(c + dy * GW + dx)) edge = true;
      if (!edge && c % 23) continue;
      for (const [ox, oy] of [[0.1, 0.1], [9.9, 0.1], [0.1, 9.9], [9.9, 9.9], [5, 5]]) {
        const x0 = X(c) + ox, y0 = Y(c) + oy, o = { x: x0, y: y0 }; walks++;
        for (let i = 0; i < 45; i++) {
          if (Math.hypot(o.x - tx, o.y - ty) < CELL * 1.5) break;
          const [vx, vy] = flowDir(f, o.x, o.y), px = o.x, py = o.y;
          assert.ok(stepTo(m, o, px + vx * STEP, py + vy * STEP) && Math.hypot(o.x - px, o.y - py) > 0.01, `${name}: a walker is held at ${px.toFixed(1)},${py.toFixed(1)} heading ${vx.toFixed(2)},${vy.toFixed(2)} for ${tx | 0},${ty | 0}`);
          assert.ok(groundAt(m, o.x, o.y), `${name}: a walker leaves the ground at ${o.x.toFixed(1)},${o.y.toFixed(1)}`);
        }
        if (Math.hypot(o.x - tx, o.y - ty) >= CELL * 1.5) assert.ok(f[cellIndex(o.x, o.y)] < f[c], `${name}: 45 paces from ${x0.toFixed(1)},${y0.toFixed(1)} bring a walker no nearer ${tx | 0},${ty | 0} (${f[c].toFixed(1)} to ${f[cellIndex(o.x, o.y)].toFixed(1)})`);
      }
    }
    // and whole journeys, from all over the board
    for (let c = 11; c < N; c += 397) if (ground(c) && f[c] < FAR) assert.ok(walk(m, f, X(c) + 5, Y(c) + 5, tx, ty, 6000, name) >= 0, `${name}: the walk from ${c % GW},${(c / GW) | 0} to ${tx | 0},${ty | 0} never ends`);
  }
}
console.log(`${boards.length} boards: ${heads} headings on ground, ${walks} walks from the water's edge get nearer`);

// the very place a squad sent at the king was held (seed 5, the left bank above the upper bridge)
{
  const m = genMap(5), f = pathField(m, m.home[1].x, m.home[1].y, null, null), o = { x: 829.9, y: 125.8 };
  assert.ok(groundAt(m, o.x, o.y) && !groundAt(m, 830.7, 126.6), 'the bank is where it was');
  const d0 = f[cellIndex(o.x, o.y)];
  for (let i = 0; i < 60; i++) { const [ux, uy] = flowDir(f, o.x, o.y); assert.ok(stepTo(m, o, o.x + ux * STEP, o.y + uy * STEP), 'held at the bank'); }
  assert.ok(f[cellIndex(o.x, o.y)] < d0 - 4, 'the squad leaves the bank for the bridge');
}

// a goal on the water (the middle of a squad astride the river, a finger on the river) leads to the ground nearest it
let wet = 0;
for (const [name, m] of boards) {
  let tx = 0, ty = 0;
  for (let c = 0; c < N && !tx; c++) if (m.grid[c] === T.RIVER && m.grid[c - 1] === T.RIVER && m.grid[c + 1] === T.RIVER && (c / GW | 0) > 20) { tx = (c % GW) * CELL + 5; ty = ((c / GW) | 0) * CELL + 5; }
  if (!tx) continue;
  wet++;
  const f = pathField(m, tx, ty, null, null); let low = 0, reached = 0;
  for (let c = 0; c < N; c++) if (f[c] < FAR) { reached++; if (f[c] < f[low]) low = c; }
  assert.ok(reached > 500, `${name}: a goal on the water at ${tx},${ty} is reached from ${reached} cells`);
  const gx = (low % GW) * CELL + 5, gy = ((low / GW) | 0) * CELL + 5;
  assert.ok(SPEED[m.grid[low]] > 0 && Math.hypot(gx - tx, gy - ty) < 80, `${name}: it leads to ground by the goal (${gx},${gy} for ${tx},${ty})`);
  for (const k of m.home) if (f[cellIndex(k.x, k.y)] < FAR) assert.ok(walk(m, f, k.x, k.y, gx, gy, 9000, name + ' to the water') >= 0, `${name}: the walk from a king to the water's edge never ends`);
}
assert.ok(wet >= 10, 'most boards have a river to aim at');
console.log(`${wet} boards: a goal on the water leads to the bank`);

// ---------------------------------------------------------------- 4. slow ground is still dearer
{
  // a river down the middle with a bridge near the top and a ford level with the walker
  const m = blank();
  for (let y = 0; y < GH; y++) for (let x = 88; x < 92; x++) m.grid[y * GW + x] = y >= 8 && y < 12 ? T.BRIDGE : y >= 40 && y < 44 ? T.FORD : T.RIVER;
  const f = pathField(m, 1200, 425, null, null);
  assert.ok(f[cellIndex(895, 425)] < FAR && f[cellIndex(895, 300)] >= FAR, 'the river is crossed at the ford and the bridge only');
  const ford = f[cellIndex(875, 425)] - f[cellIndex(925, 425)];
  assert.ok(ford > 4 / SPEED[T.FORD] * 0.9, `four cells of ford cost ${ford.toFixed(1)}, well over four of grass`);
  // level with the ford it is waded; from near the bridge the bridge is taken
  const end = (x, y) => { const o = { x, y }; let viaFord = false; for (let i = 0; i < 4000 && Math.hypot(o.x - 1200, o.y - 425) > 15; i++) { const [ux, uy] = flowDir(f, o.x, o.y); stepTo(m, o, o.x + ux * STEP, o.y + uy * STEP); if (m.grid[cellIndex(o.x, o.y)] === T.FORD) viaFord = true; } return viaFord; };
  assert.equal(end(700, 425), true, 'level with the ford, a walker wades it');
  assert.equal(end(700, 110), false, 'by the bridge, a walker takes the bridge');
}
console.log('pathtest ok');
