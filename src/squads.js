// Squads: soldiers from a pale seal (or a computer attack) move and decide as one unit.
// Every second a squad reads the board, scores what it could do (defend the king, break nearby
// enemy territory, close the net on a half-surrounded group, storm the king from several sides,
// join a friendly squad, or wait at the river), keeps its plan unless a clearly better one
// appears, and travels in formation along a path that weighs terrain and enemy density.

import { CELL, GW, GH, N, TC, TW, TH, W, H, SPEED, dist, clamp, cellIndex, riverX, dijkstra, flowDir } from './map.js';

let ctx = null; // { G, MAP, walkable, sideOf, bits, CFG }
export function initSquads(c) { ctx = c; }

const bitsOf = (m) => { let n = 0; while (m) { n += m & 1; m >>= 1; } return n; };
let nextId = 1;

export function newSquad(team, x, y) {
  const sq = { id: nextId++, team, x, y, vx: 0, vy: 0, n: 0, cx: x, cy: y, k: 0, plan: null, think: 0.3, field: null, fieldKey: '', life: 0 };
  ctx.G.squads.push(sq);
  return sq;
}
export const squadOf = (s) => s.sq ? ctx.G.squadById.get(s.sq) : null;

// path fields are shared between squads that head for the same 40 px square, and rebuilt at most a few per frame
function fieldTo(team, x, y) {
  const G = ctx.G, key = `${team}:${(x / 40) | 0}:${(y / 40) | 0}`;
  let f = G.fieldCache.get(key);
  if (f && G.time - f.t < 3) return f.field;
  if (G.fieldBudget <= 0) return f ? f.field : null;
  G.fieldBudget--;
  if (!f) { if (G.fieldCache.size > 40) G.fieldCache.delete(G.fieldCache.keys().next().value); f = { field: new Float32Array(N), t: 0 }; G.fieldCache.set(key, f); }
  dijkstra(ctx.MAP, x, y, G.dens[1 - team], f.field); f.t = G.time;
  return f.field;
}

