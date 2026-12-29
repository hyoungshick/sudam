// Exercise saved lesson progress with mixed valid and malformed entries.
import assert from 'node:assert/strict';
import { installHost, loadGame } from './host.mjs';
installHost();
const { SCENARIOS } = await import('../src/scenarios.js');
// A damaged entry in an otherwise valid save must not make a lesson
// impossible to clear, or concatenate strings into its retry counter.
const puzzle = SCENARIOS.find(s => s.mission);
const valid = SCENARIOS.find(s => s.id !== puzzle.id);
localStorage.setItem('sudam.scen', JSON.stringify({ [puzzle.id]: 'damaged', [valid.id]: 2 }));
localStorage.setItem('sudam.fails', JSON.stringify({ [puzzle.id]: '2', [valid.id]: 2 }));
localStorage.setItem('sudam.learn', JSON.stringify({ press: '1', tap2: 2 }));
localStorage.setItem('sudam.hints', JSON.stringify({ dark: '1', pick: 1 }));
const saved = await loadGame('?notitle&nosw&norender&noscene&seed=11');
const idx = saved.SCENARIOS.findIndex(s => s.id === puzzle.id);
saved.startScenario(idx, true);
const hintOnFirstTry = saved.G.hinted;
saved.endGame(1, 'scenario');
const kept = (k) => { const v = JSON.parse(localStorage.getItem(k)); delete v._w; return v; }; // (without the marks of the store)
const failed = JSON.parse(localStorage.getItem('sudam.fails'));
saved.startScenario(idx, true);
saved.endGame(0, 'scenario');
const cleared = JSON.parse(localStorage.getItem('sudam.scen'));
assert.deepEqual({ hintOnFirstTry: !!hintOnFirstTry, failed: failed[puzzle.id], cleared: cleared[puzzle.id],
  existingClear: cleared[valid.id], existingFails: failed[valid.id] },
  { hintOnFirstTry: true, failed: 3, cleared: 1, existingClear: 2, existingFails: 2 },
  'corrupt lesson entries must not block valid progress or lose recoverable counts');
// A normal long press must teach exactly one gesture and show the second
// hint, not turn a recovered counter of 1 into 11 (or prematurely cap it).
saved.newGame('ai', true, { opp: saved.OPPONENTS[0] });
saved.G.aiOn = false;
const k = saved.G.sides[0].king, x = k.x + 110, y = k.y + 150;
assert.equal(saved.pressAt(1, x, y, false, ...saved.scr(x, y), 1000), 'hold');
for (let i = 0; i < 15; i++) saved.step(1 / 30);
saved.releaseAt(1, false, 1500);
assert.equal(saved.G.stats.dark, 1);
assert.deepEqual(kept('sudam.learn'), { press: 2, tap2: 2 });
assert.deepEqual(kept('sudam.hints'), { dark: 2, pick: 1 });
console.log('lesson and gesture save recovery ok');
