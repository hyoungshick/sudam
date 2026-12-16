// Two copies of the game in one process, one the 판주 and one the other device, linked the way the relay links them.
// The same stroke drawn on each side, mirrored, must give both the same army, whichever side runs the game; the other
// device must see the kings and the golden line where the 판주 has them.   node server/swaptest.mjs
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';

// Keep gesture time and both worlds on one clock. Wall-clock delays in the
// test runner must not change which brush samples are sent before a beat.
let now = 5000;
Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
const army = (G, tm) => { let n = G.sides[tm].pending; for (const s of G.soldiers) if (s.team === tm) n++; for (const h of G.holds.values()) if (h.team === tm) n += h.count; return n; };

async function pair(seed) {
  const H = await loadGame('?notitle&nosw&norender&noscene'), O = await loadGame('?notitle&nosw&norender&noscene');
  const clone = (m) => JSON.parse(JSON.stringify(m));
  H.NET.link = { open: true, waiting: 0, send: () => {}, sendBin: (b) => O.netApply(b.slice(0)), close() {}, drop() {} };
  O.NET.link = { open: true, waiting: 0, send: (m) => { if (!m.s) H.netHostInput(clone(m)); }, sendBin: () => {}, close() {}, drop() {} };
  H.netStart('host', seed); O.netStart('guest', seed);
  const dt = 1 / 30, step = (n = 1) => { for (let i = 0; i < n; i++) { now += dt * 1000; H.step(dt); H.netHostTick(dt); O.step(dt); } };
  step(90);
  return { H, O, step };
}

// Both hands share one simulation clock. Advancing it in each hand doubled the stroke duration.
function stroke(P, ms, len = 200) {
  const hands = [P.H, P.O].map((R, tm) => {
    const k = R.G.sides[tm].king, x = k.x + (tm ? -70 : 70), y = k.y - len / 2, id = 'f' + tm + ms;
    R.beginHold(id, tm, x, y);
    return { R, id, x, y };
  });
  const n = Math.round(ms * 30 / 1000);
  for (let i = 1; i <= n; i++) {
    for (const h of hands) h.R.moveHold(h.id, h.x, h.y + len * i / n);
    P.step();
  }
  for (const h of hands) h.R.endHold(h.id, false);
}

// Reusing a pointer before the previous stroke's boards arrive must not
// acknowledge or delete the new stroke. Deliver the boards in wire order.
{
  const { H, O, step } = await pair(11);
  const k = O.G.sides[1].king, boards = [];
  H.NET.link.sendBin = b => boards.push(b.slice(0));
  O.beginHold(1, 1, k.x - 70, k.y);
  step(6);
  O.endHold(1, false);
  step(4);
  const split = boards.length;
  O.beginHold(1, 1, k.x - 90, k.y);
  step(15);
  for (const b of boards.slice(0, split)) O.netApply(b);
  assert.ok(O.G.holds.has(1), 'a delayed board removed the next press');
  assert.ok(!O.G.holds.get(1).net, 'only the new press can acknowledge itself');
  for (const b of boards.slice(split)) O.netApply(b);
  assert.ok(O.G.holds.get(1).net);
  O.endHold(1, false);
  assert.equal(H.G.holds.size, 0, 'no orphan press after pointer reuse');
  assert.ok(H.G.sides[1].pending > 0);
}

// Missing pointerup must not leave two remote holds for one local pointer.
{
  const { H, O, step } = await pair(11);
  const k = O.G.sides[1].king;
  O.beginHold(1, 1, k.x - 70, k.y);
  step(12);
  O.beginHold(1, 1, k.x - 90, k.y);
  assert.equal(H.G.holds.size, 1);
  assert.ok(Math.abs([...H.G.holds.values()][0].x - (k.x - 90)) < 1);
  O.endHold(1, false);
  assert.equal(H.G.holds.size, 0);
  assert.equal(H.G.sides[1].pending, 0);
}

// A guest can still see the previous cooldown after it expired on the host.
// Its empty preview must not strip the final path from a valid line.
{
  const { H, O } = await pair(4242);
  const k = O.G.sides[1].king, x = k.x - 70;
  O.G.sides[1].cool = 0.3;
  O.beginHold(4, 1, x, k.y - 100);
  O.moveHold(4, x, k.y + 100);
  const h = O.G.holds.get(4);
  assert.ok(h.line && h.path.length >= 3);
  assert.equal(h.count, 0);
  O.endHold(4, false, false, 200);
  assert.ok(H.G.barracks.some(b => b.team === 1 && b.anchors), 'empty preview lost the line');
  assert.equal(H.G.holds.size, 0);
}

// A tap must not deploy a seal on either side, even if the frame handling it was delayed.
for (const ms of [250, 300]) {
  const P = await pair(11), { H, O } = P;
  for (const R of [H, O]) {
    const k = R.G.sides[R.ME].king;
    R.pressAt(7, k.x + (R.ME ? -90 : 90), k.y, false, 300, 200, 1000);
  }
  P.step(7);
  for (const h of H.G.holds.values()) assert.ok(h.count > 0 && h.count <= 3);
  for (const R of [H, O]) R.releaseAt(7, false, 1000 + ms);
  for (const sd of H.G.sides) assert.equal(sd.pending > 0, ms >= 300, 'seal at ' + ms + ' ms, team ' + sd.team);
}