// ------------------------------------------------------------------ deciding
function decide(sq, members) {
  const { G, MAP, CFG } = ctx, tm = sq.team, foe = 1 - tm;
  const K = G.sides[tm].king, EK = G.sides[foe].king, n = members.length;
  const cand = [];
  const near = (x, y, r, team) => { let c = 0; for (const s of G.soldiers) if (s.team === team && (s.x - x) ** 2 + (s.y - y) ** 2 < r * r) c++; return c; };
  const travel = (x, y) => dist(sq.cx, sq.cy, x, y) * (ctx.sideOf(x, y) !== ctx.sideOf(sq.cx, sq.cy) ? 1.35 : 1);

  // 1. defend: enemies closing on our king that our guards cannot hold
  let fx = 0, fy = 0, fn = 0;
  for (const s of G.soldiers) if (s.team === foe && (s.x - K.x) ** 2 + (s.y - K.y) ** 2 < 330 * 330) { fx += s.x; fy += s.y; fn++; }
  if (fn >= 3) {
    const held = near(K.x, K.y, 200, tm) - n * (dist(sq.cx, sq.cy, K.x, K.y) < 200 ? 1 : 0), gap = fn - held * 0.9;
    if (gap > 1) cand.push({ kind: 'defend', x: fx / fn, y: fy / fn, score: 90 + gap * 7 - travel(K.x, K.y) * 0.05 });
  }

  // 2. storm the king when the odds are good: count everyone of ours already near him
  const def = near(EK.x, EK.y, 170, foe), att = near(EK.x, EK.y, 260, tm) + (dist(sq.cx, sq.cy, EK.x, EK.y) < 260 ? 0 : n);
  const behind = G.score[tm] < G.score[foe] - 30 && G.timeLeft < 70;
  // a siege that has gone on for 15 s without hurting the king is given up for 25 s: the squad goes raiding, hunting or back to
  // the river instead of standing at the edge of his guard (입문 keeps hanging about)
  const lvT = G.ai && G.ai[tm] && G.ai[tm].lv, banned = lvT && lvT.stale && G.time < (sq.kingBan || 0);
  if (!banned && (att > def * 1.4 + 4 || (behind && att > def))) cand.push({ kind: 'king', x: EK.x, y: EK.y, score: 60 + (att - def * 1.4) * 2.2 + (behind ? 25 : 0) + (EK.hp < 50 ? 15 : 0) - travel(EK.x, EK.y) * 0.03 });

  // 3. close the net on a half-surrounded enemy group we can take
  for (const g of G.groups || []) {
    if (g.team !== foe || g.n < 4 || g.n > Math.min(40, n * 1.3 + 4) || g.r > 75) continue; // compact groups only; long walls cannot be netted
    const b = bitsOf(g.blocked); if (b < 3 || b >= 8) continue;
    // the open side nearest to us
    let best = null, bd = 1e9;
    for (let k = 0; k < 8; k++) {
      if (g.blocked & (1 << k)) continue;
      const a = -Math.PI + (k + 0.5) * Math.PI / 4, x = g.x + Math.cos(a) * (g.r + 45), y = g.y + Math.sin(a) * (g.r + 45);
      if (!ctx.walkable(x, y)) continue;
      const d = dist(sq.cx, sq.cy, x, y); if (d < bd) { bd = d; best = { x, y, a }; }
    }
    if (best) cand.push({ kind: 'hunt', x: best.x, y: best.y, gx: g.x, gy: g.y, gr: g.r, blocked: g.blocked, score: 35 + g.n * 2.5 + b * 5 - travel(best.x, best.y) * 0.04 });
  }

  // 4. break enemy territory nearby where few defenders stand
  for (let i = 0; i < 36; i++) {
    const c = (Math.random() * TW * TH) | 0; if (G.settled[c] !== foe) continue;
    const tx = (c % TW) * TC + TC / 2, ty = ((c / TW) | 0) * TC + TC / 2;
    if (!ctx.walkable(tx, ty) || dist(tx, ty, EK.x, EK.y) < 200) continue;
    let land = 0; const X = c % TW, Y = (c / TW) | 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x2 = X + dx, y2 = Y + dy; if (x2 >= 0 && y2 >= 0 && x2 < TW && y2 < TH && G.settled[y2 * TW + x2] === foe) land++; }
    const guards = near(tx, ty, 130, foe); if (guards * 1.2 > n) continue;
    const mine = near(tx, ty, 160, tm);
    cand.push({ kind: 'raid', x: tx, y: ty, score: 26 + land * 1.3 - guards * 3 + Math.min(mine, 10) * 0.6 - travel(tx, ty) * 0.03 });
  }

  // 5. a small squad joins a friendly one rather than dying alone
  if (n < 8) for (const o of G.squads) if (o !== sq && o.team === tm && o.n >= n && dist(o.cx, o.cy, sq.cx, sq.cy) < 650) cand.push({ kind: 'join', x: o.cx, y: o.cy, ref: o.id, score: 45 - dist(o.cx, o.cy, sq.cx, sq.cy) * 0.03 });

  // 6. otherwise gather on our bank at the least guarded crossing
  let by = MAP.bridges[0], bs = 1e9;
  for (const y of MAP.bridges.concat([MAP.ford])) { const sc = near(riverX(MAP, y) + (tm ? -110 : 110), y, 260, foe) + (y === MAP.ford ? 5 : 0); if (sc < bs) { bs = sc; by = y; } }
  cand.push({ kind: 'rally', x: riverX(MAP, by) + (tm ? 95 : -95), y: by, score: 8 });

  let best = cand[0];
  for (const c of cand) if (c.score > best.score) best = c;
  // keep the current plan unless the new one is clearly better
  const cur = sq.plan && cand.find((c) => c.kind === sq.plan.kind && dist(c.x, c.y, sq.plan.x, sq.plan.y) < 120);
  if (cur && best !== cur && best.score < cur.score * 1.2 + 6) best = cur;
  if (best.kind === 'king') {
    if (!sq.kingSince) { sq.kingSince = G.time; sq.kingHp = EK.hp; }
    // ...unless the siege is paying for itself: the rival keeps more soldiers by his king than the squad has, so they are tied up
    else if (lvT && lvT.stale && G.time - sq.kingSince > 15 && EK.hp > sq.kingHp - 5 && near(EK.x, EK.y, 250, foe) < n * 1.3) {
      sq.kingBan = G.time + 25; sq.kingSince = 0;
      best = null; for (const c of cand) if (c.kind !== 'king' && (!best || c.score > best.score)) best = c;
    }
  } else sq.kingSince = 0;
  if (!sq.plan || best.kind !== sq.plan.kind || dist(best.x, best.y, sq.plan.x, sq.plan.y) > 60) sq.planT = ctx.G.time;
  sq.plan = best;
}

