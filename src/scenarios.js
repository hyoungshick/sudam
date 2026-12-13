import { t } from './i18n.js';
// SUDAM 익히기 (learn): five days at the mountain school. The first day is a real game against 동이 with 박 훈장 at the
// player's side, where every gesture is taught as the game calls for it. The four days after it are one problem each
// (take a band, save a band, hold the king, strike back), and each opens with a short scene (day, scene) so the days
// read as one story: 동이 comes back for more, 돌쇠 the woodcutter sits down in his place, and the school lets the player go.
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
    id: 'first-game', day: '첫째 날', title: '첫 대국', tag: '대국', coach: true, opp: 'dongi', map: 'lesson', time: 180, dead: true, seed: 1900, ki: [90, 40],
    goal: '3분 뒤 집과 포로로 앞서기',
    tip: '처음 1분은 강과 가장자리에 기대어 집을 넓히고, 상대가 왕에게 다가오면 왕 곁에 진한 낙관을 찍으세요.',
    // the opening is gentle: each new gesture stops the board until the player touches it, the spot to use is marked, and
    // 동이 only builds on his own side (calm) until the player has two seals and a line; then he comes at the player.
    setup(A) { const S = A.state; S.done = {}; S.cool = 6; S.once = {}; S.hints = {}; S.g = null; const K = A.G.sides[0].king; S.dir = A.riverX(K.y) > K.x ? 1 : -1; A.calm(true); },
    tick(A) {
      const S = A.state, G = A.G, st = A.stats, sd = G.sides[0], K = sd.king, t = A.t;
      const begin = (name, key, known) => {
        if (known) { S.done[name] = 1; if (!S.once.known) { S.once.known = 1; A.say('tut.known'); } return; }
        S.cur = name; S.real = performance.now(); A.say(key, { sticky: true, again: true }); A.slow(true); A.pause(); aim();
      };
      // the best open ground for a seal near our king, on the river side, away from the spots already used
      const sealSpot = (avoid, far) => { const x0 = K.x + S.dir * (far ? 170 : 50), x1 = K.x + S.dir * (far ? 420 : 280), b = A.bestSeal({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: K.y - 170, y1: K.y + 170 }, 16, avoid); return b || A.near(K.x + S.dir * (far ? 260 : 120), K.y); };
      // where a moved band should go: over the river and close enough to 동이's king for a charge to reach it
      const moveTo = () => { const E = G.sides[1].king; return A.spot((E.x - S.dir * 440) / A.W, (E.y + (S.mf.y - E.y) * 0.4) / A.H); };
      const aim = () => {
        if (S.cur === 'seal') { if (!S.p1 || !A.can(S.p1)) S.p1 = sealSpot([]); S.g = { kind: 'press', at: S.p1, area: 70 }; }
        else if (S.cur === 'seal2') { if (!S.p2s || !A.can(S.p2s)) S.p2s = sealSpot([S.p1], true); S.g = { kind: 'press', at: S.p2s, area: 70 }; }
        else if (S.cur === 'line') { if ((!A.drawable(S.wall)) && t - (S.wt || -9) > 0.4) { S.wt = t; S.wall = A.bestWall(A.riverArcs(0.15, 0.85)) || A.bestWall(A.riverArcs(0.15, 0.85).concat(A.edgeArcs())); } S.g = S.wall ? { kind: 'path', pts: S.wall } : null; }
        else if (S.cur === 'pale') { if (!S.p2 || !A.can(S.p2)) S.p2 = sealSpot([S.p1, S.p2s], true); S.g = { kind: 'flick', at: S.p2 }; }
        else if (S.cur === 'guard') { const f = foesNear(); if (f.n) { const d = Math.hypot(f.x - K.x, f.y - K.y) || 1; S.gp = A.near(K.x + (f.x - K.x) / d * 70, K.y + (f.y - K.y) / d * 70); } S.g = S.gp ? { kind: 'press', at: S.gp } : null; }
        else if (S.cur === 'move') {
          // a band of ours near the river, and a spot over the river to lead it to (looked for again while no move is under way)
          if (!G.cmds[0] && t - (S.ct || -9) > 1.5) { S.ct = t; S.mf = A.moveSpot(K.x + S.dir * 320, K.y, 8) || S.mf; if (S.mf) S.mt = moveTo(); }
          S.g = S.mf && !G.cmds[0] && !S.moved ? { kind: 'move', at: S.mf, to: S.mt } : null;
        } else if (S.cur === 'charge') { const E = G.sides[1].king; S.g = { kind: 'tap2', at: { x: E.x, y: E.y } }; }
      };
      // 동이's soldiers close to our king: how many, and where they stand on average
      const foesNear = () => { let x = 0, y = 0, n = 0; for (const s of G.soldiers) if (s.team === 1 && Math.hypot(s.x - K.x, s.y - K.y) < 260) { x += s.x; y += s.y; n++; } return { n, x: n ? x / n : K.x, y: n ? y / n : K.y }; };
      const room = A.room(); // seals and lines need room in the army: with none, nothing asks the player to press
      const finish = (okKey) => { S.done[S.cur] = 1; S.cur = null; S.g = null; A.slow(false); if (okKey) A.say(okKey, { again: true }); else A.hush(); S.cool = t + 5; };
      // a lesson in progress: its pointer, and its end when the gesture is made (or after a while, so nobody is stuck)
      if (S.cur) {
        const gave = performance.now() - S.real > 24000;
        aim();
        if (S.cur === 'seal') { if (st.dark > 0 || gave) { finish(st.dark > 0 ? 'tut.seal_ok' : null); S.cool = t + (st.dark > 0 ? 5 : 0.5); } }
        else if (S.cur === 'seal2') { if (st.dark > 1 || gave) finish(); }
        else if (S.cur === 'line') { if (st.line > 0 || gave) finish(st.line > 0 ? 'tut.line_ok' : null); }
        else if (S.cur === 'pale') { if (st.pale > 0 || gave) finish(); }
        else if (S.cur === 'guard') { if (st.dark > S.dark0 || gave) { finish(st.dark > S.dark0 ? 'tut.guard_ok' : null); S.cool = t + 15; } } // no reminder of the same thing right after
        else if (S.cur === 'move') {
          // moved, and a band now stands over the river: on to the charge
          // once a band is moved the board runs at full speed while it walks over (a bridge or the ford if need be);
          // if it has not crossed after a while, the mark comes back for another try
          if (st.cmd > S.cmd0 && !G.cmds[0] && !S.moved) { S.moved = performance.now(); S.real = S.moved; A.slow(false); }
          if (S.moved && A.reach(0) >= 5) { S.done.move = 1; S.moved = 0; S.cur = 'charge'; S.real = performance.now(); A.say('tut.charge', { sticky: true, again: true }); A.slow(true); aim(); }
          else if (S.moved && performance.now() - S.moved > 25000) { S.moved = 0; S.cmd0 = st.cmd; S.real = performance.now(); A.slow(true); }
          else if (!S.moved && gave) finish();
        } else if (S.cur === 'charge') { if (st.dtap > 0 || gave) finish(st.dtap > 0 ? 'tut.dtap_ok' : null); }
        return;
      }
      if (S.g && S.gUntil && t > S.gUntil) S.g = null;
      // the next gesture, when the game calls for it
      // first what the game is for (the board runs slowly while he says it), then the first seal
      if (!S.goal) { S.goal = performance.now(); A.say('tut.goal', { sticky: true, again: true }); A.slow(true); return; }
      // he finishes the whole explanation first (or at least a reading time, without sound); a seal made meanwhile moves on
      if (!S.done.seal && ((performance.now() - S.goal > 5000 && !A.speaking()) || st.dark > 0)) return begin('seal', 'tut.open', st.dark > 0);
      if (S.done.seal && !S.done.seal2 && t >= S.cool) return begin('seal2', 'tut.seal2', st.dark > 1);
      if (S.done.seal2 && !S.done.line) return begin('line', 'tut.line', st.line > 0);
      // the opening is over: 동이 wakes up, and a few seconds later a band of his walks in
      if (S.done.line && !S.ready && t >= S.cool) { S.ready = t; A.calm(1); A.say('tut.ready', { again: true }); S.cool = t + 6; return; }
      // 동이 greets the player when he wakes, once 박 훈장 has finished saying he will come
      if (S.ready && !S.once.hello && !A.speaking()) { S.once.hello = 1; A.oppSay('hello'); }
      // his band walks in after his greeting has been heard (or a while later if it could not be)
      if (S.ready && !S.inv && t >= S.ready + 6 && !A.speaking() && ((A.G.oppSaid && A.G.oppSaid.hello) || t >= S.ready + 18)) {
        // a band of 동이's walks into our land: ringed by a line, it is taken whole
        // it stops a little in front of our king, between him and the river: close enough to home that our lines may be drawn around it
        let c = null; for (const [dx, dy] of [[150, 30], [150, -30], [130, 70], [130, -70], [170, 0]]) { const q = { x: K.x + S.dir * dx, y: K.y + dy }; if (A.can(q)) { c = q; break; } }
        if (!c) c = A.near(K.x + S.dir * 150, K.y);
        A.group(1, c.x, c.y, 6, 'wall', 'inv');
        // our soldiers nearby have already closed in on every side but the one facing our king
        const back = S.dir > 0 ? Math.PI : 0; S.back = back; A.ring(0, c.x, c.y, 64, back + 0.3 * Math.PI, back + 1.7 * Math.PI, 13); S.inv = { c, t, lines0: st.line, n0: A.G.prisoners[0], real: performance.now() }; A.say('tut.invade', { sticky: true, again: true }); A.slow(true); S.cool = t + 4;
      }
      if (S.inv && !S.inv.over) {
        const left = A.tagged('inv');
        if (left === 0) { S.inv.over = true; S.g = null; A.slow(false); if (A.G.prisoners[0] > S.inv.n0) A.say('tut.capture_ok', { again: true }); else A.hush(); }
        else if (t - S.inv.t > 40) { S.inv.over = true; S.g = null; A.slow(false); A.hush(); }
        else if (!S.cur) {
          if (st.line > S.inv.lines0) A.slow(false); // the ring is drawn: the band is taken at full speed
          if (!A.drawable(S.ring) && t - (S.rt || -9) > 0.6) {
            S.rt = t; let x = 0, y = 0, n = 0; for (const s of G.soldiers) if (s.tag === 'inv') { x += s.x; y += s.y; n++; }
            // a half ring on our side of the band, its ends on the river bank; the points that fall in the water are trimmed
            S.ring = null; const trim = (p) => { while (p.length && !A.lineOK(p[0][0], p[0][1])) p.shift(); while (p.length && !A.lineOK(p[p.length - 1][0], p[p.length - 1][1])) p.pop(); return p; };
            if (n) for (const r of [70, 76, 64, 82]) for (const sp of [0.36, 0.42, 0.3]) { const p = trim(A.arc(x / n, y / n, r, S.back - sp * Math.PI, S.back + sp * Math.PI, 8)); if (p.length >= 4 && A.drawable(p)) { S.ring = p; break; } if (S.ring) break; }
          }
          S.g = S.ring ? { kind: 'path', pts: S.ring } : null; S.gUntil = 0;
          if (S.ring && !S.inv.paused) { S.inv.paused = 1; A.pause(); } // the board waits, with the ring to draw marked
          return;
        }
      }
      let mine = 0; for (const s of G.soldiers) if (s.team === 0) mine++;
      const F = foesNear();
      // the first time 동이's band comes at our king: why a dark seal is the answer (it stays and holds its ground), shown
      // between the king and the band; the gesture is already known, so only the reason and the spot are new
      if (S.ready && !S.done.guard && F.n >= 4 && room >= 10 && sd.ki >= 20) { S.dark0 = st.dark; S.gp = null; return begin('guard', 'tut.guard', false); }
      // a pale seal when there are soldiers and room to spare: a squad that goes off on its own, so the player's hand is free
      if (!S.done.pale && t >= 60 && (mine >= 35 || t >= 80) && room >= 12 && sd.ki >= 25) return begin('pale', 'tut.pale', st.pale > 0);
      // moving and the charge come when the army is (nearly) full, the moment where pressing makes no more soldiers and the
      // ones already on the board have to be used; failing that, at 110 seconds
      if (!S.done.move && t >= 70 && (room <= 30 || t >= 110) && t - (S.cmdTry || -9) > 2) {
        // a band of ours to move is looked for every two seconds until there is one; a charge already made means both are known
        S.cmdTry = t; if (st.dtap > 0) { S.done.move = S.done.charge = 1; return; }
        S.mf = A.moveSpot(K.x + S.dir * 320, K.y, 8); if (S.mf) { S.cmd0 = st.cmd; S.mt = moveTo(); return begin('move', room <= 30 ? 'tut.move_full' : 'tut.move', false); }
      }
      if (S.ready && t >= 100 && A.G.aiCalm) A.calm(false); // 동이 at his full pace for the last part
      // the coach: one word at a time, only when the board asks for it
      if (G.timeLeft <= 30 && !S.once.last) { S.once.last = 1; A.say('tut.h_last'); S.cool = t + 8; return; }
      // the last half minute is the player's own: no more advice once he has said so
      if (t < S.cool || G.timeLeft <= 30) return;
      // a word only when the board asks for it and the player can act on it; each one a few times at most, so the
      // second half of the game is played rather than taught
      const hint = (k, n) => (S.hints[k] || 0) < n && ((S.hints[k] = (S.hints[k] || 0) + 1), true);
      if (F.n >= 5 && sd.ki >= 20 && room >= 8 && hint('king', 2)) { const d = Math.hypot(F.x - K.x, F.y - K.y) || 1; S.g = { kind: 'press', at: A.near(K.x + (F.x - K.x) / d * 70, K.y + (F.y - K.y) / d * 70) }; S.gUntil = t + 6; A.say('tut.h_king', { again: true }); S.cool = t + 16; return; }
      const sc = G.score;
      if (t > 35 && sc[0] < sc[1] - 50 && sd.ki >= 40 && room >= 12 && hint('behind', 2)) { const w = A.bestWall(A.riverArcs(0.1, 0.9).concat(A.edgeArcs())); if (w) { S.g = { kind: 'path', pts: w }; S.gUntil = t + 7; } A.say('tut.h_behind', { again: true }); S.cool = t + 24; return; }
      // idle hands, or ki piling up: with room in the army, spend it; with the army full, use the soldiers on the board
      const idle = t > 25 && t - A.lastAct() > 16, kiFull = t > 25 && sd.ki >= A.KI_MAX - 1;
      if ((idle || kiFull) && room < 8) { if (S.done.move && hint('full', 1)) { A.say('tut.h_full2', { again: true }); S.cool = t + 28; } return; }
      if (idle && hint('idle', 1)) { A.say('tut.h_idle', { again: true }); S.cool = t + 28; return; }
      if (kiFull && room >= 15 && hint('ki', 1)) { A.say('tut.h_ki', { again: true }); S.cool = t + 28; return; }
      if (!S.once.ahead && sc[0] - sc[1] > 150) { S.once.ahead = 1; A.say('tut.h_ahead'); S.cool = t + 20; }
    },
    guide: (A) => A.state.g || null,
    check: () => null,
    timeout: (A) => A.G.score[0] > A.G.score[1] ? 'win' : 'lose',
    stars: (A) => A.G.sides[1].king.hp <= 0 || A.G.score[0] - A.G.score[1] >= 150 ? 3 : A.G.score[0] - A.G.score[1] >= 50 ? 2 : 1,
    starRule: '150점 차 이상 ★★★, 50점 차 이상 ★★'
  },
  // 묘수풀이: four small battle problems. The board waits while the player studies it and starts with the first touch;
  // ki is fixed and moves (seals and lines) are counted, so the obvious play falls short and the key move has to be found.
  // 박 훈장 sets each one and gives a hint on request (then the best mark is two stars).
  {
    id: 'pz-river', pz: 'river', puzzle: true, opp: 'dongi', day: '둘째 날', title: '강가로 몰기',
    scene1: '동이는 아침부터 판을 펴 놓고 기다리고 있었다.', scene2: '서두르던 동이의 무리 하나가 강가까지 밀려났다.', tag: '잡기', goal: '기 24로 강가의 무리 잡기', moves: 1, time: 30, map: 'lesson', homeR: 9999, noRegen: true, ki: [24, 0], seed: 2002,
    setup(A) {
      const S = A.state, K = A.G.sides[0].king; S.dir = A.riverX(K.y) > K.x ? 1 : -1; S.toward = S.dir > 0 ? 0 : Math.PI;
      // a band standing with its back to the river on our bank, away from the bridges and the ford
      let c = null, best = 1e9; const avoid = A.crossings();
      for (let y = 120; y < A.H - 120; y += 12) {
        const x = A.riverX(y) - S.dir * (A.riverHalf + 26); if (!A.can({ x, y })) continue; if (avoid.some((b) => Math.abs(b - y) < 110)) continue;
        const d = Math.abs(y - A.H * 0.4); if (d < best) { best = d; c = { x, y }; }
      }
      S.c = c || A.near(A.riverX(K.y) - S.dir * 60, K.y);
      A.group(1, S.c.x, S.c.y, 10, 'wall', 'b'); A.soften('b', 0.3);
      // our soldiers have driven it there and stand back on the land side, too far off to close the net themselves
      A.ring(0, S.c.x, S.c.y, 150, S.toward + 0.55 * Math.PI, S.toward + 1.45 * Math.PI, 9, 'wall');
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
    id: 'pz-eye', pz: 'eye', puzzle: true, opp: 'dongi', day: '셋째 날', title: '급소',
    scene1: '강가에서 한 무리를 잃은 동이는 밤새 궁리를 한 모양이었다.', scene2: '이번에는 동이가 먼저 그물을 쳐 왔다.', tag: '살리기', goal: '갇힌 무리 살리기', moves: 1, time: 30, map: 'lesson', homeR: 9999, noRegen: true, ki: [48, 0], seed: 2003,
    setup(A) {
      const S = A.state, c = A.openGround(0.64, 0.5, 170, 1); S.c = c;
      // a solid band with no land of its own: without an eye it is taken once the net closes. The eye follows the
      // real rule (six empty cells of its own land), so the circle to draw is a real one, about a hundred across
      A.group(0, c.x, c.y, 18, 'wall', 'core');
      A.ring(1, c.x, c.y, 100, -0.08 * Math.PI, 1.08 * Math.PI, 24);
      const cands = [];
      for (let a = 1.44; a <= 1.56; a += 0.03) for (const d of [86, 90]) for (const r of [52, 55]) cands.push(A.arc(c.x + Math.cos(a * Math.PI) * d, c.y + Math.sin(a * Math.PI) * d, r, 0, Math.PI * 2, 22));
      S.cands = cands;
    },
    tick(A) {
      pzTick(A); const S = A.state;
      // a closed circle drawn against the band: its inside becomes the band's own land at once
      // (in a real game the golden line does this a moment later; the puzzle would otherwise hang on its timing)
      if (A.moves() > 0) { const b = A.lastLine(); if (b && b.anchors.length > 5) { const P = b.anchors; const f = P[0], l = P[P.length - 1]; let x = 0, y = 0; for (const q of P) { x += q[0]; y += q[1]; } x /= P.length; y /= P.length; let r = 0; for (const q of P) r += Math.hypot(q[0] - x, q[1] - y); r /= P.length; if (Math.hypot(f[0] - l[0], f[1] - l[1]) < r * 1.1 && r < 75) { A.settleIn(x, y, r * 1.05); S.eyeAt = { x, y }; } } }
      // 동이 closes the open side as tight as he can, right against the band or outside whatever the player has put
      // there: five seconds after the player's move, or twelve seconds in if none has come. Once the move is made
      // nothing is left to do, so the board runs fast to the verdict
      if (A.moves() > 0 && A.G.holds.size === 0) A.fast(2);
      if (!S.closed && (A.t >= 12 || (A.moves() > 0 && S.mt !== undefined && A.t - S.mt >= 5))) {
        S.closed = true; S.closedAt = A.t; const mine = A.G.soldiers.filter((o) => o.team === 0);
        const R = [102, 135, 165].find((R) => !mine.some((o) => { const d = Math.hypot(o.x - S.c.x, o.y - S.c.y), an = (Math.atan2(o.y - S.c.y, o.x - S.c.x) + 2 * Math.PI) % (2 * Math.PI); return Math.abs(d - R) < 34 && an > 1.0 * Math.PI && an < 2 * Math.PI; })) || 190;
        A.ring(1, S.c.x, S.c.y, R, 1.08 * Math.PI, 1.92 * Math.PI, Math.round(R * 0.84 * Math.PI / 14));
      }
    },
    guide(A) { const S = A.state; if (!A.drawable(S.path) && A.t - (S.pt || -9) > 0.5) { S.pt = A.t; S.path = A.bestWall(S.cands, 1); } return S.path ? { kind: 'path', pts: S.path } : null; },
    progress: (A) => t('scp.alive', { n: A.tagged('core'), b: 10 }),
    check: (A) => A.tagged('core') < 10 ? 'lose' : A.state.closed && A.t - A.state.closedAt >= 6 ? 'win' : null,
    timeout: (A) => A.tagged('core') >= 10 ? 'win' : 'lose',
    stars: (A) => A.G.hinted ? 2 : 3
  },
  {
    id: 'pz-ford', pz: 'ford', puzzle: true, opp: 'dolsoe', day: '넷째 날', title: '다리목',
    scene1: '나뭇짐을 지고 지나가던 돌쇠가 마루 끝에 걸터앉았다.', scene2: '구경만 하겠다던 그가 어느새 동이 자리에 앉아 있었다.', sceneSay: 'hello', tag: '수비', goal: '40초 동안 왕 기력 50 지키기', moves: 2, time: 40, map: 'lesson', homeR: 9999, noRegen: true, ki: [56, 0], seed: 2004,
    setup(A) {
      const S = A.state, K = A.G.sides[0].king; S.dir = A.riverX(K.y) > K.x ? 1 : -1;
      // the army stands across from the lower bridge: it will cross there, not at the ford straight ahead of the king
      // (the upper bridge lies under the top of the screen, where the goal and the clock are)
      const by = A.crossings().slice().sort((a, b) => b - a)[0]; S.by = by;
      const g = A.spot((A.riverX(by) + S.dir * 160) / A.W, (by - 30) / A.H); A.group(1, g.x, g.y, 26, 'charge');
      A.ring(0, K.x, K.y, 45, 0, Math.PI * 2, 6, 'guard');
    },
    tick(A) { pzTick(A); if (A.moves() >= 2 && A.G.holds.size === 0) A.fast(2); }, // both moves made: the rest is watched at double speed
    guide(A) {
      const S = A.state, K = A.G.sides[0].king;
      if (A.moves() === 0) {
        const trim = (p) => { while (p.length && !A.lineOK(p[0][0], p[0][1])) p.shift(); while (p.length && !A.lineOK(p[p.length - 1][0], p[p.length - 1][1])) p.pop(); return p; };
        if (!A.drawable(S.path)) { S.path = null; for (const off of [14, 24]) for (const r of [84, 92, 76, 66]) { const y = S.by, a0 = S.dir > 0 ? 0.5 * Math.PI : -0.5 * Math.PI; const p = trim(A.arc(A.riverX(y) - S.dir * (A.riverHalf + off), y, r, a0, a0 + Math.PI, 12)); if (p.length >= 7 && A.drawable(p)) { S.path = p; break; } if (S.path) break; } }
        return S.path ? { kind: 'path', pts: S.path } : null;
      }
      if (!S.p || !A.can(S.p)) S.p = A.near(K.x + S.dir * 60, K.y + 50);
      return { kind: 'press', at: S.p };
    },
    progress: (A) => t('scp.hp', { n: Math.ceil(A.G.sides[0].king.hp) }),
    check: (A) => A.G.sides[0].king.hp < 50 ? 'lose' : null,
    timeout: (A) => A.G.sides[0].king.hp >= 50 ? 'win' : 'lose',
    stars: (A) => A.G.hinted ? 2 : 3
  },
  // the last day: 돌쇠 throws everything at our king, so his own is thinly kept. Neither hand wins alone: the charge alone
  // is too slow to beat his army to it, and the shield alone only holds. No ki: the two commands of two taps are all there is.
  {
    id: 'pz-counter', pz: 'counter', puzzle: true, opp: 'dolsoe', day: '닷새째', title: '역습',
    scene1: '어제 왕을 못 잡은 돌쇠는 나무하러 갈 생각도 잊고 다시 왔다.', scene2: '이번에는 가진 군사를 모두 몰아 왕에게 달려든다.', tag: '반격', goal: '내 왕보다 먼저 상대 왕 기력 50 이하로', moves: 99, time: 60, map: 'lesson', homeR: 9999, noRegen: true, ki: [0, 0], seed: 2007,
    setup(A) {
      const S = A.state, K = A.G.sides[0].king, E = A.G.sides[1].king; S.dir = E.x > K.x ? 1 : -1;
      // the numbers are measured (docs): with the charge alone our king is down to 50 after about 20 seconds, nearly always
      // before his; with the band brought in front of our king it holds, and the charge takes 25 to 45 seconds
      const P = A.params || {}, n1 = P.n1 || 24, d1 = P.d1 || 270, g0 = P.g0 || 6, g1 = P.g1 || 8, home = P.home || 40, far = P.far || 46, hd = P.hd || 235, hx = P.hx || 40, fd = P.fd || 440; S.to = P.to || 30;
      // his army is already over the river and close to our king
      const g = A.spot((K.x + S.dir * d1) / A.W, (K.y + 40) / A.H); A.group(1, g.x, g.y, n1, 'charge'); S.from = g;
      A.ring(1, E.x, E.y, 45, 0, Math.PI * 2, g1, 'guard');
      A.ring(0, K.x, K.y, 45, 0, Math.PI * 2, g0, 'guard');
      // a band of ours rests to one side of the king, out of the army's way; another stands near his king
      // (it stands clear of the corner of the screen where our own numbers are shown)
      const h = A.spot((K.x + S.dir * hx) / A.W, (K.y - hd) / A.H); A.group(0, h.x, h.y, home, 'hold', 'home'); S.h = h;
      const c = A.spot((E.x - S.dir * fd) / A.W, (E.y - 30) / A.H); A.group(0, c.x, c.y, far, 'hold'); S.c = c;
      A.settle();
    },
    tick(A) { pzTick(A); if (A.stats.cmd && A.stats.dtap && !A.G.cmds[0]) A.fast(2); },
    guide(A) {
      const S = A.state, K = A.G.sides[0].king, E = A.G.sides[1].king;
      // first the shield: the resting band, led between the king and the army; then two taps on his king
      if (!A.stats.cmd) { if (A.G.cmds[0]) return null; const d = Math.hypot(S.from.x - K.x, S.from.y - K.y) || 1; return { kind: 'move', at: S.h, to: A.spot((K.x + (S.from.x - K.x) / d * S.to) / A.W, (K.y + (S.from.y - K.y) / d * S.to) / A.H) }; }
      if (A.G.cmds[0]) return null;
      return A.stats.dtap ? null : { kind: 'tap2', at: { x: E.x, y: E.y } };
    },
    progress: (A) => t('scp.ehp', { n: Math.ceil(A.G.sides[1].king.hp) }),
    check: (A) => A.G.sides[1].king.hp <= 50 ? 'win' : A.G.sides[0].king.hp <= 50 ? 'lose' : null,
    timeout: () => 'lose',
    stars: (A) => A.G.hinted ? 2 : 3
  }
];
// shared by the puzzles: note the time of each move, and give up on a problem a few seconds after the last move
// has been played without solving it (so a miss ends quickly and the player can try again)
function pzTick(A) { const S = A.state; if (A.moves() !== S.mn) { S.mn = A.moves(); S.mt = A.t; } }
function pzStall(A, wait) { const S = A.state; return A.moves() >= (A.G.scen.moves || 1) && A.G.holds.size === 0 && S.mt !== undefined && A.t - S.mt > (wait || 9) ? 'lose' : null; }
