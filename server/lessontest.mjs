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
    // the refused press (after the golden line and its count): answered, but not praised
    S.i = 5; S.at = now; R.G.deniedAt = now + 1; now += 600; seal.tick(C);
    assert.equal(S.i, 6); assert.equal(got.length, 3); assert.equal(got[2].gesture, false, 'a refused press was praised');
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
    const n0 = got.length; now += 600; land.tick(C);
    assert.equal(S.i, 4, 'what was watched ended and his words about it were cut off');
    assert.equal(got.length, n0 + 1); assert.equal(got.at(-1).watch, true);
    now += 9000; land.tick(C); assert.equal(got.length, n0 + 1, 'a watched step was answered twice');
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
  for (const [id, i, key] of [['d-board', 1, 'dr.board.2'], ['d-seal', 6, 'dr.seal.5']]) {
    const sc = R.SCENARIOS.find(s => s.id === id);
    R.newGame('ai', true, { scenario: sc });
    const C = R.scenarioAPI(), S = C.state; C.cleared = () => {};
    sc.tick(C); now += 1501; sc.tick(C); S.i = i; S.told = i; S.at = now;
    assert.equal(sc.guide(C)?.sides, true, `${key} names the sides of the board without showing them`);
  }
  // played as a newcomer (2026-12-24): what is said has to match what is seen
  {
    const begin = (id) => { const sc = R.SCENARIOS.find(s => s.id === id); R.newGame('ai', true, { scenario: sc }); return { sc, C: R.scenarioAPI(), S: R.scenarioAPI().state }; };
    const run = (sec) => { for (let i = 0; i < sec * 30; i++) { now += 1000 / 30; R.step(1 / 30); } };
    // a reader faster than the voice: 다음 stops the recording, so the next words come at once and not when it ends
    { const { sc, C } = begin('d-board'); const hush = R.AU.hush; let cut = 0; R.AU.hush = function (f) { cut++; return hush.call(this, f); };
      sc.tick(C); now += 1501; sc.tick(C); C.state.at = now - 600; R.G.life.tutor ??= { voiceEnd: 0, pending: new Set(), talk: 0, hide: 0, fade: 0 }; R.G.life.tutor.voiceEnd = now + 9000; R.G.tutorNextAt = now + 1; now += 600; sc.tick(C); R.AU.hush = hush;
      assert.equal(C.state.i, 1); assert.ok(cut > 0 && R.G.life.tutor.voiceEnd === 0, '다음 left the last recording running, with nothing on the board until it ended'); }
    // the 9 on both panels: from the first moment, and still there when he speaks of it (no golden line before its lesson)
    { begin('d-board'); assert.deepEqual([...R.G.score], [9, 9]); run(25); assert.deepEqual([...R.G.score], [9, 9], 'the count moved while he says both sides stand at 9'); }
    for (const id of ['d-seal', 'd-line', 'd-king', 'd-cross', 'd-terrain', 'first-game']) { begin(id); assert.ok(R.G.score[0] >= 9 && R.G.score[1] >= 9, `${id} opens with a king whose ground does not count: ${R.G.score}`); }
    // the golden line first comes when he names it, and the count grows as it passes
    { const { C, S, sc } = begin('d-seal'); run(2); const K = R.G.sides[0].king; C.group(0, K.x + 150, K.y, 14, 'hold'); run(12); assert.equal(R.G.score[0], 9, 'land set before the golden line was spoken of');
      S.p2 = { x: K.x + 150, y: K.y }; S.i = 2; S.at = now; R.G.tutor = { key: 'dr.seal.3', at: now }; now += 600; R.G.tutorNextAt = now; sc.tick(C); assert.equal(S.i, 3); run(7); assert.ok(R.G.score[0] > 30, 'the golden line passed and the count did not grow'); }
    // 동이's few in our ring fight and fall; they are not taken whole before he has said a word
    { const { C, S } = begin('d-land'); C.truce(true); const p = C.openGround(0.3, 0.5, 100, 0); C.ring(0, p.x, p.y, 80, 0, Math.PI * 2, 34, 'wall'); C.group(1, p.x, p.y, 7, 'hold', 'foe'); S.i = 99; run(6); assert.equal(C.tagged('foe'), 7, 'soldiers under a truce were taken'); C.truce('fight'); run(3); assert.equal(R.G.prisoners[0], 0, 'they were taken whole instead of beaten'); }
    // "see how it slows?": not before the band is on the slope
    { const { sc, C, S } = begin('d-terrain'); S.i = 4; S.at = now; S.base = { cmd: 0 }; C.stats.cmd = 1; C.cleared = () => {}; now += 600; sc.tick(C); assert.equal(S.i, 5); assert.equal(S.wait, true); assert.equal(sc.guide(C), null);
      const m = C.near(665, 380); let hill = null; for (let y = 300; y < 460 && !hill; y += 10) for (let x = 580; x < 760; x += 10) if (C.ground(x, y) === 'mount') { hill = { x, y }; break; }
      for (const s of R.G.soldiers) if (s.tag === 'band') { s.x = hill.x; s.y = hill.y; } now += 100; sc.tick(C); assert.equal(S.wait, false, 'the band is on the slope and he says nothing'); void m; }
    // a truce left behind by a step gone past with 다음 does not follow into the next: the band there can be taken, and the
    // dots do not come back over a ring just drawn
    { const { sc, C, S } = begin('d-land'); C.cleared = () => {}; run(2); S.i = 4; S.at = now; S.offered = true; C.truce(true); for (let q = 0; q < 6 && S.i === 4; q++) { now += 9000; run(0.1); } assert.equal(S.i, 5); assert.ok(!R.G.truce, 'the truce outlasted its step');
      R.G.sides[0].ki = 120; S.told = 5; const g = sc.guide(C); assert.equal(g.kind, 'path'); R.placeLine(0, g.pts, 20, false, null); C.stats.line++; assert.equal(sc.guide(C).kind, 'look', 'the dots came back at once, as if the ring had been wrong');
      let t = 0; while (C.tagged('inv') && t < 10) { run(0.5); t += 0.5; } assert.equal(C.tagged('inv'), 0, 'the ring drawn on the dots took nobody'); assert.equal(R.G.prisoners[0], 8); }
    // the king stands in the press he is shown in, and his bar is seen to wear down, not below half
    { const { C, S, sc } = begin('d-king'); run(2); S.i = 1; S.at = now; R.G.tutor = { key: 'dr.king.2', at: now }; C.holdKing(true); const K = R.G.sides[0].king, at = [K.x, K.y]; now += 600; R.G.tutorNextAt = now; sc.tick(C); assert.equal(S.i, 2); run(6); assert.ok(Math.hypot(K.x - at[0], K.y - at[1]) < 3, 'the king walked out of the press'); assert.ok(K.hp < 90 && K.hp >= 50, 'his bar does not move while he asks whether it is seen to: ' + K.hp); run(20); assert.ok(K.hp >= 45); }
    // a clock set to fifteen seconds does not announce thirty
    { const { C } = begin('d-end'); C.clock(15); assert.ok(R.G.warned30 && R.G.warned30b && R.G.markDone <= 15); }
    // a mission whose key move was made opens the way on, though the count is lost
    { const { sc } = begin('pz-eye'); R.G.scState.ms = 'win'; const i = R.SCENARIOS.indexOf(sc); R.G.frozen = false; R.G.score = [0, 9]; R.G.timeLeft = 0.01; const said = []; const say = R.AU.say; R.AU.say = (k) => said.push(k); run(1.5); R.AU.say = say;
      assert.ok(R.G.over, 'the day did not end'); assert.ok(!said.includes('defeat'), 'praised for the move, then called a defeat'); assert.ok(i >= 0); }
    // the first game waits for the first touch while he speaks
    { begin('first-game'); assert.equal(R.G.frozen, true, 'the clock runs while he is still explaining'); }
    console.log('played as a newcomer: words, counts and marks agree');
  }
  const lines = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../assets/voice/tutor/lines.json', import.meta.url), 'utf8'));
  for (const k of Object.keys(lines)) if (k.startsWith('dr-') || k.startsWith('tut-')) assert.ok(!/ 칸일세| 칸의 | 두 칸의|막힌 땅|\+1\.0/.test(lines[k].ko || ''), `${k} still calls a score panel 칸 or the red wash 막힌 땅`);
  console.log('every step is answered the same way; capture taught before 강가의 무리; bridge ring placed ok; sides shown when named');
  console.log('delayed tutorial Next and stale narration ok');
} finally {
  if (originalNow) Object.defineProperty(performance, 'now', originalNow);
  else delete performance.now;
}

// A restart must not let the previous board's pending narration alter the next.
await import('./tutorlifetest.mjs');