// A pause cancels only our own input. A delayed pointerup must not commit the cancelled seal.
{
  const P = await pair(11), { H, O } = P;
  for (const R of [H, O]) {
    const k = R.G.sides[R.ME].king;
    R.beginHold(1, R.ME, k.x + (R.ME ? -90 : 90), k.y);
  }
  P.step(12);
  for (const R of [H, O]) {
    const h = [...H.G.holds.values()].find(v => v.team === R.ME);
    assert.ok(h.count > 0);
    const sd = H.G.sides[R.ME], expected = sd.ki + h.count * H.CFG.kiCost * h.mult;
    R.onBack(); R.onBack(); R.releaseAt(1, false);
    assert.ok(Math.abs(sd.ki - expected) < 0.0001);
    assert.equal(sd.pending, 0);
    assert.equal(H.G.holds.size, R === H ? 1 : 0);
  }
}

// Land settled on the last frame must count before the winner and the result screen are set.
for (const tm of [0, 1]) {
  const { H, O, step } = await pair(11);
  H.G.settled.fill(tm, 300, 328);
  for (const sd of H.G.sides) sd.king.hp = 0;
  step();
  for (const R of [H, O]) {
    assert.equal(R.G.over.how, 'kings');
    assert.ok(R.G.score[tm] > R.G.score[1 - tm]);
    assert.equal(R.G.over.winner, tm);
  }
}

// Shift both ends of the guest press equally. A different phase of the music
// must not change the army for the same uninterrupted hold.
const seals = [];
for (const delay of [1, 3, 6, 15]) for (const frames of [24, 26, 60]) {
  const { H, O, step } = await pair(4242);
  const before = [army(H.G, 0), army(H.G, 1)];
  const messages = [], deliver = O.NET.link.send;
  O.NET.link.send = m => { if (!m.s) messages.push(m); };
  const flush = () => messages.splice(0).forEach(deliver);
  for (const R of [H, O]) {
    const k = R.G.sides[R.ME].king;
    R.beginHold(7, R.ME, k.x + (R.ME ? -70 : 70), k.y);
  }
  step(delay); flush(); step(frames - delay);
  for (const R of [H, O]) R.endHold(7, false);
  step(delay); flush();
  const host = army(H.G, 0) - before[0], guest = army(H.G, 1) - before[1];
  seals.push({ delay, frames, host, guest });
  assert.equal(H.G.holds.size, 0);
}
console.table(seals);
for (const row of seals) {
  assert.equal(row.host, ({ 24: 5, 26: 6, 60: 18 })[row.frames]);
  assert.equal(row.guest, row.host, JSON.stringify(row));
}

// A late release packet must not turn a short tap into a paid deployment.
{
  const { H, O, step } = await pair(11);
  const k = O.G.sides[1].king, sd = H.G.sides[1];
  O.beginHold(7, 1, k.x - 70, k.y);
  step(21);
  const h = [...H.G.holds.values()][0], paid = h.count * H.CFG.kiCost * h.mult;
  assert.ok(h.count > 3);
  const ki = sd.ki;
  O.endHold(7, false, false, 200);
  assert.equal(sd.pending, 0);
  assert.equal(sd.ki, ki + paid);
  assert.equal(H.G.holds.size, 0);
}

// An overlapping seal must retain what it earned before the other finger lifted.
{
  const { H, step } = await pair(11);
  const k = H.G.sides[0].king;
  for (const id of [1, 2]) H.beginHold(id, 0, k.x + 70, k.y + id * 30);
  step(24);
  const earned = H.G.holds.get(2).count;
  assert.ok(earned > 0);
  H.endHold(1, false);
  step(32);
  const before = army(H.G, 0);
  H.endHold(2, false);
  assert.equal(army(H.G, 0), before);
  assert.ok(H.G.sides[0].pending >= earned);
}

const results = [];
for (const seed of [11, 777, 4242]) for (const ms of [200, 500, 1000, 2000]) {
  const P = await pair(seed), { H, O } = P;
  const before = [army(H.G, 0), army(H.G, 1)];
  // the 판주 (side 0) and the other device (side 1) draw at the same time
  stroke(P, ms);
  // Compare the same snapshot: at 30 Hz every other frame goes to the guest.
  P.step(30 + (Math.round(ms * 30 / 1000) % 2));
  const got = [army(H.G, 0) - before[0], army(H.G, 1) - before[1]];
  results.push({ seed, ms, host: got[0], other: got[1] });
  assert.ok(got[0] >= 10, JSON.stringify(results.at(-1)));
  assert.equal(got[0], got[1], 'the same stroke gives the same army: ' + JSON.stringify(results.at(-1)));
  // the kings and the golden line as the other device draws them
  H.G.sides[0].king.x += 120; H.G.sides[1].king.y -= 90; P.step(10);
  for (const tm of [0, 1]) { const a = H.G.sides[tm].king, b = O.G.sides[tm].king; assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 3, 'king ' + tm + ' where the 판주 has it'); }
  assert.ok(Math.abs((H.G.sweepX || 0) - (O.G.sweepX || 0)) < 20, 'golden line'); assert.equal(O.G.sente, H.G.sente);
}
console.table(results);
console.log('swap ok');
process.exit(0);
