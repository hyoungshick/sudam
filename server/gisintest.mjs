// 기신 plays what the board asks for: small seals on open ground, bands for land few hold, and soldiers at his king only
// when the king is attacked. Real games' rules, no screen; the dice are fixed so a run can be repeated.
import { loadGame } from './host.mjs';
let a = 7919; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let now = 1000; Object.defineProperty(performance, 'now', { value: () => (now += 0.35), configurable: true });
const fail = [], ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail.push(m); };
const run = (R, sec) => { const G = R.G; for (let i = 0; i < sec * 30 && !G.over; i++) R.step(1 / 30); };
const BASE = '?notitle&nosw&norender&noscene&autoplay&opp0=gisin&seed=4242&sente=0';

{ // a whole game against 국수
  const R = await loadGame(BASE + '&opp1=guksu'); run(R, 200); const G = R.G, acts = G.ai[0].acts;
  ok(G.over && G.over.winner === 0, `기신 beats 국수 (${G.score.join(' to ')})`);
  ok((acts['read-few'] || 0) >= 30, `small seals on open ground are his usual move (${acts['read-few']})`);
  ok((acts.band || 0) >= 3 && acts['band-go'] >= acts.band - 2, `bands are put down and sent at thinly held land (${acts.band}, ${acts['band-go']} sent)`);
}
{ // his king: left alone he keeps the standing few, attacked he answers
  const R = await loadGame(BASE), G = R.G; G.ai[1].next = 1e9; run(R, 45);
  const K = G.sides[0].king, near = (t) => G.soldiers.filter((s) => s.team === t && Math.hypot(s.x - K.x, s.y - K.y) < 200).length;
  ok(!(G.ai[0].acts.defend > 0), 'with no attack on, no soldiers are called to the king');
  G.sides[1].ki = 120; let put = 0;
  for (let i = 0; i < 64 && put < 30; i++) { const an = i / 64 * 6.283 * 5, r = 285 + i * 2, x = K.x + Math.cos(an) * r, y = K.y + Math.sin(an) * r; if (R.canPlace(1, x, y) && R.placePoint(1, x, y, 30, false, null, 'charge')) put = 30; }
  ok(put === 30, 'thirty enemies are sent at the king'); run(R, 20);
  ok((G.ai[0].acts.defend || 0) >= 1, `he answers with soldiers beside the king (${G.ai[0].acts.defend || 0} seals, ${near(0)} men there)`);
  ok(K.hp > 80, `and the king stands (${K.hp | 0})`);
}
if (fail.length) { console.error(fail.length + ' failed'); process.exit(1); }
process.exit(0);
