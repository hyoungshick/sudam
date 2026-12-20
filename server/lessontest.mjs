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
  console.log('delayed tutorial Next and stale narration ok');
} finally {
  if (originalNow) Object.defineProperty(performance, 'now', originalNow);
  else delete performance.now;
}

// A restart must not let the previous board's pending narration alter the next.
await import('./tutorlifetest.mjs');
