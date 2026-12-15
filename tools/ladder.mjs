// AI against AI with no browser: node tools/ladder.mjs "opp0=guksu&opp1=gisin" "ai0=raider&lv0=4&ai1=builder&lv1=4" ...
// Each argument is one game (the same address flags the page takes); one line of JSON is printed per game.
import { loadGame } from '../server/host.mjs';
const games = process.argv.slice(2);
if (!games.length) { console.error('usage: node tools/ladder.mjs "<flags>" ...'); process.exit(1); }
for (const q of games) {
  const R = await loadGame('?notitle&nosw&norender&noscene&autoplay&' + q), G = R.G;
  let n = 0, fl = [0, 0], fn = 0; const t0 = performance.now();
  while (!G.over && n < 30 * 240) { R.step(1 / 30); if (++n % 15 === 0) { fl[0] += G.sides[0].flagsN; fl[1] += G.sides[1].flagsN; fn++; } }
  console.log(JSON.stringify({ q, win: G.over ? G.over.winner : null, how: G.over ? G.over.how : null, time: Math.round(G.time), sc: G.score, terr: G.terr, pri: G.prisoners, cap: G.captured,
    hp: [G.sides[0].king.hp | 0, G.sides[1].king.hp | 0], flags: [fl[0] / Math.max(1, fn), fl[1] / Math.max(1, fn)], errs: [], sec: Math.round((performance.now() - t0) / 1000) }));
}
process.exit(0);
