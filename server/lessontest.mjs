// Delayed narration must not skip or overwrite an active tutorial step.
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
let now = 1000;
const originalNow = Object.getOwnPropertyDescriptor(performance, 'now');
Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  const R = await loadGame('?notitle&nosw&norender&noscene&seed=11');
  const board = R.SCENARIOS.find(s => s.id === 'd-board');
  R.newGame('ai', true, { scenario: board });
  const A = R.scenarioAPI(), tick = (ms) => { now += ms; board.tick(A); };
  const next = () => { now += 600; R.G.tutorNextAt = now; board.tick(A); };
  tick(0); tick(1501);
  // The real text and recording index load asynchronously at boot.
  for (let i = 0; !R.G.tutor && i < 100; i++) await sleep(50);
  assert.equal(R.G.tutor?.key, 'dr.board.1');
  // Simulate a recording still playing: tutorSay queues the next line.
  R.AU.ctx = { currentTime: 0 }; R.AU.on = true; R.AU.voiceWait = () => 0.5;
  next();
  assert.equal(A.state.i, 1);
  assert.notEqual(R.G.tutor?.key, 'dr.board.2', 'the second line must be delayed');
  next(); // previous Next is tapped again before the new line is shown
  assert.equal(A.state.i, 1, 'a stale Next skipped the unheard second line');
  R.AU.ctx = null;
  await sleep(750);
  assert.equal(R.G.tutor?.key, 'dr.board.2');
  tick(600);
  assert.equal(A.state.i, 1, 'a buffered click advanced the newly shown line');
  next();
  assert.equal(A.state.i, 2);
  assert.equal(R.G.tutor?.key, 'dr.board.3');

  // A gesture may finish a step even while its explanation is queued.
  // Its older explanation must not replace the next step's instructions.
  const seal = R.SCENARIOS.find(s => s.id === 'd-seal');
  R.newGame('ai', true, { scenario: seal });
  const B = R.scenarioAPI();
  R.AU.ctx = { currentTime: 0 }; R.AU.voiceWait = () => 1.2;
  seal.tick(B); now += 1501; seal.tick(B);
  assert.equal(B.state.i, 0);
  assert.notEqual(R.G.tutor?.key, 'dr.seal.1');
  R.AU.voiceWait = () => 0.4;
  B.stats.dark++; now += 600; seal.tick(B);
  assert.equal(B.state.i, 1);
  R.AU.ctx = null;
  await sleep(700);
  assert.equal(R.G.tutor?.key, 'dr.seal.2');
  await sleep(800);
  assert.equal(R.G.tutor?.key, 'dr.seal.2', 'the completed step overwrote the current instruction');

  // 옮기기: wherever the player sends the band, and while it is still marching there, the next mark is not behind it.
  const move = R.SCENARIOS.find(s => s.id === 'd-move'), wrong = [];
  for (const x of [330, 460, 630, 780, 850, 900, 960, 1100, 1250, 1400]) for (const y of [120, 210, 420, 640, 740]) {
    R.newGame('ai', true, { scenario: move });
    const C = R.scenarioAPI(), S = C.state, band = R.G.soldiers.filter(s => s.tag === 'band'), to = C.spot(x / C.W, y / C.H);
    move.tick(C); now += 1501; move.tick(C);
    R.G.sel = { list: band }; now += 600; move.tick(C); R.G.sel = null;
    assert.equal(S.i, 1);
    const order = p => { for (const s of band) { s.ax = p.x; s.ay = p.y; } C.stats.cmd++; now += 600; move.tick(C); };
    order(to); assert.equal(S.i, 2);
    if (S.t2.x < to.x - 1 || Math.hypot(S.t2.x - to.x, S.t2.y - to.y) < 100) wrong.push(['drag', to, S.t2]);
    const t2 = S.t2; order(t2); assert.equal(S.i, 3);
    if (S.t3.x < t2.x - 1 || Math.hypot(S.t3.x - t2.x, S.t3.y - t2.y) < 100) wrong.push(['attack', t2, S.t3]);
    if (Math.hypot(S.foe.x - t2.x, S.foe.y - t2.y) < 60) wrong.push(['foe on the band', t2, S.foe]);
  }
  assert.deepEqual(wrong, [], 'a move mark points back or lies on the band');
  console.log('move marks lead on from the band: 50 places ok');
  console.log('delayed tutorial Next and stale narration ok');
} finally {
  if (originalNow) Object.defineProperty(performance, 'now', originalNow);
  else delete performance.now;
}

// A restart must not let the previous board's pending narration alter the next.
await import('./tutorlifetest.mjs');
