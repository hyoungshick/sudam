// Two copies of the game in one process, one the 판주 and one the other device, linked the way the relay links them.
// The same stroke drawn on each side, mirrored, must give both the same army, whichever side runs the game; the other
// device must see the kings and the golden line where the 판주 has them.   node server/swaptest.mjs
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const army = (G, tm) => { let n = G.sides[tm].pending; for (const s of G.soldiers) if (s.team === tm) n++; for (const h of G.holds.values()) if (h.team === tm) n += h.count; return n; };

async function pair(seed) {
  const H = await loadGame('?notitle&nosw&norender&noscene'), O = await loadGame('?notitle&nosw&norender&noscene');
  const clone = (m) => JSON.parse(JSON.stringify(m));
  H.NET.link = { open: true, waiting: 0, send: () => {}, sendBin: (b) => O.netApply(b.slice(0)), close() {}, drop() {} };
  O.NET.link = { open: true, waiting: 0, send: (m) => { if (!m.s) H.netHostInput(clone(m)); }, sendBin: () => {}, close() {}, drop() {} };
  H.netStart('host', seed); O.netStart('guest', seed);
  const dt = 1 / 30, step = (n = 1) => { for (let i = 0; i < n; i++) { H.step(dt); H.netHostTick(dt); O.step(dt); } };
  step(90);
  return { H, O, step };
}

// a stroke of the given length drawn over ms milliseconds by side tm on game R (world units, straight up from beside its king)
async function stroke(P, R, tm, ms, len = 200) {
  const k = R.G.sides[tm].king, x = k.x + (tm ? -70 : 70), y0 = k.y - len / 2, id = 'f' + tm + ms;
  R.beginHold(id, tm, x, y0);
  const n = Math.max(4, Math.round(ms / 33));
  for (let i = 1; i <= n; i++) { R.moveHold(id, x, y0 + len * i / n); P.step(1); await sleep(ms / n); }
  R.endHold(id, false);
}

const results = [];
for (const seed of [11, 777, 4242]) for (const ms of [200, 500, 1000, 2000]) {
  const P = await pair(seed), { H, O } = P;
  const before = [army(H.G, 0), army(H.G, 1)];
  // the 판주 (side 0) and the other device (side 1) draw at the same time
  await Promise.all([stroke(P, H, 0, ms), stroke(P, O, 1, ms)]);
  P.step(30);
  const got = [army(H.G, 0) - before[0], army(H.G, 1) - before[1]];
  results.push({ seed, ms, host: got[0], other: got[1] });
  assert.ok(got[0] >= 10, JSON.stringify(results.at(-1)));
  assert.ok(Math.abs(got[0] - got[1]) <= 2, 'the same stroke gives the same army: ' + JSON.stringify(results.at(-1)));
  // the kings and the golden line as the other device draws them
  H.G.sides[0].king.x += 120; H.G.sides[1].king.y -= 90; P.step(10);
  for (const tm of [0, 1]) { const a = H.G.sides[tm].king, b = O.G.sides[tm].king; assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 3, 'king ' + tm + ' where the 판주 has it'); }
  assert.ok(Math.abs((H.G.sweepX || 0) - (O.G.sweepX || 0)) < 20, 'golden line'); assert.equal(O.G.sente, H.G.sente);
}
console.table(results);
console.log('swap ok');
process.exit(0);
