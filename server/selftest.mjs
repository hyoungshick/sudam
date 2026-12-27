// Checks that the game still runs with no screen: one whole AI game in Node, to the end. Run by CI on every push, so a
// change to the page that the headless host cannot carry is caught before the server meets it.
import { loadGame } from './host.mjs';
const R = await loadGame('?notitle&nosw&norender&noscene&autoplay&opp0=dolsoe&opp1=hunjang&seed=11'), G = R.G;
let n = 0; const t0 = performance.now();
while (!G.over && n < 30 * 240) { R.step(1 / 30); n++; }
const ms = (performance.now() - t0) / n, ok = !!G.over && G.time >= 20 && G.score[0] + G.score[1] > 200 && G.soldiers.length > 50;
console.log(JSON.stringify({ ok, over: G.over, time: Math.round(G.time), score: G.score, soldiers: G.soldiers.length, msPerStep: +ms.toFixed(2) }));
if (ok) {
  await import('./replaytest.mjs');
  await import('./swtest.mjs');
  await import('./inputtest.mjs');
  await import('./lessontest.mjs');
  await import('./progresstest.mjs');
}
process.exit(ok ? 0 : 1);
