// The rivals' minds: what makes each computer opponent play like someone rather than like a level.
//  - a signature plan each rival is known for, announced in a line of its own (동이 creeps to the king, 돌쇠 rushes,
//    박 훈장 walls his land first, 국수 waits to cut what reaches too far, 기신 feints on one bank and strikes on the other);
//  - 국수 weighs the board every five seconds and changes his way with it (mindFlow);
//  - reading the player: every few seconds each side's habits are measured on the board (how much of the army sits by its
//    king, how much is across the river, how close it presses the rival king, how often it draws walls), and 국수 and 기신
//    switch to the plan that beats what they see (the strategy tests found a cycle: attack beats rush, rush beats the
//    balanced game, the balanced game beats attack, and a turtle loses to everything);
//  - memory across games: the player's habits are kept on the device, so 국수 and 기신 come prepared and say so;
//  - attention: the lower rivals look at one part of the board at a time, so a threat elsewhere is answered late;
//  - drama: a pincer on a thinly guarded king from two sides, a feint, and a last gamble when behind near the end;
//  - a record of these decisions with their reasons, read back after the game (복기).
// main.js calls in through a small api so this file holds no game state of its own beyond G.mind.
import { putJSON } from './store.js';

let A = null;
export function initMind(api) { A = api; }

const PLAN_STY = {
  creep: { charge: 0.55, chargeMin: 40 },
  rush: { charge: 0.95, chargeMin: 18, deep: 0.8, dtapMin: 40, line: 0.6, reserve: 4 },
  wall: { line: 1.9, charge: 0.08, invade: 0.08, deep: 0, reserve: 18 },
  expand: { line: 1.5, invade: 0.6, deep: 0.55, charge: 0.45, chargeMin: 50 },
  cut: { line: 1.1, invade: 0.25, charge: 0.25, chargeMin: 80 },
  feint: { charge: 0.8, deep: 0.7, chargeMin: 25 },
  // the three ways 국수 moves between as the board changes (mindFlow)
  press: { charge: 0.9, deep: 0.8, chargeMin: 25, dtapMin: 45, line: 0.8, invade: 0.4, reserve: 10 },
  spread: { line: 1.4, invade: 0.6, deep: 0.6, charge: 0.45, chargeMin: 40, reserve: 8 },
  sever: { line: 1, invade: 0.35, charge: 0.6, deep: 0.7, chargeMin: 35, reserve: 12 },
  last: { charge: 0.95, deep: 0.85, chargeMin: 12, dtapMin: 25, reserve: 0, line: 0.35, invade: 0.2 }
};
const COUNTER = { raider: 'cut', turtle: 'expand', builder: 'rush' };

export function mindStart() {
  const G = A.G;
  G.mind = { t: 0, habit: [newHabit(), newHabit()], plan: [null, null], log: [[], []], prof: [null, null], said: [{}, {}], st: [{}, {}] }; // st: each side's own timers
  // 국수 and 기신 remember the player from earlier games
  for (const tm of [0, 1]) {
    const sp = spec(tm); if (!sp || !sp.memory) continue;
    const mem = loadMem(); if (!mem || mem.n < 2) continue;
    const p = profileOf(mem);
    if (p && COUNTER[p]) {
      G.mind.prof[tm] = p; G.mind.st[tm].remembered = p;
      setPlan(tm, COUNTER[p], 60, 'remember-' + p);
    }
  }
}
function newHabit() { return { n: 0, home: 0, cross: 0, press: 0, wall: 0, lines0: 0 }; }
const spec = (tm) => { const G = A.G; if (!G || G.scen || !G.ai || !G.ai[tm]) return null; return G.ai[tm].mind || null; };
function say(tm, line) { if (tm === 1) A.oppSays(line); }
function note(tm, key, extra) { const G = A.G; G.mind.log[tm].push(Object.assign({ t: Math.round(G.time), tl: Math.round(G.timeLeft), key }, extra || {})); }
function setPlan(tm, kind, dur, why) {
  const G = A.G, P = G.mind.plan[tm];
  if (P && P.kind === kind && G.time <= P.until + 1) { P.until = Math.max(P.until, G.time + dur); return; }
  G.mind.plan[tm] = { kind, at: G.time, until: G.time + dur, step: 0, y: null };
  note(tm, why || 'plan-' + kind);
}