// ------------------------------------------------------------------ squad update: decide, then move the leader point
export function updateSquads(dt) {
  const { G, CFG } = ctx;
  G.fieldBudget = 2;
  const byId = G.squadById = new Map();
  for (const sq of G.squads) { byId.set(sq.id, sq); sq.n = 0; sq.sx = 0; sq.sy = 0; sq.mem = []; }
  for (const s of G.soldiers) if (s.sq && s.mode === 'free') { const sq = byId.get(s.sq); if (sq) { sq.n++; sq.sx += s.x; sq.sy += s.y; sq.mem.push(s); } }
  G.squads = G.squads.filter((sq) => sq.n > 0 || sq.pending > 0 || sq.life < 3);
  for (const sq of G.squads) {
    sq.life += dt;
    if (!sq.n) continue;
    sq.cx = sq.sx / sq.n; sq.cy = sq.sy / sq.n;
    sq.think -= dt;
    if (sq.force) { if (!sq.plan) { sq.plan = { kind: sq.force, x: 0, y: 0 }; sq.planT = G.time; } } // a direct order is kept
    else if (sq.think <= 0 && !(sq.pending > 0)) { sq.think = 0.9 + Math.random() * 0.4; decide(sq, sq.mem); }
    // where the body of the squad is: its middle, or, if that is no ground to stand on (soldiers on both banks have theirs in
    // the river), the soldier nearest to it. The leader point goes only from ground to ground, or it would stay in the water
    // and hold the whole squad there
    let bx = sq.cx, by = sq.cy;
    if (!ctx.walkable(bx, by)) { let bd = 1e18; for (const s of sq.mem) { const d = (s.x - sq.cx) ** 2 + (s.y - sq.cy) ** 2; if (d < bd) { bd = d; bx = s.x; by = s.y; } } }
    if (!ctx.walkable(sq.x, sq.y)) { sq.x = bx; sq.y = by; }
    const P = sq.plan; if (!P) { sq.x = bx; sq.y = by; continue; }
    if (P.kind === 'join') {
      const o = byId.get(P.ref);
      if (o && dist(sq.cx, sq.cy, o.cx, o.cy) < 70) { for (const s of sq.mem) s.sq = o.id; sq.n = 0; continue; }
      if (o) { P.x = o.cx; P.y = o.cy; }
    }
    if (P.kind === 'defend') { // follow the enemies around the king
      let x = 0, y = 0, c = 0; const K = G.sides[sq.team].king;
      for (const s of G.soldiers) if (s.team !== sq.team && (s.x - K.x) ** 2 + (s.y - K.y) ** 2 < 330 * 330) { x += s.x; y += s.y; c++; }
      if (c) { P.x = x / c; P.y = y / c; }
    }
    if (P.kind === 'king') { const K = G.sides[1 - sq.team].king; P.x = K.x; P.y = K.y; }
    sq.field = fieldTo(sq.team, P.x, P.y) || sq.field;
    // the leader point walks the path but never runs far ahead of the body of the squad
    const dTarget = dist(sq.x, sq.y, P.x, P.y), lag = dist(sq.x, sq.y, bx, by);
    if (dTarget > 30 && lag < 70 && sq.field) {
      // the leader keeps the pace of a marched order (a squad sent at the king goes as fast as a band sent anywhere, no
      // faster) and slows on the ground it is crossing as its soldiers do, so a ford holds up a charge as it holds up a march
      const [ux, uy] = flowDir(sq.field, sq.x, sq.y), v = CFG.speed * (SPEED[ctx.MAP.grid[cellIndex(sq.x, sq.y)]] || 1) * (sq.force ? CFG.run * 1.12 : 0.82) * dt; // a step ahead of its soldiers, who then go at full march
      const nx = sq.x + ux * v, ny = sq.y + uy * v;
      if (ctx.walkable(nx, ny)) { sq.x = nx; sq.y = ny; sq.vx = ux; sq.vy = uy; }
    } else if (lag >= 70) {
      const nx = sq.x + (bx - sq.x) * Math.min(1, dt * 0.8), ny = sq.y + (by - sq.y) * Math.min(1, dt * 0.8), ok = ctx.walkable(nx, ny);
      sq.x = ok ? nx : bx; sq.y = ok ? ny : by;
    }
    sq.near = dTarget < 220;
  }
}

