import { t } from './i18n.js';
// SUDAM 익히기 (learn): eight short steps in the spirit of a Go primer. Each step teaches one gesture and then puts it
// to work in a small situation (two bands to capture, two eyes to make, a ford to hold), so the gestures and the plans behind
// them are learned together. The first four steps have no clock; the last one is a real game with a coach.
// Each step sets up the board, shows ink guide marks (where to press, which line to draw, when to flick or tap twice),
// and is judged by check() every frame and timeout() when time runs out. guide(A) returns the current mark:
//   { kind: 'press' | 'flick' | 'path' | 'tap2' | 'note', at: {x, y}, pts: [[x, y], ...], text: 'g1' }
// text is a key; the Korean lives here (g1, g2, ...) and translations in src/lang as sc.<id>.g1 and so on.
// A.stats counts what the player has done: dark, pale and line seals, commands (cmd) and double taps (dtap).

const arc = (cx, cy, r, a0, a1, n) => { const out = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return out; };

export const SCENARIOS = [
  // the first game: a real three-minute game against 동이 as he plays in 혼자서, with 박 훈장 at the player's side.
  // Each new gesture is taught the first time the game calls for it (the board slows until the player has made it,
  // and is skipped with a word if the player already knows it); after that he only puts in a word when the board
  // asks for one: the king pressed, the rival ahead, ki left unused, a hand resting.
  {
    id: 'first-game', title: '첫 대국', tag: '대국', coach: true, opp: 'dongi', map: 'river-bend', time: 180, dead: true, seed: 1900, ki: null,
    goal: '3분 뒤 집과 포로로 앞서기',
    tip: '처음 1분은 강과 가장자리에 기대어 집을 넓히고, 상대가 왕에게 다가오면 왕 곁에 진한 낙관을 찍으세요.',
    setup(A) { const S = A.state; S.done = {}; S.cool = 6; S.once = {}; S.g = null; const K = A.G.sides[0].king; S.dir = A.riverX(K.y) > K.x ? 1 : -1; },
    tick(A) {
      const S = A.state, G = A.G, st = A.stats, sd = G.sides[0], K = sd.king, t = A.t;
      const begin = (name, key, known) => {
        if (known) { S.done[name] = 1; if (!S.once.known) { S.once.known = 1; A.say('tut.known'); } return; }
        S.cur = name; S.real = performance.now(); A.say(key, { sticky: true }); A.slow(true);
      };
      const finish = (okKey) => { S.done[S.cur] = 1; S.cur = null; S.g = null; A.slow(false); if (okKey) A.say(okKey, { again: true }); else A.hush(); S.cool = t + 5; };
      // a lesson in progress: its pointer, and its end when the gesture is made (or after a while, so nobody is stuck)
      if (S.cur) {
        const gave = performance.now() - S.real > 16000;
        if (S.cur === 'seal') {
          if (!S.p1 || !A.can(S.p1)) S.p1 = A.near(K.x + S.dir * 110, K.y - 20);
          S.g = { kind: 'press', at: S.p1 }; if (st.dark > 0 || gave) finish(st.dark > 0 ? 'tut.seal_ok' : null);
        } else if (S.cur === 'line') {
          if ((!A.drawable(S.wall)) && t - (S.wt || -9) > 0.4) { S.wt = t; S.wall = A.bestWall(A.riverArcs(0.15, 0.85).concat(A.edgeArcs())); }
          S.g = S.wall ? { kind: 'path', pts: S.wall } : null; if (st.line > 0 || gave) finish(st.line > 0 ? 'tut.line_ok' : null);
        } else if (S.cur === 'pale') {
          if (!S.p2 || !A.can(S.p2)) S.p2 = A.near(K.x + S.dir * 160, K.y + 40);
          S.g = { kind: 'flick', at: S.p2 }; if (st.pale > 0 || gave) finish();
        } else if (S.cur === 'cmd') {
          if (t - (S.ct || -9) > 1.5 && (!S.cmdAt || A.can(S.cmdAt))) { S.ct = t; S.cmdAt = A.cmdSpot(K.x + S.dir * 420, K.y, 8) || S.cmdAt; }
          S.g = S.cmdAt && !A.can(S.cmdAt) ? { kind: 'press', at: S.cmdAt } : null;
          if (st.cmd > 0) { S.done.cmd = 1; S.cur = 'dtap'; S.real = performance.now(); A.say('tut.dtap', { sticky: true, again: true }); }
          else if (gave) finish();
        } else if (S.cur === 'dtap') {
          S.g = S.cmdAt ? { kind: 'tap2', at: S.cmdAt } : null; if (st.dtap > 0 || gave) finish(st.dtap > 0 ? 'tut.dtap_ok' : null);
        }
        return;
      }
      if (S.g && S.gUntil && t > S.gUntil) S.g = null;
      // the next gesture, when the game calls for it
      if (!S.done.seal && t >= 1) return begin('seal', 'tut.open', st.dark > 0);
      if (S.done.seal && !S.done.line && (st.dark >= 2 || t >= 18)) return begin('line', 'tut.line', st.line > 0);
      if (S.done.line && !S.inv && t >= 45) {
        // a band of 동이's walks into our land: ringed by a line, it is taken whole
        // it stops a little in front of our king, between him and the river: close enough to home that our lines may be drawn around it
        let c = null; for (const [dx, dy] of [[150, 30], [150, -30], [130, 70], [130, -70], [170, 0]]) { const q = { x: K.x + S.dir * dx, y: K.y + dy }; if (A.can(q)) { c = q; break; } }
        if (!c) c = A.near(K.x + S.dir * 150, K.y);
        A.group(1, c.x, c.y, 6, 'wall', 'inv');
        // our soldiers nearby have already closed in on every side but the one facing our king
        const back = S.dir > 0 ? Math.PI : 0; S.back = back; A.ring(0, c.x, c.y, 64, back + 0.3 * Math.PI, back + 1.7 * Math.PI, 13); S.inv = { c, t, n0: A.G.prisoners[0] }; A.say('tut.invade'); S.cool = t + 4;
      }
      if (S.inv && !S.inv.over) {
        const left = A.tagged('inv');
        if (left === 0) { S.inv.over = true; S.g = null; if (A.G.prisoners[0] > S.inv.n0) A.say('tut.capture_ok', { again: true }); }
        else if (t - S.inv.t > 40) { S.inv.over = true; S.g = null; }
        else if (!S.cur) {
          if (!A.drawable(S.ring) && t - (S.rt || -9) > 0.6) {
            S.rt = t; let x = 0, y = 0, n = 0; for (const s of G.soldiers) if (s.tag === 'inv') { x += s.x; y += s.y; n++; }
            // a half ring on our side of the band, its ends on the river bank; the points that fall in the water are trimmed
            S.ring = null; const trim = (p) => { while (p.length && !A.lineOK(p[0][0], p[0][1])) p.shift(); while (p.length && !A.lineOK(p[p.length - 1][0], p[p.length - 1][1])) p.pop(); return p; };
            if (n) for (const r of [70, 76, 64, 82]) for (const sp of [0.36, 0.42, 0.3]) { const p = trim(A.arc(x / n, y / n, r, S.back - sp * Math.PI, S.back + sp * Math.PI, 8)); if (p.length >= 4 && A.drawable(p)) { S.ring = p; break; } if (S.ring) break; }
          }
          S.g = S.ring ? { kind: 'path', pts: S.ring } : null; S.gUntil = 0;
          return;
        }
      }
      let mine = 0; for (const s of G.soldiers) if (s.team === 0) mine++;
      if (!S.done.pale && t >= 85 && (mine >= 35 || t >= 105)) return begin('pale', 'tut.pale', st.pale > 0);
      if (S.done.pale && !S.done.cmd && t >= 112 && t - (S.cmdTry || -9) > 2) {
        // gathering needs enemy-held ground with some of our soldiers near it: looked for every two seconds until it exists
        S.cmdTry = t; if (st.cmd > 0) { S.done.cmd = S.done.dtap = 1; return; } S.cmdAt = A.cmdSpot(K.x + S.dir * 420, K.y, 8); if (S.cmdAt) return begin('cmd', 'tut.cmd', false);
      }
      // the coach: one word at a time, only when the board asks for it
      if (G.timeLeft <= 30 && !S.once.last) { S.once.last = 1; A.say('tut.h_last'); S.cool = t + 8; return; }
      if (t < S.cool) return;
      let fx = 0, fy = 0, fn = 0; for (const s of G.soldiers) if (s.team === 1 && Math.hypot(s.x - K.x, s.y - K.y) < 260) { fx += s.x; fy += s.y; fn++; }
      if (fn >= 5 && sd.ki >= 20) { const d = Math.hypot(fx / fn - K.x, fy / fn - K.y) || 1; S.g = { kind: 'press', at: A.near(K.x + (fx / fn - K.x) / d * 70, K.y + (fy / fn - K.y) / d * 70) }; S.gUntil = t + 6; A.say('tut.h_king', { again: true }); S.cool = t + 16; return; }
      const sc = G.score;
      if (t > 35 && sc[0] < sc[1] - 50 && sd.ki >= 40) { const w = A.bestWall(A.riverArcs(0.1, 0.9).concat(A.edgeArcs())); if (w) { S.g = { kind: 'path', pts: w }; S.gUntil = t + 7; } A.say('tut.h_behind', { again: true }); S.cool = t + 24; return; }
      if (t > 25 && t - A.lastAct() > 16) { A.say('tut.h_idle', { again: true }); S.cool = t + 28; return; }
      if (t > 25 && sd.ki >= A.KI_MAX - 1) { A.say('tut.h_ki', { again: true }); S.cool = t + 28; return; }
      if (!S.once.ahead && sc[0] - sc[1] > 150) { S.once.ahead = 1; A.say('tut.h_ahead'); S.cool = t + 20; }
    },
    guide: (A) => A.state.g || null,
    progress: (A) => t('scp.score', { a: A.G.score[0], b: A.G.score[1] }),
    check: () => null,
    timeout: (A) => A.G.score[0] > A.G.score[1] ? 'win' : 'lose',
    stars: (A) => A.G.sides[1].king.hp <= 0 || A.G.score[0] - A.G.score[1] >= 150 ? 3 : A.G.score[0] - A.G.score[1] >= 50 ? 2 : 1,
    starRule: '150점 차 이상 ★★★, 50점 차 이상 ★★'
  },
  // 묘수풀이: seven small battle problems. The board waits while the player studies it and starts with the first touch;
  // ki is fixed and moves (seals and lines) are counted, so the obvious play falls short and the key move has to be found.
  // 박 훈장 sets each one and gives a hint on request (then the best mark is two stars).
  {
    id: 'pz-dyke', pz: 'dyke', puzzle: true, title: '터진 둑', tag: '잡기', goal: '한 수로 적 무리 잡기', moves: 1, time: 30, map: 'river-bend', homeR: 9999, noRegen: true, ki: [26, 0], seed: 2001,
    setup(A) {
      const S = A.state, K = A.G.sides[0].king; S.dir = A.riverX(K.y) > K.x ? 1 : -1; S.back = S.dir > 0 ? Math.PI : 0;
      const c = A.near(K.x + S.dir * 170, K.y - 10); S.c = c;
      A.group(1, c.x, c.y, 10, 'wall', 'b');
      // our soldiers hold the far side and the middle of the near side: two gaps are left, one on each side of the middle
      A.ring(0, c.x, c.y, 64, S.back + 0.45 * Math.PI, S.back + 1.55 * Math.PI, 12, 'wall');
      A.ring(0, c.x, c.y, 64, S.back - 0.08 * Math.PI, S.back + 0.08 * Math.PI, 3, 'wall');
    },
    tick(A) { pzTick(A); },
    guide(A) {
      const S = A.state; if (!A.drawable(S.path)) { S.path = null; for (const r of [74, 80, 86, 68]) { const p = A.arc(S.c.x, S.c.y, r, S.back - 0.56 * Math.PI, S.back + 0.56 * Math.PI, 12); if (A.drawable(p)) { S.path = p; break; } } }
      return S.path ? { kind: 'path', pts: S.path } : null;
    },
    progress: (A) => t('scp.moves', { n: 1 - A.moves() }),
    check: (A) => A.tagged('b') === 0 ? 'win' : pzStall(A),
    timeout: () => 'lose',
    stars: (A) => A.G.hinted ? 2 : 3
  },
  {
    id: 'pz-river', pz: 'river', puzzle: true, title: '강가로 몰기', tag: '잡기', goal: '기 24로 강가의 무리 잡기', moves: 1, time: 30, map: 'river-bend', homeR: 9999, noRegen: true, ki: [24, 0], seed: 2002,
    setup(A) {
      const S = A.state, K = A.G.sides[0].king; S.dir = A.riverX(K.y) > K.x ? 1 : -1; S.toward = S.dir > 0 ? 0 : Math.PI;
      // a band standing with its back to the river on our bank, away from the bridges and the ford
      let c = null, best = 1e9; const avoid = A.crossings();
      for (let y = 120; y < A.H - 120; y += 12) {
        const x = A.riverX(y) - S.dir * (A.riverHalf + 26); if (!A.can({ x, y })) continue; if (avoid.some((b) => Math.abs(b - y) < 110)) continue;
        const d = Math.abs(y - A.H * 0.4); if (d < best) { best = d; c = { x, y }; }
      }
      S.c = c || A.near(A.riverX(K.y) - S.dir * 60, K.y);
      A.group(1, S.c.x, S.c.y, 10, 'wall', 'b');
    },
    tick(A) { pzTick(A); },
    guide(A) {
      const S = A.state, trim = (p) => { while (p.length && !A.lineOK(p[0][0], p[0][1])) p.shift(); while (p.length && !A.lineOK(p[p.length - 1][0], p[p.length - 1][1])) p.pop(); return p; };
      if (!A.drawable(S.path)) { S.path = null; for (const r of [76, 82, 88, 70]) { const p = trim(A.arc(S.c.x, S.c.y, r, S.toward + 0.28 * Math.PI, S.toward + 1.72 * Math.PI, 16)); if (p.length >= 8 && A.drawable(p)) { S.path = p; break; } } }
      return S.path ? { kind: 'path', pts: S.path } : null;
    },
    progress: (A) => t('scp.moves', { n: 1 - A.moves() }),
    check: (A) => A.tagged('b') === 0 ? 'win' : pzStall(A),
    timeout: () => 'lose',
    stars: (A) => A.G.hinted ? 2 : 3
  },
  {
    id: 'pz-eye', pz: 'eye', puzzle: true, title: '급소', tag: '살리기', goal: '갇힌 무리 살리기', moves: 1, time: 26, map: 'river-bend', homeR: 9999, noRegen: true, ki: [40, 0], seed: 2003,
    setup(A) {
      const S = A.state, c = A.openGround(0.64, 0.5, 120, 1); S.c = c;
      A.ring(0, c.x, c.y, 22, 0, Math.PI * 2, 6, 'wall', 'core'); A.ring(0, c.x, c.y, 46, 0, Math.PI * 2 * 11 / 12, 12, 'wall', 'core');
      A.ring(1, c.x, c.y, 100, -0.1 * Math.PI, 1.3 * Math.PI, 26);
      A.settle();
      const cands = [];
      for (let a = 1.35; a <= 1.95; a += 0.1) for (const d of [58, 66, 74]) for (const r of [20, 24, 28]) cands.push(A.arc(c.x + Math.cos(a * Math.PI) * d, c.y + Math.sin(a * Math.PI) * d, r, 0, Math.PI * 2, 12));
      S.cands = cands;
    },
    tick(A) {
      pzTick(A); const S = A.state;
      // six seconds after the first touch the rival closes the open side
      if (A.t >= 6 && !S.closed) { S.closed = true; A.ring(1, S.c.x, S.c.y, 104, 1.3 * Math.PI, 1.95 * Math.PI, 10); }
    },
    guide(A) { const S = A.state; if (!A.drawable(S.path) && A.t - (S.pt || -9) > 0.5) { S.pt = A.t; S.path = A.bestWall(S.cands, 1); } return S.path ? { kind: 'path', pts: S.path } : null; },
    progress: (A) => t('scp.alive', { n: A.tagged('core'), b: 10 }),
    check: (A) => A.tagged('core') < 10 ? 'lose' : A.t >= 22 ? 'win' : null,
    timeout: (A) => A.tagged('core') >= 10 ? 'win' : 'lose',
    stars: (A) => A.G.hinted ? 2 : 3
  },
  {
    id: 'pz-ford', pz: 'ford', puzzle: true, title: '다리목', tag: '수비', goal: '40초 동안 왕 기력 50 지키기', moves: 2, time: 40, map: 'river-bend', homeR: 9999, noRegen: true, ki: [56, 0], seed: 2004,
    setup(A) {
      const S = A.state, K = A.G.sides[0].king; S.dir = A.riverX(K.y) > K.x ? 1 : -1;
      // the army stands across from the upper bridge: it will cross there, not at the ford straight ahead of the king
      const by = A.crossings().slice().sort((a, b) => a - b)[0]; S.by = by;
      const g = A.spot((A.riverX(by) + S.dir * 160) / A.W, (by + 30) / A.H); A.group(1, g.x, g.y, 26, 'charge');
      A.ring(0, K.x, K.y, 45, 0, Math.PI * 2, 6, 'guard');
    },
    tick(A) { pzTick(A); },
    guide(A) {
      const S = A.state, K = A.G.sides[0].king;
      if (A.moves() === 0) {
        const trim = (p) => { while (p.length && !A.lineOK(p[0][0], p[0][1])) p.shift(); while (p.length && !A.lineOK(p[p.length - 1][0], p[p.length - 1][1])) p.pop(); return p; };
        if (!A.drawable(S.path)) { S.path = null; for (const off of [14, 24]) for (const r of [60, 70, 52]) { const y = S.by, a0 = S.dir > 0 ? 0.5 * Math.PI : -0.5 * Math.PI; const p = trim(A.arc(A.riverX(y) - S.dir * (A.riverHalf + off), y, r, a0, a0 + Math.PI, 12)); if (p.length >= 7 && A.drawable(p)) { S.path = p; break; } if (S.path) break; } }
        return S.path ? { kind: 'path', pts: S.path } : null;
      }
      if (!S.p || !A.can(S.p)) S.p = A.near(K.x + S.dir * 60, K.y - 50);
      return { kind: 'press', at: S.p };
    },
    progress: (A) => t('scp.hp', { n: Math.ceil(A.G.sides[0].king.hp) }),
    check: (A) => A.G.sides[0].king.hp < 50 ? 'lose' : null,
    timeout: (A) => A.G.sides[0].king.hp >= 50 ? 'win' : 'lose',
    stars: (A) => A.G.hinted ? 2 : 3
  },
  {
    id: 'pz-empty', pz: 'empty', puzzle: true, title: '빈 땅 먼저', tag: '집', goal: '가운데 빈 땅을 내 집으로', moves: 1, time: 20, map: 'river-bend', homeR: 9999, noRegen: true, ki: [26, 0], seed: 2005,
    setup(A) {
      const S = A.state, K = A.G.sides[0].king; S.dir = A.riverX(K.y) > K.x ? 1 : -1; S.mouth = S.dir > 0 ? 0 : Math.PI;
      const c = A.openGround((K.x + S.dir * 300) / A.W, K.y / A.H, 120, 0); S.c = c;
      // our soldiers already wall the ground on three sides; the mouth faces the river and 동이 is on his way to it
      A.ring(0, c.x, c.y, 112, S.mouth + 0.26 * Math.PI, S.mouth + 1.74 * Math.PI, 26, 'wall');
    },
    tick(A) {
      pzTick(A); const S = A.state;
      if (A.t >= 7 && !S.came) {
        S.came = true; let ours = 0; for (const s of A.G.soldiers) if (s.team === 0 && Math.hypot(s.x - (S.c.x + Math.cos(S.mouth) * 112), s.y - (S.c.y + Math.sin(S.mouth) * 112)) < 40) ours++;
        if (ours < 2) A.ring(1, S.c.x, S.c.y, 112, S.mouth - 0.22 * Math.PI, S.mouth + 0.22 * Math.PI, 6, 'wall');
      }
      if (A.moves() > 0 && S.mt !== undefined && A.t - S.mt > 3 && A.landIn(S.c.x, S.c.y, 85, 0) >= 0.6) S.won = true;
    },
    guide(A) {
      const S = A.state; if (!A.drawable(S.path)) { S.path = null; for (const r of [112, 104, 120]) { const p = A.arc(S.c.x, S.c.y, r, S.mouth - 0.3 * Math.PI, S.mouth + 0.3 * Math.PI, 8); if (A.drawable(p)) { S.path = p; break; } } }
      return S.path ? { kind: 'path', pts: S.path } : null;
    },
    progress: (A) => t('scp.moves', { n: 1 - A.moves() }),
    check: (A) => A.state.won ? 'win' : pzStall(A, 12),
    timeout: () => 'lose',
    stars: (A) => A.G.hinted ? 2 : 3
  },
  {
    id: 'pz-neck', pz: 'neck', puzzle: true, title: '왕 목덜미', tag: '공격', goal: '40초 안에 상대 왕 무너뜨리기', moves: 99, time: 40, map: 'river-bend', homeR: 9999, noRegen: true, ki: [0, 0], seed: 2006,
    setup(A) {
      const S = A.state, E = A.G.sides[1].king; S.dir = E.x > A.G.sides[0].king.x ? 1 : -1;
      A.ring(1, E.x, E.y, 45, 0, Math.PI * 2, 8, 'guard');
      A.ring(1, E.x, E.y, 120, 0.3 * Math.PI, 1.0 * Math.PI, 10); A.ring(1, E.x, E.y, 120, 1.2 * Math.PI, 1.9 * Math.PI, 10);
      // our army already stands on the far bank, short of the castle
      const c = A.spot((E.x - S.dir * 300) / A.W, E.y / A.H); A.group(0, c.x, c.y, 54, 'hold'); S.c = c;
      const m = A.G.sides[0].king; A.ring(0, m.x, m.y, 45, 0, Math.PI * 2, 10, 'guard');
      A.settle();
    },
    tick(A) { pzTick(A); },
    guide(A) {
      const S = A.state, E = A.G.sides[1].king;
      if (A.t - (S.gt || -9) > 1.5) { S.gt = A.t; S.g1 = A.cmdSpot(E.x - S.dir * 150, E.y - 110, 10); S.g2 = A.cmdSpot(E.x - S.dir * 150, E.y + 110, 10); }
      const k = A.stats.dtap, g = k === 0 ? S.g1 : S.g2; if (!g) return null;
      return A.stats.cmd > k ? { kind: 'tap2', at: g } : { kind: 'press', at: g };
    },
    progress: (A) => t('scp.ehp', { n: Math.ceil(A.G.sides[1].king.hp) }),
    check: () => null,
    timeout: () => 'lose',
    stars: (A) => A.G.hinted ? 2 : 3
  },
  {
    id: 'pz-counter', pz: 'counter', puzzle: true, title: '역습', tag: '반격', goal: '내 왕보다 먼저 상대 왕 무너뜨리기', moves: 99, time: 60, map: 'river-bend', homeR: 9999, noRegen: true, ki: [0, 0], seed: 2007,
    setup(A) {
      const S = A.state, K = A.G.sides[0].king, E = A.G.sides[1].king; S.dir = E.x > K.x ? 1 : -1;
      // 동이's army is already over the river and marching on our king; his own king has only a few guards
      const g = A.spot((A.riverX(K.y) - S.dir * 150) / A.W, (K.y + 40) / A.H); A.group(1, g.x, g.y, 34, 'charge');
      A.ring(1, E.x, E.y, 45, 0, Math.PI * 2, 5, 'guard');
      A.ring(0, K.x, K.y, 45, 0, Math.PI * 2, 6, 'guard');
      const c = A.spot((E.x - S.dir * 260) / A.W, (E.y - 60) / A.H); A.group(0, c.x, c.y, 46, 'hold'); S.c = c;
      A.settle();
    },
    tick(A) { pzTick(A); },
    guide(A) {
      const S = A.state, E = A.G.sides[1].king;
      if (A.t - (S.gt || -9) > 1.5) { S.gt = A.t; S.g = A.cmdSpot(E.x - S.dir * 140, E.y, 10) || S.g; }
      if (!S.g) return null; return A.stats.cmd > 0 && A.stats.dtap === 0 ? { kind: 'tap2', at: S.g } : A.stats.dtap > 0 ? null : { kind: 'press', at: S.g };
    },
    progress: (A) => t('scp.ehp', { n: Math.ceil(A.G.sides[1].king.hp) }),
    check: () => null,
    timeout: () => 'lose',
    stars: (A) => A.G.hinted ? 2 : 3
  }
];
// shared by the puzzles: note the time of each move, and give up on a problem a few seconds after the last move
// has been played without solving it (so a miss ends quickly and the player can try again)
function pzTick(A) { const S = A.state; if (A.moves() !== S.mn) { S.mn = A.moves(); S.mt = A.t; } }
function pzStall(A, wait) { const S = A.state; return A.moves() >= (A.G.scen.moves || 1) && A.G.holds.size === 0 && S.mt !== undefined && A.t - S.mt > (wait || 9) ? 'lose' : null; }
