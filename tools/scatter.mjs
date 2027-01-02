// A test player for one strategy (2027-01-02), against the game's own computer rivals, with no browser:
//   1. a small seal on empty ground, again and again, wherever it wins the most land for its ki;
//   2. where a piece of the rival's land is held by few soldiers, a band just big enough to beat them is sent to take it.
// It plays through the doors a player has: one seal or one order at a time, the one second between seals, ki and the army
// cap as the rules charge them, and no seal where a player may not put one. A band is put down as a dark seal at the
// nearest free spot and then moved with an attack order, as a player picks a band and taps on the enemy.
//   node tools/scatter.mjs "opp=guksu&bot=0&seed=4242&dice=1" ...     one line of JSON per game
// Flags: opp (rival id), bot (0 left / 1 right), seed (map), dice (fixes the dice and the clock), n (soldiers in a small
// seal, 3; 0: as few as the enemies around allow), spare (1: piled-up ki is added to a seal), ratio (a band is this many times the defenders on their own land, 1.8), guard (1: answer a threat to the king
// with a seal beside him, 2: also when the attack is still on its way on our bank, 0: never), raid (0: never raid), grow (0: never expand), think (seconds between moves, 1.1),
// rush (a different player: saves this much ki, then throws it all at the king, again and again),
// olv / osty (changes to the rival's level and style, as tactics:0,spread.pool:200),
// trace (every 20 s: land, armies, who fell and where the bot's own fell).
import { loadGame } from '../server/host.mjs';
import { W, H, TC, TW, TH, TN, CFG, dist, tIndex } from '../src/map.js';

const KERN = []; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const d = Math.hypot(dx, dy); if (d <= 3.2) KERN.push([dx, dy, 1 - d / 3.4]); }
const sealPts = (x, y, n, tm) => { const o = []; for (let k = 0; k < n; k++) { const r = 10 * Math.sqrt(k + 0.5), a = k * 2.39996 + (tm ? Math.PI : 0); o.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); } return o; };