// habits on the board, both sides, every 5 s of play
export function mindSample(dt) {
  const G = A.G; if (!G || !G.mind || G.over) return;
  G.mind.t += dt; if (G.mind.t < 5) return; G.mind.t = 0;
  for (const tm of [0, 1]) {
    const K = G.sides[tm].king, EK = G.sides[1 - tm].king; let n = 0, home = 0, cross = 0, press = 0;
    for (const s of G.soldiers) {
      if (s.team !== tm) continue; n++;
      if (A.dist(s.x, s.y, K.x, K.y) < 260) home++;
      if (A.sideOf(s.x, s.y) === 1 - tm) cross++;
      if (A.dist(s.x, s.y, EK.x, EK.y) < 320) press++;
    }
    if (n < 12) continue;
    const h = G.mind.habit[tm], lines = linesOf(tm), k = h.n < 3 ? 0.5 : 0.25;
    h.home += (home / n - h.home) * k; h.cross += (cross / n - h.cross) * k; h.press += (press / n - h.press) * k;
    h.wall += ((lines - h.lines0) / 5 * 10 - h.wall) * k; h.lines0 = lines; h.n++; // walls drawn per 10 s
  }
}
function linesOf(tm) { const G = A.G; if (tm === 0 && G.stats && !A.AUTOPLAY) return G.stats.line || 0; const a = G.ai[tm] && G.ai[tm].acts; return a ? (a.line || 0) + (a['read-wall'] || 0) + (a.invade || 0) : 0; }
export function profileOf(h) {
  if (!h || h.n < 3) return null;
  if (h.cross > 0.3 || h.press > 0.1) return 'raider';
  if (h.home > 0.42) return 'turtle';
  if (h.wall > 0.55 && h.cross < 0.15) return 'builder';
  return 'mixed';
}

// the plan's weight on the style (main.js merges it after the level's own weights)
export function mindStyle(tm, sty) {
  const G = A.G, sp = spec(tm); if (!sp || (G.aiCalm && tm === 1)) return sty;
  const P = G.mind.plan[tm], S = G.mind.st[tm], save = S.pinWant && G.time - S.pinWant < 12 ? { reserve: 26, charge: 0, invade: 0 } : null;
  if (!P || G.time > P.until) return save ? Object.assign({}, sty, save) : sty;
  return Object.assign({}, sty, PLAN_STY[P.kind] || {}, save || {});
}

// attention: a threat by the king is answered at once only if it is where the rival is looking; elsewhere after a delay
export function mindNotice(tm, near) {
  const G = A.G, sp = spec(tm); if (!sp || !sp.delay || near.length < 3) return near;
  const st = G.ai[tm], cy = near.reduce((a, s) => a + s.y, 0) / near.length;
  if (st.focusY == null) st.focusY = A.H / 2;
  if (Math.abs(cy - st.focusY) < A.H * 0.22) { st.seenAt = null; return near; }
  if (st.seenAt == null) st.seenAt = G.time;
  if (G.time - st.seenAt < sp.delay) return [];
  st.focusY = cy; st.seenAt = null; return near; // he has turned to look
}
// where a rival that looks at one area at a time picks the y of its next move
export function mindY(tm, y0, y1) {
  const G = A.G, sp = spec(tm), st = G.ai[tm];
  if (!sp || !sp.focus || Math.random() > sp.focus) { const y = y0 + Math.random() * (y1 - y0); if (sp && sp.focus) st.focusY = y; return y; }
  if (st.focusY == null) st.focusY = A.H / 2;
  st.focusY = A.clamp(st.focusY + (Math.random() - 0.5) * 60, y0, y1); // the gaze drifts
  return A.clamp(st.focusY + (Math.random() - 0.5) * A.H * 0.35, y0, y1);
}

