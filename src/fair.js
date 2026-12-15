// What the drawing device can check in the boards the 판주 sends it (docs/ONLINE_DESIGN.md 4.5).
// The 판주 runs the game, so a changed copy of the game on its device could give it more soldiers, faster soldiers or
// more points. The other device cannot rerun the game, but it can see things the rules never allow: more soldiers
// than the cap, soldiers moving faster than any soldier can, points that do not add up from the land it was sent,
// prisoners or a clock going backwards. Each check allows far more than real play ever comes near and must fail for
// a while before it counts, so a slow link or a resent board never raises one; one flag of each kind is raised at
// most, and the player is never shown anything (the server only leaves such a game out of the ratings).

// limits, from full AI games played online (docs 4.5): measured over a second, no soldier went faster than 50 units a
// second (none above 45 in 70 000 measures of one game), no side went past the cap, and the points always added up
// again within four boards. A copy of the game that pushes its soldiers on by 60 units a second went past 58 four hundred
// times in a minute and a half.
export const FAIR = { speed: 58, speedHits: 10, capOver: 48, capFor: 45, sumFor: 90, maxFor: 30, backHits: 3 };

export function makeFair(cfg, L = FAIR) {
  let last = new Map(), raised = new Set(), n0 = 0, prevTl = null, prevPri = null;
  const run = new Map(), hits = new Map(), most = {}; // most: the largest of each measure seen (for the tests that set the limits)
  const top = (k, v) => { if (!(most[k] >= v)) most[k] = v; };
  const persist = (key, bad, need) => { const v = bad ? (run.get(key) || 0) + 1 : 0; run.set(key, v); top('run.' + key.replace(/\d$/, ''), v); return v >= need; };
  const count = (key) => { const v = (hits.get(key) || 0) + 1; hits.set(key, v); top('hits.' + key, v); return v; };
  return {
    get raised() { return [...raised]; },
    most,
    reset() { last = new Map(); prevTl = null; prevPri = null; run.clear(); },
    // S: the decoded board; ctx: { dt (seconds per board), cap: [capOf(0), capOf(1)], count: [soldiers of each side],
    // land: [cells of each side in the land now drawn] or null, komi: [..] }. Returns the kinds newly found.
    see(S, ctx) {
      const h = S.head, out = [], flag = (k) => { if (!raised.has(k)) { raised.add(k); out.push(k); } };
      if (h.full) this.reset();
      const n = h.n;
      // soldiers moving faster than any soldier can (each one is measured from where it was last sent)
      for (const r of S.sol) {
        const p = last.get(r.id);
        if (!p) { last.set(r.id, { x: r.x, y: r.y, n }); continue; }
        const t = (n - p.n) * ctx.dt; if (t < 1) continue; // over a second at least, so a board sent late is no jump
        const v = Math.hypot(r.x - p.x, r.y - p.y) / t; top('speed', Math.round(v));
        if (v > L.speed && count('speed') >= L.speedHits) flag('speed');
        p.x = r.x; p.y = r.y; p.n = n;
      }
      for (const id of S.gone) last.delete(id);
      // more soldiers than the cap allows
      top('count', Math.max(ctx.count[0] - ctx.cap[0], ctx.count[1] - ctx.cap[1]));
      for (const tm of [0, 1]) if (persist('cap' + tm, ctx.count[tm] > ctx.cap[tm] + L.capOver, L.capFor)) flag('cap');
      // points that are not land + prisoners (+ komi), or land that is not what was drawn
      for (const tm of [0, 1]) {
        const sumBad = Math.abs(h.score[tm] - (h.terr[tm] + h.pri[tm] + (ctx.komi ? ctx.komi[tm] : 0))) > 0.5;
        const landBad = !!ctx.land && Math.abs(ctx.land[tm] - h.terr[tm]) > 2;
        if (persist('sum' + tm, sumBad || landBad, L.sumFor)) flag('score');
      }
      // ki or a castle above what the rules allow
      for (const tm of [0, 1]) if (persist('max' + tm, h.ki[tm] > cfg.kiMax + 0.5 || h.hp[tm] > cfg.kingHP + 0.5, L.maxFor)) flag('max');
      // prisoners given back or a clock turned back
      if (prevPri && (h.pri[0] < prevPri[0] || h.pri[1] < prevPri[1]) && count('pri') >= L.backHits) flag('back');
      if (prevTl !== null && n > n0 && h.tl > prevTl + 0.5 && count('tl') >= L.backHits) flag('back');
      prevPri = h.pri.slice(); prevTl = h.tl; n0 = n;
      return out;
    },
  };
}
