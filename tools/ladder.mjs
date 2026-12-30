// AI against AI with no browser: node tools/ladder.mjs "opp0=guksu&opp1=gisin" "ai0=raider&lv0=4&ai1=builder&lv1=4" ...
// Each argument is one game (the same address flags the page takes); one line of JSON is printed per game.
// dice=<n> fixes the dice and the clock, so the same line gives the same game: run it before and after a change to compare.
// What is printed besides the count, all from the left side's point of view: tight, the share of the time after 45 s in
// which the two are within 120 points; turn, the second after which the lead never changed hands; idle, the share of the
// time each side sits on more than 70 ki; men, the armies at the end; low, the least each king was left with.
import { loadGame } from '../server/host.mjs';
const games = process.argv.slice(2);
if (!games.length) { console.error('usage: node tools/ladder.mjs "<flags>" ...'); process.exit(1); }
for (const q of games) {
  const dice = +new URLSearchParams(q).get('dice');
  if (dice) { let a = dice * 7919, now = 1000; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; Object.defineProperty(performance, 'now', { value: () => (now += 0.35), configurable: true }); }
  const R = await loadGame('?notitle&nosw&norender&noscene&autoplay&' + q), G = R.G;
  let n = 0, fl = [0, 0], fn = 0; const t0 = Date.now(), lead = [], idle = [0, 0], low = [100, 100];
  while (!G.over && n < 30 * 240) { R.step(1 / 30); if (++n % 15 === 0) { fl[0] += G.sides[0].flagsN; fl[1] += G.sides[1].flagsN; fn++; } if (n % 30 === 0) { lead.push(G.score[0] - G.score[1]); G.sides.forEach((s, i) => { if (s.ki > 70) idle[i]++; low[i] = Math.min(low[i], s.king.hp | 0); }); } }
  let side = 0, turn = 0; lead.forEach((v, i) => { const s = v > 8 ? 1 : v < -8 ? -1 : 0; if (s && s !== side) { side = s; turn = i + 1; } });
  const late = lead.slice(45);
  console.log(JSON.stringify({ q, win: G.over ? G.over.winner : null, how: G.over ? G.over.how : null, time: Math.round(G.time), sc: G.score, terr: G.terr, pri: G.prisoners, cap: G.captured,
    hp: [G.sides[0].king.hp | 0, G.sides[1].king.hp | 0], flags: [fl[0] / Math.max(1, fn), fl[1] / Math.max(1, fn)], tight: late.filter((v) => Math.abs(v) < 120).length / Math.max(1, late.length), turn, idle: idle.map((v) => v / lead.length), men: [0, 1].map((t) => G.soldiers.filter((s) => s.team === t).length), low, plans: G.mind.log.map((l) => l.map((e) => e.key)), sec: Math.round((Date.now() - t0) / 1000) }));
}
process.exit(0);