// once per think of an AI side: pick or keep the plan, and play the plan's own moves (pincer, feint). True if it moved.
export function mindThink(tm, c) {
  const G = A.G, sp = spec(tm); if (!sp || (G.aiCalm && tm === 1)) return false;
  const M = G.mind, S = M.st[tm], foe = 1 - tm, P = M.plan[tm];
  // a word that it remembers the player, after the greeting
  if (S.remembered && !M.said[tm].remember && G.time > 22) { M.said[tm].remember = true; say(tm, 'remember'); }
  // the last gamble: behind near the end, everything goes at the king
  if (sp.last && G.timeLeft < 45 && G.score[tm] < G.score[foe] - 30 && !(P && P.kind === 'last')) { setPlan(tm, 'last', 60, 'last'); say(tm, 'last'); }
  if (sp.flow && G.time > 20 && G.time - (S.flowAt || 0) > 5 && !(M.plan[tm] && M.plan[tm].kind === 'last')) { S.flowAt = G.time; mindFlow(tm, c); }
  // reading the player (국수, 기신): after the opening, and again every 30 s
  if (sp.counter && !sp.flow && G.time > 35 && G.time - (S.readAt || 0) > 30 && !(P && P.kind === 'last')) {
    S.readAt = G.time;
    const p = profileOf(M.habit[foe]);
    if (p && COUNTER[p] && M.prof[tm] !== p) { M.prof[tm] = p; setPlan(tm, COUNTER[p], 40, 'read-' + p); say(tm, 'read'); }
  }
  // the signature plan, once its hour comes (and again later when nothing else is on)
  if (!sp.flow && (!M.plan[tm] || G.time > M.plan[tm].until)) {
    if (G.time >= sp.at && !M.said[tm].sig) { M.said[tm].sig = true; setPlan(tm, sp.sig, sp.sigDur || 40); say(tm, 'plan'); }
    else if (M.said[tm].sig && G.time - (S.sigAgain || 0) > 50 && Math.random() < 0.3) { S.sigAgain = G.time; setPlan(tm, sp.sig, 25, 'again-' + sp.sig); }
  }
  // a pincer on a thinly guarded king: two squads from two sides at once. When the king looks thin the rival first saves
  // ki for it (mindStyle holds it back), then strikes from just outside the no-seal ring (280); the squads storm the king
  // when they outnumber his guard 1.4 times
  if (sp.pincer && G.time > 50 && G.time - (S.pinAt || -99) > 35) {
    const EK = G.sides[foe].king; let def = 0;
    for (const s of c.foes) if (A.dist(s.x, s.y, EK.x, EK.y) < 170) def++;
    if (def < 14) {
      if (c.canN < 24) { if (!S.pinWant) S.pinWant = G.time; else if (G.time - S.pinWant > 12) { S.pinWant = 0; S.pinAt = G.time - 20; } } // could not save in time: later
      else {
        const home = G.sides[tm].king, a0 = Math.atan2(home.y - EK.y, home.x - EK.x); let placed = 0;
        for (const da of [1.15, -1.15]) {
          for (let k = 0; k < 8; k++) {
            const a = a0 + da + (Math.random() - 0.5) * 0.6, r = 295 + Math.random() * 70, x = EK.x + Math.cos(a) * r, y = EK.y + Math.sin(a) * r;
            if (A.canPlace(tm, x, y) && A.placePoint(tm, x, y, Math.min(Math.floor(c.canN / 2), 18), true, null, 'free')) { placed++; break; }
          }
        }
        S.pinWant = 0;
        if (placed) { S.pinAt = G.time; note(tm, 'pincer', { def }); if (!M.said[tm].pincer) { M.said[tm].pincer = true; say(tm, 'pincer'); } return c.did('pincer'); }
      }
    } else S.pinWant = 0;
  }
  if (sp.blow && mindBlow(tm, c)) return true;
  // the feint (기신): a squad shows itself on one bank, and seven seconds later the real blow lands on the other side
  const Q = M.plan[tm];
  if (Q && Q.kind === 'feint' && G.time < Q.until && c.spare >= 18) {
    const EK = G.sides[foe].king;
    if (Q.step === 0) {
      Q.y = EK.y < A.H / 2 ? A.H * 0.78 : A.H * 0.22; // show the threat away from where we will strike
      for (let k = 0; k < 8; k++) {
        const y = A.clamp(Q.y + (Math.random() - 0.5) * 90, 60, A.H - 60), x = A.riverX(y) + (tm ? -1 : 1) * (90 + Math.random() * 160);
        if (A.canPlace(tm, x, y) && A.placePoint(tm, x, y, Math.min(c.spare, 14), true, null, 'free')) { Q.step = 1; Q.t1 = G.time; return c.did('feint'); }
      }
      if (G.time - Q.at > 12) Q.step = 1, Q.t1 = G.time - 8; // no room to show it: strike anyway
    } else if (Q.step === 1 && G.time - Q.t1 > 7) {
      // the blow: deep on the far bank, on the king's other side, where the rival's hold is thin
      const away = Q.y > A.H / 2 ? -1 : 1;
      for (let k = 0; k < 16; k++) {
        const a = Math.random() * Math.PI * 2, r = 200 + Math.random() * 140, x = EK.x + Math.cos(a) * r, yy = EK.y + Math.abs(Math.sin(a)) * r * away;
        if (A.sideOf(x, yy) === tm || !A.canPlace(tm, x, yy)) continue;
        if (A.placePoint(tm, x, yy, Math.min(c.spare, 22), true, null, 'free')) { Q.step = 2; note(tm, 'feint'); return c.did('strike'); }
      }
    }
  }
  return false;
}

