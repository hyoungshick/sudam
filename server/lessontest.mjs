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

  // Every step the player makes (or watches to its end) is answered once, the same way; a step read with 다음 is not.
  {
    const seal = R.SCENARIOS.find(s => s.id === 'd-seal');
    R.newGame('ai', true, { scenario: seal });
    const C = R.scenarioAPI(), S = C.state, got = [];
    C.cleared = (at, o) => got.push(o);
    seal.tick(C); now += 1501; seal.tick(C);
    C.stats.dark++; now += 600; seal.tick(C);
    assert.equal(S.i, 1); assert.equal(got.length, 1, 'a made step was not answered'); assert.equal(got[0].gesture, true);
    assert.ok(got[0].k > 0 && got[0].k <= 1, 'the chime climbs with the steps of the day');
    S.big = 20; now += 600; seal.tick(C); assert.equal(S.i, 2); assert.equal(got.length, 2);
    now += 600; R.G.tutorNextAt = now; seal.tick(C);
    assert.equal(S.i, 3); assert.equal(got.length, 2, 'a step read with 다음 was answered as if made');
    // the refused press: answered, but not praised
    R.G.deniedAt = now + 1; now += 600; seal.tick(C);
    assert.equal(S.i, 4); assert.equal(got.length, 3); assert.equal(got[2].gesture, false, 'a refused press was praised');
  }
  // 집과 금빛 선: a band of 동이's with its back to the river is taken with a half ring before 강가의 무리 asks for it,
  // and 박 훈장 then counts its prisoners; a step only watched offers 다음 after 20 seconds
  {
    const land = R.SCENARIOS.find(s => s.id === 'd-land');
    R.newGame('ai', true, { scenario: land });
    const C = R.scenarioAPI(), S = C.state, got = [];
    C.cleared = (at, o) => got.push(o);
    land.tick(C); now += 1501; land.tick(C);
    S.i = 2; S.at = now; S.offered = false; S.mid = { x: -1e4, y: 0 };
    now += 19000; land.tick(C); assert.equal(S.offered, false);
    now += 1500; land.tick(C); assert.equal(S.offered, true, 'a watched step held the player for more than 20 seconds');
    S.i = 4; S.at = now; R.G.soldiers = R.G.soldiers.filter(s => s.tag !== 'foe');
    now += 600; land.tick(C);
    assert.equal(S.i, 5); assert.equal(got.at(-1).gesture, false, 'a watched step was praised as a gesture');
    assert.equal(C.tagged('inv'), 8, 'no band came over for the half ring');
    const inv = C.center('inv'), river = C.riverX(inv.y);
    assert.ok(Math.abs(river - inv.x) < C.riverHalf + 60, 'the band does not stand with its back to the river');
    R.G.sides[0].ki = 150; S.told = S.i;
    const g = land.guide(C); assert.equal(g?.kind, 'path', 'no half ring was shown for the band');
    R.G.soldiers = R.G.soldiers.filter(s => s.tag !== 'inv'); now += 600; land.tick(C);
    assert.equal(S.i, 6); assert.equal(got.at(-1).gesture, true);
    await sleep(400); assert.equal(R.G.tutor?.key, 'tut.capture_ok');
  }
  // 다리와 여울: the half ring has to be at the bridge end, or the ten who come over next stand at the bank for ever
  {
    const cross = R.SCENARIOS.find(s => s.id === 'd-cross');
    R.newGame('ai', true, { scenario: cross });
    const C = R.scenarioAPI(), S = C.state; C.cleared = () => {};
    cross.tick(C); now += 1501; cross.tick(C);
    for (let k = 0; k < 3; k++) { now += 600; R.G.tutorNextAt = now; cross.tick(C); }
    assert.equal(S.i, 3);
    const b = C.crossings()[0], bx = C.riverX(b), K = R.G.sides[0].king;
    const line = (x, y) => { R.G.barracks.push({ team: 0, anchors: [[x, y], [x, y + 40]], x, y, total: 5 }); C.stats.line++; now += 600; cross.tick(C); };
    line(K.x, K.y + 120); assert.equal(S.i, 3, 'a line away from the bridge closed the step');
    line(bx + (K.x < bx ? -1 : 1) * (C.riverHalf + 30), b); assert.equal(S.i, 4);
  }
  // when 박 훈장 names the two sides of the board (진영), they are shown: dr-board-2, and dr-seal-5 (the far side costs more)
  for (const [id, i, key] of [['d-board', 1, 'dr.board.2'], ['d-seal', 4, 'dr.seal.5']]) {
    const sc = R.SCENARIOS.find(s => s.id === id);
    R.newGame('ai', true, { scenario: sc });
    const C = R.scenarioAPI(), S = C.state; C.cleared = () => {};
    sc.tick(C); now += 1501; sc.tick(C); S.i = i; S.told = i; S.at = now;
    assert.equal(sc.guide(C)?.sides, true, `${key} names the sides of the board without showing them`);
  }
  const lines = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../assets/voice/tutor/lines.json', import.meta.url), 'utf8'));
  for (const k of Object.keys(lines)) if (k.startsWith('dr-') || k.startsWith('tut-')) assert.ok(!/ 칸일세| 칸의 | 두 칸의|막힌 땅/.test(lines[k].ko || ''), `${k} still calls a score panel 칸 or the red wash 막힌 땅`);
  console.log('every step is answered the same way; capture taught before 강가의 무리; bridge ring placed ok; sides shown when named');
  console.log('delayed tutorial Next and stale narration ok');
} finally {
  if (originalNow) Object.defineProperty(performance, 'now', originalNow);
  else delete performance.now;
}

// A restart must not let the previous board's pending narration alter the next.
await import('./tutorlifetest.mjs');