function makeBot(R, tm, P) {
  const foe = 1 - tm, st = { t: 0, next: 1.5, acts: {}, no: {}, raids: [], raidsWon: 0, raidsLost: 0, spentGrow: 0, spentRaid: 0, spentGuard: 0 };
  const add = new Float32Array(TN), touched = [];
  const did = (k) => { st.acts[k] = (st.acts[k] || 0) + 1; }, no = (k) => { st.no[k] = (st.no[k] || 0) + 1; };
  const mult = (x, y) => (R.sideOf(x, y) === tm ? 1 : 1.5);
  // the land a seal of n soldiers at (x, y) would add, by the game's own rule for a cell (enclosure left out)
  function gainAt(G, x, y, n) {
    const I = G.infl[tm], F = G.infl[foe], blk = R.MAP.tBlock; touched.length = 0;
    for (const [px, py] of sealPts(x, y, n, tm)) {
      const tx = (px / TC) | 0, ty = (py / TC) | 0;
      for (const [dx, dy, w] of KERN) { const X = tx + dx, Y = ty + dy; if (X < 0 || Y < 0 || X >= TW || Y >= TH) continue; const c = Y * TW + X; if (add[c] === 0) touched.push(c); add[c] += w; }
    }
    let g = 0;
    for (const c of touched) { const a = I[c] + add[c], b = F[c]; if (!blk[c] && G.live[c] !== tm && a >= 0.9 && b < 0.3 * a) g++; add[c] = 0; }
    return g;
  }
  const countNear = (list, x, y, r) => { let n = 0; for (const s of list) if ((s.x - x) ** 2 + (s.y - y) ** 2 < r * r) n++; return n; };
  function think(dt) {
    const G = R.G, sd = G.sides[tm];
    st.t += dt; if (st.t < st.next) return;
    const mine = [], foes = []; for (const s of G.soldiers) (s.team === tm ? mine : foes).push(s);
    // a band whose soldiers are all out is sent at its target (one order, as a pick and a tap)
    for (const r of st.raids) {
      if (r.sent || G.time < r.at + r.n * 0.16 + 0.4) continue;
      const band = mine.filter((s) => s.id > r.lastId && s.mode === 'hold' && !s.line && dist(s.ax, s.ay, r.sx, r.sy) < 10 * Math.sqrt(r.n + 0.5) + 8);
      r.sent = true; if (!band.length) continue;
      let cx = 0, cy = 0; for (const s of band) { cx += s.x; cy += s.y; } cx /= band.length; cy /= band.length;
      R.beginCmd(tm, r.tx, r.ty, false, false, 75); const c = G.cmds[tm]; c.move = true;
      for (const s of band) { s.mode = 'cmd'; s.march = true; s.cox = s.x - cx; s.coy = s.y - cy; }
      R.endCmd(tm); for (const s of band) { s.atk = true; s.march = true; }
      st.t = 0; st.next = P.think * (0.9 + Math.random() * 0.35); did('order'); return;
    }
    // how the bands did: 25 s after the order, whoever has more soldiers at the place holds it
    for (const r of st.raids) if (r.sent && !r.judged && G.time > r.at + 25) { r.judged = true; if (countNear(mine, r.tx, r.ty, 80) > countNear(foes, r.tx, r.ty, 80)) st.raidsWon++; else st.raidsLost++; }
    if (sd.cool > 0) return;
    st.t = 0; st.next = P.think * (0.9 + Math.random() * 0.35);
    const left = CFG.cap + (G.resv ? G.resv[tm].length : 0) - mine.length - sd.pending /* a full army is relieved from its reserve, as for any player */, canN = Math.min(Math.floor(sd.ki), left, CFG.maxBatch);
    if (canN < 1) return;
    const K = sd.king, EK = G.sides[foe].king;
    // rush: nothing but the king. Ki is saved up to this much, then all of it is put down just outside the closed ring around
    // the enemy king, on two sides in turn, and runs at him
    if (P.rush) {
      if (sd.ki < P.rush && !(st.wave > 0)) return;
      if (!(st.wave > 0)) st.wave = 2;
      const home = Math.atan2(K.y - EK.y, K.x - EK.x), m = Math.min(CFG.maxBatch, left, Math.floor(sd.ki / 1.5 / st.wave));
      for (let i = 0; i < 60; i++) { const a = home + (st.wave === 2 ? 1 : -1) * (0.3 + Math.random() * 1.3), r = 285 + Math.random() * 120, x = EK.x + Math.cos(a) * r, y = EK.y + Math.sin(a) * r; if (m > 0 && R.canPlace(tm, x, y) && R.placePoint(tm, x, y, m, true, null, 'charge')) { did('rush'); break; } }
      st.wave--; return;
    }
    // the king: enemies close to him are met with as many as it takes, like any other band
    if (P.guard) {
      const near = foes.filter((s) => { const d = dist(s.x, s.y, K.x, K.y); return d < 260 || (P.guard >= 2 && d < 420 && s.mode !== 'hold' && s.mode !== 'wall' && s.mode !== 'guard' && R.sideOf(s.x, s.y) === tm); }), own = countNear(mine, K.x, K.y, 200) + G.barracks.filter((b) => b.team === tm && dist(b.x, b.y, K.x, K.y) < 200).reduce((a, b) => a + b.queue, 0);
      const need = Math.ceil(near.length * 1.4) + 3 - own;
      if (near.length >= 3 && need >= 3 && canN >= 3) {
        const cx = near.reduce((a, s) => a + s.x, 0) / near.length, cy = near.reduce((a, s) => a + s.y, 0) / near.length;
        for (let i = 0; i < 40; i++) {
          const k = 1 + i / 10, x = K.x + (cx - K.x) * 0.45 + (Math.random() - 0.5) * 70 * k, y = K.y + (cy - K.y) * 0.45 + (Math.random() - 0.5) * 70 * k;
          if (dist(x, y, K.x, K.y) < 195 && R.canPlace(tm, x, y)) { const n = Math.min(canN, need); if (R.placePoint(tm, x, y, n, true)) { st.spentGuard += n; did('guard'); } return; }
        }
      }
    }
    let best = null, bs = 0;
    // 2. the rival's land that few hold: every group of his, with whoever stands close enough to join its fight
    if (P.raid) for (const g of G.groups || []) {
      if (g.team !== foe) continue; if (dist(g.x, g.y, EK.x, EK.y) < 300) { no('king'); continue; }
      if (st.raids.some((r) => G.time < r.at + 30 && dist(r.tx, r.ty, g.x, g.y) < 130)) { no('busy'); continue; } // a band is already on its way there
      const D = countNear(foes, g.x, g.y, g.r + 90), home = G.settled[tIndex(g.x, g.y)] === foe;
      const need = Math.ceil(D * (home ? P.ratio : P.ratio * 0.78)) + 2 - Math.floor(countNear(mine, g.x, g.y, g.r + 60) / 2);
      if (need < 3) { no('ours'); continue; } if (need > canN) { no('big'); continue; }
      let land = 0; const R2 = (g.r + 70) ** 2, t0x = Math.max(0, ((g.x - g.r - 70) / TC) | 0), t1x = Math.min(TW - 1, ((g.x + g.r + 70) / TC) | 0), t0y = Math.max(0, ((g.y - g.r - 70) / TC) | 0), t1y = Math.min(TH - 1, ((g.y + g.r + 70) / TC) | 0);
      for (let ty = t0y; ty <= t1y; ty++) for (let tx = t0x; tx <= t1x; tx++) if (G.live[ty * TW + tx] === foe && (tx * TC + 10 - g.x) ** 2 + (ty * TC + 10 - g.y) ** 2 < R2) land++;
      if (land < 4) { no('noland'); continue; }
      let p = null; // the nearest spot to them where a seal may go
      for (let r = g.r + 60; r <= 320 && !p; r += 20) { let pd = 1e9; for (let a = 0; a < 16; a++) { const x = g.x + Math.cos(a / 16 * 6.283) * r, y = g.y + Math.sin(a / 16 * 6.283) * r; if (!R.canPlace(tm, x, y)) continue; const d = dist(x, y, K.x, K.y); if (d < pd) { pd = d; p = { x, y }; } } }
      if (!p) { no('nospot'); continue; } if (need * mult(p.x, p.y) > sd.ki) { no('big'); continue; }
      const sc = 2 * land * 0.75 / (need * mult(p.x, p.y));
      if (sc > bs) { bs = sc; best = { kind: 'raid', x: p.x, y: p.y, n: need, tx: g.x, ty: g.y, D }; }
    }
    // 1. empty ground: the spot where a small seal wins the most land for its ki
    if (P.grow) {
      // how many: a fixed number (n), or (n=0) the fewest the place asks for: three where no enemy is near, and for every
      // enemy within 180 about one more, so the seal is not simply run over. With spare=1 what ki has piled up is put on
      // top (a tenth of the purse), since a seal a second cannot otherwise spend what a wide land brings in
      const extra = P.spare ? Math.ceil(sd.ki / 10) : 0;
      for (let i = 0; i < 160; i++) {
        const x = 50 + Math.random() * (W - 100), y = 50 + Math.random() * (H - 100);
        if (!R.canPlace(tm, x, y)) continue;
        const n = Math.min(canN, P.n || Math.max(Math.min(16, 3 + Math.ceil(countNear(foes, x, y, 180) * 0.8)), extra));
        if (n < 1 || n * mult(x, y) > sd.ki) continue;
        const g = gainAt(G, x, y, n) - 2 * countNear(foes, x, y, 120);
        const sc = g / (n * mult(x, y));
        if (g >= 4 && sc > bs) { bs = sc; best = { kind: 'grow', x, y, n }; }
      }
    }
    if (!best) return;
    let lastId = 0; for (const s of G.soldiers) if (s.id > lastId) lastId = s.id;
    if (!R.placePoint(tm, best.x, best.y, best.n, true, null, 'hold')) return;
    if (best.kind === 'raid') { st.raids.push({ sx: best.x, sy: best.y, tx: best.tx, ty: best.ty, n: best.n, at: G.time, lastId }); st.spentRaid += best.n; did('raid'); }
    else { st.spentGrow += best.n; did('grow'); }
  }
  return { think, st };
}