// 돌쇠's axe: his hand is slow, and from the ninetieth second he used to sit on a full purse with half the rival's army while the
// game ran away from him. What has piled up now falls at once, in three seals, on the king's thinnest side.
function mindBlow(tm, c) {
  const G = A.G, S = G.mind.st[tm], sp = spec(tm), sd = G.sides[tm];
  if (!S.blow) {
    if (G.time < sp.at || G.time - (S.blowAt || 0) < sp.blow.every || sd.ki < sp.blow.ki * (G.timeLeft < 45 ? 0.6 : 1)) return false;
    const at = kingSpot(tm, G.sides[1 - tm].king, c.foes); if (!at) { S.blowAt = G.time - sp.blow.every + 3; return false; }
    S.blow = { ...at, left: 3, t: G.time };
  }
  const Q = S.blow, a = Math.random() * 6.28, n = Math.min(c.canN, 22, Math.floor(sd.ki / 1.5));
  if (Q.left <= 0 || G.time - Q.t > 9 || n < 8) { S.blow = null; S.blowAt = G.time; return false; }
  for (let k = 0; k < 12; k++) {
    const r = Q.left === 3 ? k * 4 : 45 + k * 6, x = Q.x + Math.cos(a + k * 0.7) * r, y = Q.y + Math.sin(a + k * 0.7) * r;
    if (!A.canPlace(tm, x, y) || !A.placePoint(tm, x, y, n, true, null, 'free')) continue;
    G.squads[G.squads.length - 1].force = 'king';
    Q.left--; G.ai[tm].next = 1.05; return c.did('blow'); // the next one falls as soon as the hand is free
  }
  Q.left--; return false;
}
// the side of the king with the fewest defenders, just outside the ring where no seal may fall
function kingSpot(tm, EK, foes) {
  let best = null, bs = 1e9;
  for (let k = 0; k < 24; k++) {
    const a = k / 24 * 6.283, x = EK.x + Math.cos(a) * 310, y = EK.y + Math.sin(a) * 310; if (!A.canPlace(tm, x, y)) continue;
    let n = Math.random() * 3; for (const s of foes) if (A.dist(s.x, s.y, x, y) < 130) n++; if (n < bs) { bs = n; best = { x, y }; }
  }
  return best;
}