// ------------------------------------------------------------------ where one soldier of a squad wants to stand
// returns [tx, ty, usePath]
export function squadSlot(s, sq) {
  const P = sq.plan, k = s.k || 0, n = Math.max(sq.n, 1), rr = 9 * Math.sqrt(k + 0.5), ga = k * 2.39996 + (s.team ? Math.PI : 0); // turned half round for the right side, as seals are
  if (!P) return [sq.x + Math.cos(ga) * rr, sq.y + Math.sin(ga) * rr, false];
  const share = (k % n) / n;
  if (sq.near && P.kind === 'king') {
    // take a side of the king: spread over a wide arc so many sectors are covered
    const base = Math.atan2(sq.cy - P.y, sq.cx - P.x), a = base + (share - 0.5) * Math.PI * 1.7;
    return [P.x + Math.cos(a) * 22, P.y + Math.sin(a) * 22, false];
  }
  if (sq.near && P.kind === 'hunt') {
    // fill the open sectors around the group, a few soldiers each
    const open = []; for (let j = 0; j < 8; j++) if (!(P.blocked & (1 << j))) open.push(-Math.PI + (j + 0.5) * Math.PI / 4);
    const a = open.length ? open[k % open.length] + ((((k / open.length) | 0) % 3) - 1) * 0.22 : ga;
    return [P.gx + Math.cos(a) * (P.gr + 40), P.gy + Math.sin(a) * (P.gr + 40), false];
  }
  if (sq.near && P.kind === 'raid') { const r2 = 13 * Math.sqrt(k + 0.5); return [P.x + Math.cos(ga) * r2, P.y + Math.sin(ga) * r2, false]; }
  // travelling: a loose blob around the leader point, slightly stretched along the way
  const fx = sq.vx || 0, fy = sq.vy || 0, ox = Math.cos(ga) * rr, oy = Math.sin(ga) * rr;
  if (!fx && !fy) return [sq.x + ox, sq.y + oy, dist(s.x, s.y, sq.x, sq.y) > 110];
  const along = ox * fx + oy * fy, side = -ox * fy + oy * fx;
  return [sq.x + fx * along * 1.25 - fy * side * 0.8, sq.y + fy * along * 1.25 + fx * side * 0.8, dist(s.x, s.y, sq.x, sq.y) > 110];
}

export function squadLines() {
  const out = [];
  for (const sq of ctx.G.squads) if (sq.n && sq.plan && sq.plan.kind !== 'rally') out.push([sq.team, sq.cx, sq.cy, sq.plan.x, sq.plan.y, sq.plan.kind]);
  return out;
}