const games = process.argv.slice(2);
if (!games.length) { console.error('usage: node tools/scatter.mjs "opp=guksu&bot=0&seed=4242&dice=1" ...'); process.exit(1); }
for (const q of games) {
  const A = new URLSearchParams(q), dice = +A.get('dice'), bot = +A.get('bot') || 0, num = (k, d) => (A.has(k) ? +A.get(k) : d);
  if (dice) { let a = dice * 7919, now = 1000; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; Object.defineProperty(performance, 'now', { value: () => (now += 0.35), configurable: true }); }
  const P = { rush: num('rush', 0), spare: num('spare', 0), n: num('n', 3), ratio: num('ratio', 1.8), guard: num('guard', 1), raid: num('raid', 1), grow: num('grow', 1), think: num('think', 1.1) };
  const R = await loadGame(`?notitle&nosw&norender&noscene&autoplay&opp${1 - bot}=${A.get('opp') || 'guksu'}` + (A.has('seed') ? '&seed=' + A.get('seed') : '') + (A.has('map') ? '&map=' + A.get('map') : '') + (A.has('sente') ? '&sente=' + A.get('sente') : '') + (A.has('olv') ? `&lvx${1 - bot}=` + A.get('olv') : '') + (A.has('osty') ? `&styx${1 - bot}=` + A.get('osty') : ''));
  const G = R.G, B = makeBot(R, bot, P), t0 = Date.now(), lead = [], me = (a) => [a[bot], a[1 - bot]]; let n = 0;
  const trace = A.has('trace') ? [] : null, fell = [0, 0], where = { king: 0, far: 0, home: 0 }; let seen = new Map();
  while (!G.over && n < 30 * 240) {
    G.ai[bot].t = 0; G.ai[bot].next = 1e18; // the game's own computer player never thinks for this side
    B.think(1 / 30); R.step(1 / 30); n++;
    if (n % 30 === 0) lead.push(G.terr[bot] - G.terr[1 - bot]);
    if (trace) { // who fell since the last step, and where the bot's own fell: beside its king, on the far bank, or on its own bank
      const now = new Map(); for (const s of G.soldiers) now.set(s.id, s);
      for (const [id, s] of seen) if (!now.has(id)) { fell[s.team === bot ? 0 : 1]++; if (s.team === bot) where[dist(s.x, s.y, G.sides[bot].king.x, G.sides[bot].king.y) < 260 ? 'king' : R.sideOf(s.x, s.y) !== bot ? 'far' : 'home']++; }
      seen = now;
      if (n % 600 === 0) trace.push({ t: n / 30, terr: me(G.terr), men: me([0, 1].map((t) => G.soldiers.filter((s) => s.team === t).length)), fell: fell.slice(), where: { ...where }, pris: me(G.prisoners), ki: G.sides[bot].ki | 0 });
    }
  }
  const men = [0, 1].map((t) => G.soldiers.filter((s) => s.team === t).length);
  console.log(JSON.stringify({ q, win: G.over ? (G.over.winner === bot ? 'bot' : G.over.winner === 1 - bot ? 'opp' : 'draw') : null, how: G.over ? G.over.how : null, time: Math.round(G.time),
    score: me(G.score), terr: me(G.terr), pris: me(G.prisoners), hp: me(G.sides.map((s) => s.king.hp | 0)), oacts: G.ai[1 - bot].acts, men: me(men), lead: [lead[59], lead[119], lead[lead.length - 1]],
    acts: B.st.acts, spent: { grow: B.st.spentGrow, raid: B.st.spentRaid, guard: B.st.spentGuard }, raids: [B.st.raidsWon, B.st.raidsLost], no: B.st.no, ki: G.sides[bot].ki | 0, trace: trace || undefined, sec: Math.round((Date.now() - t0) / 1000) }));
}
process.exit(0);
