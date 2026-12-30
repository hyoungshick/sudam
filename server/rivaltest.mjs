// 돌쇠 plays as he is told of: he comes at the king with his whole strength. Two things once kept him from it and made his
// games dull: his men walked to the king one behind the other and fell one by one, and he sat on a full purse of ki.
// The dice and the clock are fixed, so the games are the same on every run.
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
const R = await loadGame('?notitle&nosw&norender&noscene&autoplay&seed=5&opp1=dolsoe&ai0=builder&lv0=3');
let a = 1, now = 1000; const real = Math.random, clock = Object.getOwnPropertyDescriptor(performance, 'now');
Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
Object.defineProperty(performance, 'now', { configurable: true, value: () => (now += 0.35) });
let full = 0, secs = 0, lone = 0, men = 0, blows = 0; const gone = [];
for (const seed of [1, 2, 3, 4]) {
  a = seed * 7919; R.newGame('ai', true); const G = R.G; R.NET.rec = true; R.NET.ev = [];
  for (let i = 1; !G.over && i < 30 * 185; i++) {
    R.step(1 / 30); if (i % 30) continue;
    secs++; if (G.sides[1].ki > 76) full++;
    for (const s of G.soldiers) if (s.team === 1 && s.mode !== 'guard') { men++; if (s.mode === 'charge') lone++; }
    gone.push(...R.NET.ev.filter((e) => e[0] === 'gone')); R.NET.ev = [];
  }
  blows += G.ai[1].acts.blow || 0;
}
R.NET.rec = false; Math.random = real; if (clock) Object.defineProperty(performance, 'now', clock); else delete performance.now;
console.log({ fullPurse: +(full / secs).toFixed(3), alone: +(lone / men).toFixed(3), blows, undone: gone.length });
assert.ok(lone / men < 0.02, 'his soldiers walk to the king alone again');
assert.ok(full / secs < 0.1, 'he sits on a full purse again');
assert.ok(blows >= 4, 'what he saves up never falls on the king');
// a wide house that comes undone is shown and heard, for whichever side loses it, and only when it is a wide one
assert.ok(gone.length >= 4 && gone.length <= 60 && gone.every((e) => e[3] >= 80 && (e[4] === 0 || e[4] === 1)), 'the undoing of a wide house passes without a sign');
console.log('rival test passed'); process.exit(0);