// 국수's way of playing: every five seconds he weighs the board as it stands and goes where it is thin. The rival's king is thinly
// held: press it. His soldiers are far from home: cut them off and strike what they left empty. He sits tight, or ground lies
// open: take it. The way he is on weighs a little more, so he changes with the board and not with every breath
function mindFlow(tm, c) {
  const G = A.G, M = G.mind, S = M.st[tm], EK = G.sides[1 - tm].king, foes = c.foes, mine = c.mine; if (foes.length < 12 || mine.length < 12) return;
  let def = 0, home = 0, out = 0, reach = 0;
  for (const s of foes) { const d = A.dist(s.x, s.y, EK.x, EK.y); if (d < 200) def++; if (d < 260) home++; if (A.sideOf(s.x, s.y) === tm) out++; }
  for (const s of mine) if (s.mode !== 'guard' && A.sideOf(s.x, s.y) !== tm) reach++;
  let open = 0; for (let i = 0; i < G.settled.length; i++) if (G.settled[i] !== 0 && G.settled[i] !== 1) open++; open /= G.settled.length;
  const lead = A.clamp((G.score[tm] - G.score[1 - tm]) / 150, -1, 1), late = G.timeLeft < 70 ? 1 : 0.4;
  const N = foes.length;
  const v = { press: 1.05 - def / N * 3.2 + Math.min(0.2, reach / 300) - lead * 0.3 * late, spread: 0.35 + home / N * 0.8 + (open - 0.55) * 0.6, sever: 0.1 + out / N * 2 + lead * 0.15 * late };
  const P = M.plan[tm], now = P && v[P.kind] !== undefined ? P.kind : null; if (now) v[now] += 0.12;
  const k = Object.keys(v).sort((a, b) => v[b] - v[a])[0]; S.flow = v;
  setPlan(tm, k, 12, 'flow-' + k);
  if (!M.said[tm].sig && k === 'sever') { M.said[tm].sig = true; say(tm, 'plan'); } // "I shall gather in those who have come far"
  else if (now && k !== now && !M.said[tm].read && G.time > 45) { M.said[tm].read = true; say(tm, 'read'); }
}

// after the game: remember the player's habits (games against the computer only), and pick the rival's review lines
export function mindEnd() {
  const G = A.G; if (!G || !G.mind || A.AUTOPLAY || G.mode !== 'ai' || G.scen) return;
  const h = G.mind.habit[0]; if (h.n < 4) return;
  const mem = loadMem() || { n: 0, home: 0, cross: 0, press: 0, wall: 0 }, k = 1 / Math.min(mem.n + 1, 5);
  for (const f of ['home', 'cross', 'press', 'wall']) mem[f] += (h[f] - mem[f]) * k;
  mem.n++; putJSON('sudam.mind', mem);
}
function loadMem() { try { const m = JSON.parse(localStorage.getItem('sudam.mind') || 'null'); return m && m.n ? m : null; } catch (e) { return null; } }
// the rival's own account of the game: up to three of its decisions, most telling first
export function mindReview(tm) {
  const G = A.G; if (!G || !G.mind) return [];
  const rank = (k) => k.startsWith('read-') || k.startsWith('remember-') ? 0 : k === 'pincer' ? 1 : k === 'feint' ? 2 : k === 'last' ? 3 : 4;
  const seen = new Set(), out = [], log = G.mind.log[tm], struck = log.some((e) => e.key === 'feint');
  for (const e of log.filter((e) => !(struck && e.key === 'plan-feint')).slice().sort((a, b) => rank(a.key) - rank(b.key) || a.t - b.t)) {
    const base = e.key.replace(/^again-/, 'plan-'); if (seen.has(base)) continue; seen.add(base); out.push(Object.assign({}, e, { key: base === 'pincer' && !e.def ? 'pincer0' : base }));
    if (out.length >= 3) break;
  }
  return out.sort((a, b) => a.t - b.t);
}
