import { t } from './i18n.js';
// SUDAM 익히기 (learn): four days at the mountain school. The first day is a row of short drills, one gesture each; the
// second the rules (land, taking and saving a band, the king), the third the ground, the fourth real play. The days open
// with short scenes (day, scene) so they read as one story: 동이 comes back for more, 돌쇠 the woodcutter sits down in his
// place, and the school lets the player go.
// Every step runs the same way: 박 훈장's words, then the mark they speak of, then the player's gesture, then one answer to
// it (A.cleared: a word of praise and a ring brushed where it was made, and a chime on the beat that climbs with the day's
// steps), then the next words. 다음 cuts him short: whoever reads faster than he speaks never waits on an empty board.
// A step with nothing to do but watch says so on its mark, lets him finish his words, and offers 다음 sooner.
// Each step sets up the board, shows ink guide marks (where to press, which line to draw, where to tap twice),
// and is judged by check() every frame and timeout() when time runs out. guide(A) returns the current mark:
//   { kind: 'press' | 'flick' | 'path' | 'tap2' | 'note', at: {x, y}, pts: [[x, y], ...], text: 'g1' }
// text is a key; the Korean lives here (g1, g2, ...) and translations in src/lang as sc.<id>.g1 and so on.
// A.stats counts what the player has done: dark, pale and line seals, commands (cmd) and double taps (dtap).

const arc = (cx, cy, r, a0, a1, n) => { const out = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return out; };

// a game already under way (the later days of 익히기 open in the middle of a game): pieces of land walled in by each
// side against the edges of the board, settled at once. Each piece is [fx, fy, r, a0, a1]: the centre as a fraction of
// the board seen from our side (x from our edge), the radius, and the arc in half turns (0 points away from our edge,
// 0.5 down); a side's pieces are mirrored onto its own half. An enclosure holds at most CFG.encMax cells, so pieces stay
// about the size a real line makes. Both kings get their guards and a walled yard
// (but not the side named by noYard, whose army has gone out)
function midBoard(A, mine, his, noYard) {
  const left = A.G.sides[0].king.x < A.W / 2;
  for (const [tm, list] of [[0, mine], [1, his]]) for (const [fx, fy, r, a0, a1] of list) {
    const flip = (tm === 0) !== left, cx = (flip ? 1 - fx : fx) * A.W, cy = fy * A.H, b0 = flip ? 1 - a1 : a0, b1 = flip ? 1 - a0 : a1;
    A.ring(tm, cx, cy, r, b0 * Math.PI, b1 * Math.PI, Math.max(4, Math.round(r * (b1 - b0) * Math.PI / 15)), 'wall');
  }
  // each king stands in a walled yard of his own with his guards, as a king does by the middle of a game
  for (const sd of A.G.sides) { if (noYard === sd.team) continue; const K = sd.king; A.ring(sd.team, K.x, K.y, 45, 0, Math.PI * 2, 8, 'guard'); A.ring(sd.team, K.x, K.y, 105, 0, Math.PI * 2, 40, 'wall'); }
  A.settle();
}

// 연습 판 (drills): the first day of 익히기 is a row of short drills, one gesture or one part of the screen each, before
// any real game. There is no clock and 동이 sits still. 박 훈장 goes through a list of steps; each says a line
// (assets/voice/tutor/lines.json, dr-<id>-<n>), may point at the score panels (hud) or at the board (look, or a gesture
// mark from guide), and waits for the 다음 button (next) or for done(A, S). A step whose gesture has not come after
// 45 seconds offers the 다음 button too, so nobody is held up by one gesture.
function drill(id, steps) {
  const key = (i) => steps[i].key || 'dr.' + id + '.' + (i + 1);
  const tell = (A, S, opt) => {
    const i = S.i;
    A.say(key(i), { sticky: true, again: true, show: true, ...opt, current: () => S.i === i });
  };
  const start = (A, S) => {
    const st = A.stats; S.at = performance.now(); S.t0 = A.t; S.offered = false; S.markAt = null; S.seen = false;
    S.base = { dark: st.dark, line: st.line, cmd: st.cmd, atk: st.atk || 0, dtap: st.dtap };
    A.truce(false); A.holdKing(false); // (what a step had stopped does not outlast it, however the step was left)
    const s = steps[S.i]; if (s.start) s.start(A, S);
    // A previous recording can delay the new text. Retire its Next button at once.
    // (when: the words speak of something the player is about to see, so they wait until it is there, twelve seconds at most)
    A.hush(); S.wait = !!s.when; if (!S.wait) tell(A, S, { next: !!s.next }); A.hud(s.hud || []);
  };
  return {
    refused: (S) => !!(steps[S.i] && steps[S.i].refused),
    drill: true, free: true, noAI: true, opp: 'dongi', map: 'lesson', time: 180, ki: [100, 0],
    tick(A) {
      const S = A.state; if (S.i === undefined) { S.i = -1; S.born = performance.now(); }
      if (S.i >= steps.length) return;
      if (S.i < 0) { if (performance.now() - S.born > 1400) { S.i = 0; start(A, S); } return; }
      const s = steps[S.i], since = performance.now() - S.at;
      if (s.tick) s.tick(A, S);
      if (S.wait) { if (!s.when(A, S) && since < 12000) return; S.wait = false; S.at = performance.now(); tell(A, S, { next: !!s.next }); return; }
      if (!A.G.tutor && since > 800) tell(A, S, { next: !!s.next || S.offered, quiet: true }); // back after a word on why something failed
      // nobody is held up by one gesture: 다음 comes after 45 seconds, and after 20 on a step that is only watched (or
      // offer: what is watched takes longer, and leaving before it is over would miss the point)
      if (!s.next && !S.offered && since > (s.offer || (s.guide ? 45000 : 20000))) { S.offered = true; tell(A, S, { next: true, quiet: true }); }
      const line = A.G.tutor;
      // Only a press made after this step's line is actually displayed counts.
      const next = (s.next || S.offered) && line?.key === key(S.i) && line.at >= S.at && A.next(line.at);
      const made = S.seen || (since > 500 && !next && !!s.done && s.done(A, S));
      if (!(since > 500 && next) && !made) return;
      // a step made by the player (or watched to its end) is answered before the next words; one read with 다음 is not
      if (made && !S.seen) A.cleared(S.markAt, { gesture: !!s.guide && !s.refused, refused: !!s.refused, watch: !s.guide, k: (S.i + 1) / steps.length });
      // what was watched has happened, but his words about it are not over: they are heard out (or 다음 goes on)
      if (made && !s.guide && !next && !A.read()) { S.seen = true; return; }
      if (next) A.cut();
      S.i++; if (S.i < steps.length) start(A, S); else { S.end = performance.now(); A.hud([]); }
    },
    guide(A) {
      const S = A.state, s = S.i >= 0 && S.i < steps.length ? steps[S.i] : null; if (!s || S.wait) return null;
      // a mark waits for the words it belongs to: while 박 훈장 is still on an earlier line, showing it would explain one
      // thing and point at another (once its line has been up, a word on something else does not take the mark away)
      const l = A.G.tutor; if (l && l.key === key(S.i) && l.at >= S.at) S.told = S.i;
      if (S.told !== S.i && performance.now() - S.at < 12000) return null;
      // a step that waits on the board, not on 다음, says so on its mark
      let g = s.guide ? s.guide(A, S) : s.look ? (p => p ? { kind: 'look', at: p, watch: !s.next } : null)(s.look(A, S)) : null;
      if (s.sides) g = Object.assign(g || { kind: 'note' }, { sides: true }); // the two sides of the board, washed and named
      if (g) S.markAt = g.at || (g.pts && g.pts.length ? { x: g.pts[g.pts.length - 1][0], y: g.pts[g.pts.length - 1][1] } : S.markAt);
      return g;
    },
    // the last line stays a moment after the 다음 button, then the day goes on
    check: (A) => A.state.end && performance.now() - A.state.end > 600 ? 'win' : null,
    timeout: () => 'win',
    setup() {}
  };
}
const KING = (A, tm) => A.G.sides[tm].king;
// how 돌쇠 answers a band near his king while his army is out: seen this near, at most so many at a time, this often (s), so many times (more, and his king cannot be brought down in time)
const KING_ANSWER = { see: 300, most: 5, every: 12, times: 2 };

const DRILLS = [
  Object.assign(drill('board', [
    { next: true },
    { next: true, look: (A) => KING(A, 0), sides: true }, // 자네 진영 and 동이 진영 shown as he names them
    { next: true, hud: ['nameL', 'scoreL'] },
    { next: true, hud: ['scoreL', 'scoreR'], look: (A) => KING(A, 0), key: 'dr.board.3b' }, // why both sides have land before a move is made
    { next: true, hud: ['kiL'], key: 'dr.board.4' },
    { next: true, hud: ['metaL'], key: 'dr.board.4b' },
    { next: true, hud: ['hpL'], key: 'dr.board.5' },
    { next: true, hud: ['metaL'], key: 'dr.board.6' },
    { next: true, hud: ['timer'], key: 'dr.board.7' },
    { next: true, hud: ['sideR'], key: 'dr.board.8' }
  ]), { id: 'd-board', prologue: true, day: '첫째 날', title: '판 읽기', tag: '조작', sum: '목표와 화면 보는 법',
    setup(A) { A.sweep(false); } }), // the golden line is not spoken of yet: it stays away, and both counts stay at the 9 he explains

  Object.assign(drill('seal', [
    { start: (A, S) => { S.p = A.bestSeal(sealBox(A), 10, []) || A.near(KING(A, 0).x + 140, KING(A, 0).y - 90); },
      guide: (A, S) => ({ kind: 'press', at: S.p, area: 60 }), done: (A, S) => A.stats.dark > S.base.dark },
    // the seal must hold more than fifteen: each new seal is counted as it is stamped; three tries are enough
    { start: (A, S) => { S.pre = new Set(A.G.barracks); S.made = new Set(); S.big = 0; S.p2 = A.bestSeal(sealBox(A), 16, [S.p]) || A.near(KING(A, 0).x + 160, KING(A, 0).y + 110); },
      tick: (A, S) => { for (const b of A.G.barracks) if (b.team === 0 && !b.anchors && !S.pre.has(b) && !S.made.has(b)) { S.made.add(b); S.big = Math.max(S.big, b.total); } },
      guide: (A, S) => ({ kind: 'press', at: S.p2, area: 60 }), done: (A, S) => S.big >= 15 || S.made.size >= 3 },
    { next: true, hud: ['kiL'] },
    // the golden line is watched, not just named: it has stayed away until now, so the count
    // still stands at the king's own 9 and grows before the player's eyes as the line crosses the seals
    { start: (A, S) => { A.sweep(true); const b = [...A.G.barracks].reverse().find((o) => o.team === 0 && !o.anchors); S.seal = b ? { x: b.x, y: b.y } : S.p2; S.sx = A.sweepX(); S.crossed = false; },
      tick: (A, S) => { const x = A.sweepX(); if (S.sx >= 0 && x >= 0 && ((S.sx < S.seal.x && x >= S.seal.x) || (S.sx > x && x >= S.seal.x))) S.crossed = true; S.sx = x; },
      look: (A, S) => S.seal, done: (A, S) => S.crossed && performance.now() - S.at > 2500, key: 'dr.seal.7' },
    { next: true, hud: ['scoreL'], key: 'dr.seal.8' },
    // a press by 동이's king: refused, and the closed ground shows (refused: the step itself explains it)
    { refused: true, key: 'dr.seal.4', start: (A, S) => { const E = KING(A, 1), dir = A.riverX(E.y) < E.x ? -1 : 1; S.q = { x: E.x + dir * 150, y: E.y + 40 }; },
      guide: (A, S) => ({ kind: 'press', at: S.q }), done: (A, S) => A.denied(S.at) || A.stats.dark > S.base.dark },
    { next: true, start: (A) => A.zone(true), key: 'dr.seal.5', sides: true } // (the far side, where a seal costs more)
  ]), { id: 'd-seal', day: '첫째 날', title: '낙관 찍기', tag: '조작', sum: '꾹 눌러 병사 부르기', ki: [120, 0],
    setup(A) { A.sweep(false); } }),

  Object.assign(drill('line', [
    { start: (A, S) => { S.w = A.bestWall(bankArcs(A, 0.2, 0.8)) || A.bestWall(bankArcs(A, 0.1, 0.9).concat(A.edgeArcs())); },
      tick: (A, S) => { if (!A.drawable(S.w) && performance.now() - (S.wt || 0) > 600) { S.wt = performance.now(); S.w = A.bestWall(bankArcs(A, 0.1, 0.9)) || A.bestWall(A.edgeArcs()) || S.w; } },
      guide: (A, S) => S.w ? { kind: 'path', pts: S.w } : null, done: (A, S) => A.stats.line > S.base.line },
    { next: true, hud: ['scoreL'] },
    { start: (A, S) => { S.w = A.bestWall(A.edgeArcs()) || A.bestWall(bankArcs(A, 0.1, 0.9)); },
      tick: (A, S) => { if (!A.drawable(S.w) && performance.now() - (S.wt || 0) > 600) { S.wt = performance.now(); S.w = A.bestWall(A.edgeArcs()) || A.bestWall(bankArcs(A, 0.1, 0.9)) || S.w; } },
      guide: (A, S) => S.w ? { kind: 'path', pts: S.w } : null, done: (A, S) => A.stats.line > S.base.line },
    { next: true }
  ]), { id: 'd-line', day: '첫째 날', title: '선 긋기', tag: '조작', sum: '그어서 진 치기', ki: [140, 0] }),

  Object.assign(drill('move', [
    { guide: (A) => { const c = A.center('band'); return c ? { kind: 'tap2', at: c } : null; }, done: (A) => !!A.G.sel },
    // every spot is set from where the band will stand after its last order (it may still be marching, and the player may
    // have sent it anywhere), so a mark never points back the way it came
    { start: (A, S) => { S.t1 = A.onward(A.bound('band') || KING(A, 0), 170); },
      guide: (A, S) => A.G.sel ? { kind: 'tap', at: S.t1 } : bandMark(A), done: (A, S) => A.stats.cmd > S.base.cmd },
    { start: (A, S) => { S.t2 = A.onward(A.bound('band') || KING(A, 0), 180, true); },
      guide: (A, S) => { const c = A.center('band'); return c ? { kind: 'move', at: c, to: S.t2 } : null; }, done: (A, S) => A.stats.cmd > S.base.cmd },
    // the attack-move: 동이's few soldiers stand in the way, on the band's own bank
    { start: (A, S) => { const c = A.bound('band') || KING(A, 0); S.t3 = A.onward(c, 260); S.foe = { x: c.x + (S.t3.x - c.x) * 0.58, y: c.y + (S.t3.y - c.y) * 0.58 }; A.group(1, S.foe.x, S.foe.y, 5, 'hold', 'foe'); },
      guide: (A, S) => A.G.sel ? { kind: 'tap2', at: S.t3 } : bandMark(A), done: (A, S) => A.stats.atk > S.base.atk },
    // (it will not be picked, and his next words say why: refused)
    { refused: true, start: (A) => A.unpick(), guide: (A) => { const c = A.center('wall'); return c ? { kind: 'tap2', at: c } : null; },
      done: (A, S) => A.G.soldiers.some((s) => s.tag === 'wall' && s.fixAt !== undefined && s.fixAt >= S.t0) },
    { next: true }
  ]), { id: 'd-move', day: '첫째 날', title: '옮기기', tag: '조작', sum: '무리를 골라 옮기기',
    setup(A) {
      // a band of ours raised by seals, near the king toward the river, and a line of ours below it (a wall: it cannot be picked)
      const K = KING(A, 0), dir = A.riverX(K.y) > K.x ? 1 : -1, S = A.state;
      S.home = A.near(K.x + dir * 230, K.y - 40); A.group(0, S.home.x, S.home.y, 14, 'hold', 'band');
      A.ring(0, K.x + dir * 200, K.y + 200, 80, Math.PI * 1.15, Math.PI * 1.85, 11, 'wall', 'wall'); A.settle();
    } }),

  Object.assign(drill('charge', [
    { next: true, look: (A) => A.center('raid') },
    { guide: (A) => ({ kind: 'tap2', at: KING(A, 1) }), done: (A, S) => A.stats.dtap > S.base.dtap },
    // the day ends when 동이's king falls (a king brought down wins at once), or with the 다음 button if the charge stalls
    { hud: ['hpR'], look: (A) => KING(A, 1), offer: 45000, done: () => false }
  ]), { id: 'd-charge', day: '첫째 날', title: '돌격', tag: '조작', sum: '왕을 에워싸 꺾기',
    setup(A) {
      // a band of ours already over the river, a little way in front of 동이's king, who has nobody at home
      const E = KING(A, 1), dir = A.riverX(E.y) < E.x ? -1 : 1, at = { x: E.x + dir * 250, y: E.y };
      A.group(0, at.x, at.y - 40, 14, 'hold', 'raid'); A.group(0, at.x, at.y + 50, 14, 'hold', 'raid');
    } })
];
// our side of the river near our king, where a first seal makes the most land
function sealBox(A) { const K = KING(A, 0), dir = A.riverX(K.y) > K.x ? 1 : -1, x0 = K.x + dir * 60, x1 = K.x + dir * 380; return { x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: K.y - 220, y1: K.y + 220 }; }
// half rings leaning on our bank of the river. A press must start a little further from the water than a line may run
// (A.riverArcs starts at the bank itself, where no press is allowed), so these start and end 20 paces from the bank
function bankArcs(A, y0, y1) { const o = [], K = KING(A, 0), dir = A.riverX(K.y) > K.x ? 1 : -1; for (let y = y0 * A.H; y <= y1 * A.H; y += 30) for (const r of [90, 110, 130]) { const x = A.riverX(y) - dir * (A.riverHalf + 22); o.push(dir > 0 ? A.arc(x, y, r, Math.PI * 0.5, Math.PI * 1.5, 14) : A.arc(x, y, r, Math.PI * 1.5, Math.PI * 2.5, 14)); } return o; }
// two taps on the band again, when the pick was let go
function bandMark(A) { const c = A.center('band'); return c ? { kind: 'tap2', at: c } : null; }

// 둘째 날 (규칙): what makes land and how a king falls, around the two puzzles of taking and saving a band (rulebook 5 to 7)
const RULES = [
  Object.assign(drill('land', [
    { next: true, look: (A) => A.center('band') },
    // a whole circle in open ground: its inside becomes land in one go (a closed ring fills ki faster than land against a wall)
    { start: (A, S) => { S.ring = ringSpot(A); if (S.ring) S.rc = S.ring.c; },
      tick: (A, S) => { if (!A.drawable(S.ring) && performance.now() - (S.rt || 0) > 700) { S.rt = performance.now(); S.ring = ringSpot(A) || S.ring; if (S.ring) S.rc = S.ring.c; } },
      guide: (A, S) => S.ring ? { kind: 'path', pts: S.ring } : null, done: (A, S) => A.stats.line > S.base.line },
    { start: (A, S) => { S.mid = S.rc || A.center('band'); S.sx = A.sweepX(); S.crossed = false; },
      tick: (A, S) => { const x = A.sweepX(); if (S.sx >= 0 && x >= 0 && ((S.sx < S.mid.x && x >= S.mid.x) || (S.sx > x && x >= S.mid.x))) S.crossed = true; S.sx = x; },
      look: (A, S) => S.mid, done: (A, S) => S.crossed && performance.now() - S.at > 2500 },
    { next: true, hud: ['scoreL', 'metaL'] },
    // 동이's few soldiers leap into the new land: on our own land ours fall less and they fall sooner. Nobody falls until
    // 박 훈장 has said so (or the words have been up long enough to read), so they are there while he speaks of them; then they are
    // beaten one by one, which is what he tells of (being taken whole comes in the next step)
    { start: (A, S) => { const c = S.rc || A.center('band'); A.truce(true); A.group(1, c.x, c.y, 7, 'hold', 'foe'); S.c = c; },
      tick: (A, S) => { const l = A.G.tutor, now = performance.now(); if ((l?.key === 'dr.land.5' && now - l.at > 7000 && !A.speaking()) || now - S.at > 30000) { if (!S.fightAt) S.fightAt = now; A.truce(now - S.fightAt < 9000 ? 'fight' : false); } },
      look: (A, S) => A.center('foe') || S.c, offer: 40000, done: (A) => A.tagged('foe') === 0 },
    // a band of 동이's comes over and stands with its back to the river: one half ring leaning on the river takes it
    // whole. This is the move 강가의 무리 asks for next, made once here with the mark, and its prisoners are counted
    { key: 'tut.invade', start: (A, S) => { const K = KING(A, 0); S.dir = A.riverX(K.y) > K.x ? 1 : -1; S.toward = S.dir > 0 ? 0 : Math.PI; S.key = null; S.path = null; S.drawn = undefined; S.drawnAt = undefined;
      const c = bankSpot(A, S.dir, 0.3) || bankSpot(A, S.dir, 0.7) || A.near(A.riverX(K.y) - S.dir * 60, K.y); A.group(1, c.x, c.y, 8, 'wall', 'inv'); A.soften('inv', 0.3); },
      guide: (A, S) => shutRing(A, S, ['inv']), done: (A) => A.tagged('inv') === 0 },
    { next: true, hud: ['scoreL'], key: 'tut.capture_ok' }
  ]), { id: 'd-land', day: '둘째 날', title: '집과 금빛 선', tag: '규칙', sum: '둘러싸서 집 짓기', ki: [150, 0],
    scene1: '이튿날 아침, 동이가 먼저 와서 판 앞에 앉아 있었다.', scene2: '박 훈장은 오늘은 땅이 집이 되는 법과 왕이 무너지는 법을 가르치겠다고 했다.',
    setup(A) { const K = KING(A, 0), dir = A.riverX(K.y) > K.x ? 1 : -1, p = A.near(K.x + dir * 240, K.y - 170); A.group(0, p.x, p.y, 12, 'hold', 'band'); } }),

  keepKing(Object.assign(drill('king', [
    { next: true, look: (A) => KING(A, 0) },
    // (he stands still for these two steps, or he would walk out of the very press he is shown in)
    { start: (A, S) => { A.holdKing(true); kingPress(A, S, [0.125, -0.125]); }, next: true, look: (A) => KING(A, 0) },
    // five sides: his strength wears; a dark seal by him answers it, and the step ends when the press is beaten off
    { start: (A, S) => { A.holdKing(true); S.hpT = A.t; kingPress(A, S, [0.375, -0.375, 0.875]); const K = KING(A, 0); S.p = A.near(K.x + Math.cos(S.toward) * 60, K.y + Math.sin(S.toward) * 60); S.sealAt = 0; },
      // (the king steps away from the press, so the spot by him is found again whenever it is no longer free)
      // his 王 bar is seen to wear down, as the words say (never below half here), until the seal goes in
      tick: (A, S) => { if (!S.sealAt && A.stats.dark > S.base.dark) { S.sealAt = performance.now(); A.holdKing(false); } const K = KING(A, 0); if (!S.sealAt && K.hp > 55) K.hp = Math.max(55, K.hp - (A.t - S.hpT) * 3); S.hpT = A.t; if (!S.sealAt && (!A.can(S.p) || Math.hypot(S.p.x - K.x, S.p.y - K.y) > 110)) S.p = A.near(K.x + Math.cos(S.toward) * 60, K.y + Math.sin(S.toward) * 60); },
      hud: ['hpL'], guide: (A, S) => S.sealAt ? { kind: 'look', at: KING(A, 0) } : { kind: 'press', at: S.p, area: 50 },
      done: (A, S) => !!S.sealAt && (A.tagged('press') === 0 || (!KING(A, 0).dps && performance.now() - S.sealAt > 6000)) },
    { next: true, hud: ['hpL'] },
    { next: true, look: (A) => KING(A, 1), key: 'dr.king.6' }
  ]), { id: 'd-king', day: '둘째 날', title: '왕', tag: '규칙', sum: '활로와 왕 지키기', ki: [80, 0] }))
];
// a drill is not lost: our king's strength is kept from running out while the player learns to answer
function keepKing(d) { const tick = d.tick; d.tick = (A) => { const K = KING(A, 0); K.hp = Math.max(K.hp, 30); tick(A); }; return d; }
// a closed circle in open ground on our side, toward the river from our king
function ringSpot(A) {
  const K = KING(A, 0), dir = A.riverX(K.y) > K.x ? 1 : -1;
  for (const [dx, dy] of [[300, 120], [280, -40], [330, 200], [260, 160], [360, 40]]) {
    const c = A.openGround((K.x + dir * dx) / A.W, (K.y + dy) / A.H, 100, 0), p = A.arc(c.x, c.y, 80, -Math.PI * 0.5, Math.PI * 1.45, 22);
    if (A.drawable(p)) { p.c = c; return p; }
  }
  return null;
}
// 동이's soldiers close on our king from the given directions (in half turns either side of the way toward the river), each
// in the middle of one of the king's eight sectors (their edges fall on whole eighths of a turn), so each blocks one
function kingPress(A, S, dirs) {
  const K = KING(A, 0); S.toward = A.riverX(K.y) > K.x ? 0 : Math.PI;
  for (const a of dirs) { const an = S.toward + a * Math.PI; A.group(1, K.x + Math.cos(an) * 50, K.y + Math.sin(an) * 50, 3, 'hold', 'press'); }
}

// a spot on our bank with its back to the river (dir: the way from our king to the river), away from the bridges and
// the ford and from another such spot, nearest the height fy of the board
function bankSpot(A, dir, fy, not) {
  const avoid = A.crossings(); let c = null, best = 1e9;
  for (let y = 90; y < A.H - 90; y += 12) {
    const x = A.riverX(y) - dir * (A.riverHalf + 26); if (!A.can({ x, y })) continue; if (avoid.some((b) => Math.abs(b - y) < 110)) continue; if (not && Math.abs(y - not.y) < 220) continue;
    const d = Math.abs(y - A.H * fy); if (d < best) { best = d; c = { x, y }; }
  }
  return c;
}
// a line has just been drawn: its soldiers need a few seconds to stand and do their work. The dots coming straight back
// read as "wrong, again", so for a while the band is only pointed at, and the dots return if it is still needed
function justDrawn(A, S, secs) {
  if (S.drawn !== A.stats.line) { if (S.drawn !== undefined) S.drawnAt = A.t; S.drawn = A.stats.line; }
  return A.t - (S.drawnAt ?? -99) < secs;
}
// the half ring that shuts in the first of the tagged bands still standing, against whatever it leans on (the river, or
// the edge of the board); S.toward is the way to the river. Used by d-land, where it is taught, and 강가의 무리
function shutRing(A, S, tags) {
  const trim = (p) => { while (p.length && !A.lineOK(p[0][0], p[0][1])) p.shift(); while (p.length && !A.lineOK(p[p.length - 1][0], p[p.length - 1][1])) p.pop(); return p; };
  for (const tag of tags) {
    let x = 0, y = 0, n = 0; for (const o of A.G.soldiers) if (o.tag === tag) { x += o.x; y += o.y; n++; } if (!n) continue;
    const cx = x / n, cy = y / n, key = tag + Math.round(cx / 30) + ',' + Math.round(cy / 30);
    if (justDrawn(A, S, 7)) return { kind: 'look', at: { x: cx, y: cy }, watch: true };
    if (S.key !== key || !A.drawable(S.path)) {
      S.key = key; S.path = null;
      const wall = Math.abs(A.riverX(cy) - cx) < A.riverHalf + 70 ? S.toward : cy < A.H / 2 ? -0.5 * Math.PI : 0.5 * Math.PI;
      // far enough that the ring's soldiers do not rush the band (they go for enemies within 65 of their place), near
      // enough to count as closing it (within 70 of its edge)
      for (const r of [88, 86, 90, 84, 92]) { const p = trim(A.arc(cx, cy, r, wall + 0.28 * Math.PI, wall + 1.72 * Math.PI, 16)); if (p.length >= 8 && A.drawable(p)) { S.path = p; break; } }
    }
    // the mark waits until there is ki enough for the whole half ring: a ring drawn short leaves the band an opening
    if (!S.path) return null; let L = 0; for (let k = 1; k < S.path.length; k++) L += Math.hypot(S.path[k][0] - S.path[k - 1][0], S.path[k][1] - S.path[k - 1][1]);
    return A.G.sides[0].ki >= L / 14 + 2 ? { kind: 'path', pts: S.path } : null;
  }
  return null;
}

// 셋째 날 (지형): reading the ground on 굽은 강, the board 혼자서 starts on (rulebook 8 and 9), then holding a bridge end.
// The spots below are on our side of 굽은 강 (maps/river-bend.json); each is searched for nearby in case the map changes.
const RB = { mount: { x: 665, y: 380 }, stones: { x: 452, y: 284 }, forest: { x: 517, y: 610 } };
const TERRAIN = [
  Object.assign(drill('terrain', [
    { next: true, look: (A) => KING(A, 0) },
    // one press on the mountain is refused; the stones are only shown, as they refuse in the same way
    { refused: true, start: (A, S) => { S.m = groundOf(A, RB.mount, 'mount'); }, guide: (A, S) => ({ kind: 'press', at: S.m }), done: (A, S) => A.denied(S.at) },
    { next: true, look: (A, S) => S.m },
    { next: true, look: (A) => groundOf(A, RB.stones, 'stone'), key: 'dr.terrain.4b' },
    // a band sent straight over the mountain: it slows on the slope for all to see
    { key: 'dr.terrain.5', start: (A, S) => { const m = S.m, c = A.bound('band'); S.to = A.near(m.x + (m.x - c.x) * 0.6, m.y + (m.y - c.y) * 0.6); },
      guide: (A, S) => { const c = A.center('band'); return c ? { kind: 'move', at: c, to: S.to } : null; }, done: (A, S) => A.stats.cmd > S.base.cmd },
    // "see how it slows?" is asked once it is on the slope, not while it is still setting out
    { next: true, look: (A) => A.center('band'), key: 'dr.terrain.6', when: (A) => A.G.soldiers.filter((s) => s.tag === 'band' && A.ground(s.x, s.y) === 'mount').length >= 3 },
    { next: true, look: (A) => groundOf(A, RB.forest, 'forest'), key: 'dr.terrain.7' }
  ]), { id: 'd-terrain', day: '셋째 날', title: '산과 숲', tag: '지형', sum: '땅의 생김새 읽기', map: 'river-bend', opp: 'dolsoe', ki: [100, 0],
    scene1: '나뭇짐을 지고 지나가던 돌쇠가 마루 끝에 걸터앉았다.', scene2: '구경만 하겠다던 그가 어느새 동이 자리에 앉아 있었다.', sceneSay: 'hello',
    setup(A) { const K = KING(A, 0); const p = A.near(K.x + 160, K.y + 10); A.group(0, p.x, p.y, 12, 'hold', 'band'); } }),

  keepKing(Object.assign(drill('cross', [
    { next: true, look: (A) => crossing(A, 0) },
    { next: true, look: (A) => crossing(A, 0), key: 'dr.cross.2b' },
    { next: true, look: (A) => crossing(A, 2) },
    // a half ring before our end of the upper bridge (the words at the foot of the screen would cover the lower one), open
    // toward the river: the way over is shut with few soldiers
    { key: 'dr.cross.4b', start: (A, S) => { S.ring = bridgeRing(A, 0); }, tick: (A, S) => { if (!A.drawable(S.ring) && performance.now() - (S.rt || 0) > 700) { S.rt = performance.now(); S.ring = bridgeRing(A, 0) || S.ring; } },
      // only a line at the bridge end will do: the ten that come over next walk into it
      guide: (A, S) => S.ring ? { kind: 'path', pts: S.ring } : null, done: (A, S) => { const b = A.lastLine(), c = crossing(A, 0); return A.stats.line > S.base.line && !!b && b.anchors.some((q) => Math.hypot(q[0] - c.x, q[1] - c.y) < 170); } },
    // the ring at work: ten of 돌쇠's come over the bridge in a file into the half ring, and fall to those round it
    { key: 'dr.cross.5b', start: (A, S) => { const b = crossing(A, 0), dir = b.x > KING(A, 0).x ? 1 : -1, g = A.near(b.x + dir * 90, b.y); A.group(1, g.x, g.y, 10, 'hold', 'file'); A.march('file', b.x - dir * (A.riverHalf + 45), b.y); },
      look: (A) => crossing(A, 0), done: (A) => A.tagged('file') <= 2 }, // (one or two may turn back or stand on the far bank)
    { next: true, look: (A) => crossing(A, 0), key: 'dr.cross.6' }
  ]), { id: 'd-cross', day: '셋째 날', title: '다리와 여울', tag: '지형', sum: '세 길목과 다리 끝 막기', map: 'lesson', opp: 'dolsoe', ki: [120, 0] }))
];
// the ground of a kind nearest a spot (the spot itself when the map has moved it)
function groundOf(A, p, kind) {
  for (let r = 0; r <= 120; r += 10) for (let a = 0; a < 6.28; a += 0.4) { const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r; if (A.ground(x, y) === kind) return { x, y }; }
  return p;
}
// the two bridges (0 and 1, top first) and the ford (2), where they cross the river
function crossing(A, i) { const C = A.crossings(), y = C[i]; return { x: A.riverX(y), y }; }
// a half ring on our bank before a bridge, its ends on the bank and its middle a little way inland
function bridgeRing(A, i) {
  const K = KING(A, 0), dir = A.riverX(K.y) > K.x ? 1 : -1, b = crossing(A, i), cx = b.x - dir * (A.riverHalf + 24);
  for (const r of [80, 90, 70, 100]) { const p = dir > 0 ? A.arc(cx, b.y, r, Math.PI * 0.5, Math.PI * 1.5, 14) : A.arc(cx, b.y, r, -Math.PI * 0.5, Math.PI * 0.5, 14); if (A.drawable(p)) return p; }
  return null;
}

// 넷째 날 (실전): how a game is counted at the end (rulebook 10), then a whole game against 동이 and 돌쇠's last attack
const PLAY = [
  Object.assign(drill('end', [
    { next: true, hud: ['timer'] },
    { next: true, look: (A) => A.center('lost') },
    { next: true, look: (A) => A.center('stray') },
    // the stray band is brought home before the count: picked, then sent back over the river
    { start: (A, S) => { const K = KING(A, 0), dir = A.riverX(K.y) > K.x ? 1 : -1; S.home = A.near(A.riverX(K.y) - dir * 170, K.y + 40); },
      guide: (A, S) => { const c = A.center('stray'); return !c ? null : A.G.sel ? { kind: 'tap', at: S.home } : { kind: 'tap2', at: c }; },
      done: (A, S) => A.stats.cmd > S.base.cmd },
    // the clock runs for the last fifteen seconds and the game ends on the count (it is won either way)
    { key: 'dr.end.6', start: (A) => { A.clock(15); }, hud: ['timer'], look: (A) => A.center('lost'), done: () => false }
  ]), { id: 'd-end', day: '넷째 날', title: '끝내기', tag: '실전', sum: '끝나면 셈하는 법', dead: true, count: true, ki: [60, 0],
    scene1: '나흘째, 박 훈장은 오늘은 처음부터 끝까지 제대로 한 판씩 두어 보자고 했다.', scene2: '동이와 돌쇠가 마루에 나란히 앉아 제 차례를 기다렸다.',
    setup(A) {
      // the end of a game: land walled in on both sides, a few of 동이's soldiers left inside ours, and a band of ours
      // left inside his, near the river
      midBoard(A, [[0.21, 0, 125, 0, 1], [0.21, 1, 125, 1, 2], [0, 0.27, 120, -0.5, 0.5], [0, 0.76, 120, -0.5, 0.5]],
        [[0.21, 0, 125, 0, 1], [0.21, 1, 125, 1, 2], [0, 0.27, 120, -0.5, 0.5], [0, 0.76, 120, -0.5, 0.5]]);
      const K = KING(A, 0), E = KING(A, 1), dir = A.riverX(K.y) > K.x ? 1 : -1;
      // 동이's few stand inside our walled pocket against the bottom edge (midBoard's [0.21, 1] piece), keeping no ground of their own
      const lost = { x: (dir > 0 ? 0.21 : 0.79) * A.W, y: A.H - 52 }; A.group(1, lost.x, lost.y, 5, 'wall', 'lost'); A.soften('lost', 0.02);
      const sy = E.y - 180, sx = A.riverX(sy) + dir * (A.riverHalf + 90); A.group(0, sx, sy, 6, 'hold', 'stray');
      // (no settle here: the pocket stays ours, as it was before they walked in)
    } })
];

const LESSONS = [
  ...DRILLS,
  ...RULES,
  ...TERRAIN,
  ...PLAY,
  // the first real game (넷째 날): three minutes against 동이 as he plays in 혼자서. Every gesture and rule has been learnt in
  // the drills of the first three days, so nothing is taught step by step here: 박 훈장 opens with one word and after
  // that only puts one in when the board asks for it (the king pressed, the rival ahead, ki left unused, a hand resting).
  {
    id: 'first-game', day: '넷째 날', title: '첫 대국', tag: '대국', coach: true, opp: 'dongi', map: 'lesson', time: 180, dead: true, seed: 1900, ki: [90, 40],
    study: 'study.game', intro: 'tut.real', // the clock waits for the first touch, so the player hears him out
    // 동이 earns ki a fifth slower in this first game: since walled-in ground counts in full (2026-12-15) his walls on his back
    // ground took about 200 more land, and a first game should stay winnable for a newcomer
    kiMul: [1, 0.8],
    goal: '3분 뒤 집과 포로로 앞서기',
    tip: '처음 1분은 강과 가장자리에 기대어 집을 넓히고, 상대가 왕에게 다가오면 왕 곁에 낙관을 찍으세요.',
    // 동이 builds at home for the first quarter minute, plays a little slowly until a hundred seconds, then at his full pace
    setup(A) { const S = A.state; S.cool = 8; S.once = {}; S.hints = {}; S.g = null; A.calm(true); },
    tick(A) {
      const S = A.state, G = A.G, sd = G.sides[0], K = sd.king, t = A.t;
      if (!S.ready && t >= 15) { S.ready = t; A.calm(1); A.oppSay('hello'); }
      if (S.ready && t >= 100 && A.G.aiCalm) A.calm(false);
      // a mark of his that the player follows is answered as a drill's step is (a seal or a line made while it is up)
      const acts = A.stats.dark + A.stats.line;
      if (S.g && acts > S.gActs) { const p = S.g.at || { x: S.g.pts[S.g.pts.length - 1][0], y: S.g.pts[S.g.pts.length - 1][1] }; S.g = null; A.cleared(p, { gesture: true, k: 0.5 }); }
      if (S.g && S.gUntil && t > S.gUntil) S.g = null;
      S.gActs = acts;
      // 동이's soldiers close to our king: how many, and where they stand on average
      const foesNear = () => { let x = 0, y = 0, n = 0; for (const s of G.soldiers) if (s.team === 1 && Math.hypot(s.x - K.x, s.y - K.y) < 260) { x += s.x; y += s.y; n++; } return { n, x: n ? x / n : K.x, y: n ? y / n : K.y }; };
      const room = A.room(), F = foesNear();
      // the coach: one word at a time, only when the board asks for it
      if (G.timeLeft <= 30 && !S.once.last) { S.once.last = 1; A.say('tut.h_last'); S.cool = t + 8; return; }
      // the last half minute is the player's own: no more advice once he has said so
      if (t < S.cool || G.timeLeft <= 30) return;
      // a word only when the board asks for it and the player can act on it; each one a few times at most, so the
      // second half of the game is played rather than taught
      const hint = (k, n) => (S.hints[k] || 0) < n && ((S.hints[k] = (S.hints[k] || 0) + 1), true);
      if (F.n >= 5 && sd.ki >= 20 && room >= 8 && hint('king', 2)) { const d = Math.hypot(F.x - K.x, F.y - K.y) || 1; S.g = { kind: 'press', at: A.near(K.x + (F.x - K.x) / d * 70, K.y + (F.y - K.y) / d * 70) }; S.gUntil = t + 6; A.say('tut.h_king', { again: true, show: true }); S.cool = t + 16; return; }
      const sc = G.score;
      if (t > 35 && sc[0] < sc[1] - 50 && sd.ki >= 40 && room >= 12 && hint('behind', 2)) { const w = A.bestWall(bankArcs(A, 0.1, 0.9).concat(A.edgeArcs())); if (w) { S.g = { kind: 'path', pts: w }; S.gUntil = t + 7; } A.say('tut.h_behind', { again: true, show: !!w }); S.cool = t + 24; return; }
      // idle hands, or ki piling up: with room in the army, spend it; with the army full, use the soldiers on the board
      const idle = t > 25 && t - A.lastAct() > 16, kiFull = t > 25 && sd.ki >= A.KI_MAX - 1;
      if ((idle || kiFull) && room < 8) { if (hint('full', 1)) { A.say('tut.h_full2', { again: true }); S.cool = t + 28; } return; }
      if (idle && hint('idle', 1)) { A.say(sc[0] >= sc[1] ? 'tut.h_idle_ahead' : 'tut.h_idle', { again: true }); S.cool = t + 28; return; }
      if (kiFull && room >= 15 && hint('ki', 1)) { A.say('tut.h_ki', { again: true }); S.cool = t + 28; return; }
      if (!S.once.ahead && sc[0] - sc[1] > 150) { S.once.ahead = 1; A.say('tut.h_ahead'); S.cool = t + 20; }
    },
    guide: (A) => A.state.g || null,
    check: () => null,
    timeout: (A) => A.G.score[0] > A.G.score[1] ? 'win' : 'lose'
  },
  // 임무 (missions): days two to five open in the middle of a game against 동이 and 돌쇠 (the clock at 1:20 to 1:40,
  // land already walled in on both sides, see midBoard), each on a situation, as in the story mode of a strategy game.
  // The day is won as any game is, on the count at the end or by the king. Each board has one move that matters most
  // (the mission; no goal is shown, 박 훈장's opening words and his hint point at it), and making it is what puts the
  // game in the player's hands. check() marks it made or missed as it happens (kept() can still mark it made at the
  // end), and after() sets the rival to play on from there. goal and fail are kept for the record only.
  // The board waits while the player reads it and starts with the first touch; 박 훈장's hint (the 훈수 button) shows
  // marks for a sensible next step, again and again as the board changes.
  {
    id: 'pz-river', pz: 'river', mission: true, opp: 'dongi', day: '둘째 날', noScene: true, title: '강가의 무리',
    scene1: '동이는 아침부터 판을 펴 놓고 기다리고 있었다.', scene2: '서두르던 동이의 무리 둘이 강을 건너와 자리를 잡았다.', tag: '잡기',
    goal: '시간이 다 됐을 때 집과 포로로 앞서기', fail: '시간 안에 동이 무리를 다 잡지 못했습니다.',
    tip: '강도 담장입니다. 강을 등진 무리는 반원 하나로 갇힙니다. 기가 모자라면 찰 때까지 기다리세요.',
    time: 100, dead: true, map: 'lesson', ki: [40, 40],
    setup(A) {
      const S = A.state, K = A.G.sides[0].king; S.dir = A.riverX(K.y) > K.x ? 1 : -1; S.toward = S.dir > 0 ? 0 : Math.PI;
      // two bands of 동이's stand with their backs to the river on our bank, one high and one low, away from the
      // bridges and the ford: each is taken by a half ring leaning on the river
      const spotAt = (fy, not) => bankSpot(A, S.dir, fy, not);
      S.c = spotAt(0.62) || A.near(A.riverX(K.y) - S.dir * 60, K.y);
      A.group(1, S.c.x, S.c.y, 12, 'wall', 'b'); A.soften('b', 0.3);
      const c2 = spotAt(0.22, S.c) || spotAt(0.85, S.c) || A.near(A.riverX(A.H * 0.25) - S.dir * 60, A.H * 0.25);
      A.group(1, c2.x, c2.y, 9, 'wall', 'b2'); A.soften('b2', 0.3); S.c2 = c2;
      // a little land of our own at home; 동이 plays, a little slowly, and may try to bring his bands back
      // the game is half over: land walled in along the edges on both sides, and ours along the river too, where his two
      // bands have come in; while they stand there that ground is no one's, and once they are taken it is ours
      for (const c of [S.c, c2]) { const x = A.riverX(c.y) - S.dir * (A.riverHalf + 6); A.ring(0, x, c.y, 150, S.toward + 0.55 * Math.PI, S.toward + 1.45 * Math.PI, 26, 'wall'); }
      midBoard(A, [[0.21, 0, 125, 0, 1], [0.21, 1, 125, 1, 2], [0, 0.27, 120, -0.5, 0.5], [0, 0.76, 120, -0.5, 0.5]],
        [[0.21, 0, 125, 0, 1], [0.21, 1, 125, 1, 2], [0, 0.27, 120, -0.5, 0.5], [0, 0.76, 120, -0.5, 0.5]]);
      A.calm(true); // 동이 builds at home while his two bands are in trouble, and plays in earnest once they are settled
    },
    // ...or after forty-five seconds, whether they are or not
    tick(A) { if (!A.state.ms && A.t >= 45 && A.G.aiCalm) A.calm(false); },
    after: (A) => A.calm(1), // 동이 is a boy: once his bands are settled he plays on, a little slowly
    // the band by the river first (a half ring does it), then the one in the open (a whole ring)
    guide: (A) => shutRing(A, A.state, ['b', 'b2']),
    check: (A) => A.tagged('b') + A.tagged('b2') === 0 ? 'win' : null,
    timeout: (A) => A.G.score[0] > A.G.score[1] ? 'win' : 'lose'
  },
  {
    id: 'pz-eye', pz: 'eye', mission: true, opp: 'dongi', day: '둘째 날', noScene: true, title: '갇힌 무리',
    scene1: '강가에서 한 무리를 잃은 동이는 밤새 궁리를 한 모양이었다.', scene2: '이번에는 동이가 먼저 그물을 쳐 왔다.', tag: '살리기',
    goal: '시간이 다 됐을 때 집과 포로로 앞서기', fail: '갇힌 무리를 지키지 못했습니다.',
    tip: '열린 쪽 뒤에도 동이의 선이 있어 걸어 나가기는 어렵습니다. 무리에 붙여 넉넉한 원을 그어 빈 집(눈)을 만드세요.',
    time: 90, dead: true, map: 'lesson', ki: [50, 40],
    setup(A) {
      // the band stands well inside his half, between the upper bridge and the ford, so no crossing is a step away
      const S = A.state, c = A.openGround(0.72, 0.38, 170, 1); S.c = c;
      midBoard(A, [[0.21, 0, 125, 0, 1], [0.21, 1, 125, 1, 2], [0, 0.27, 120, -0.5, 0.5], [0, 0.76, 120, -0.5, 0.5], [0.39, 0, 115, 0, 1]], [[0.21, 0, 125, 0, 1], [0.21, 1, 125, 1, 2], [0, 0.27, 120, -0.5, 0.5], [0, 0.76, 120, -0.5, 0.5]]);
      const K = A.G.sides[0].king; S.home = Math.atan2(K.y - c.y, K.x - c.x);
      // a band of ours deep in 동이's half, his soldiers round three sides of it; the side toward home is still open
      A.group(0, c.x, c.y, 18, 'hold', 'core');
      A.ring(1, c.x, c.y, 100, S.home + 0.42 * Math.PI, S.home + 1.58 * Math.PI, 24);
      // and a second line of his behind the opening, across the way home: walking out runs into it, so the band has to
      // fight its way through or make its eye (the line stands far enough out that the circle for the eye can be drawn)
      A.ring(1, c.x, c.y, 230, S.home - 0.6 * Math.PI, S.home + 0.6 * Math.PI, 36, 'wall', 'rear');
      const cands = [];
      for (let a = -0.06; a <= 0.06; a += 0.03) for (const d of [86, 90]) for (const r of [52, 55]) cands.push(A.arc(c.x + Math.cos(S.home + a * Math.PI) * d, c.y + Math.sin(S.home + a * Math.PI) * d, r, 0, Math.PI * 2, 22));
      S.cands = cands; S.mark = 0;
      A.calm(true); // 동이's hand is the net, closed twenty seconds in; otherwise he builds at home until the band is settled
    },
    tick(A) {
      const S = A.state; if (!S.ms && A.t >= 45 && A.G.aiCalm) A.calm(false);
      // a closed circle drawn against the band: its inside becomes the band's own land at once
      // (in a real game the golden line does this a moment later; here the closing net would beat it to it)
      const b = A.lastLine(); if (b && b !== S.lastB && b.anchors.length > 5) { S.lastB = b; const P = b.anchors; const f = P[0], l = P[P.length - 1]; let x = 0, y = 0; for (const q of P) { x += q[0]; y += q[1]; } x /= P.length; y /= P.length; let r = 0; for (const q of P) r += Math.hypot(q[0] - x, q[1] - y); r /= P.length; if (Math.hypot(f[0] - l[0], f[1] - l[1]) < r * 0.9) A.settleIn(x, y, r - 8); }
      // 동이 closes the open side twenty seconds in, outside whatever the player has put there; the band that is still
      // inside then has to live, and one that has walked out is safe
      if (!S.closed && A.t >= 20) {
        S.closed = true; const mine = A.G.soldiers.filter((o) => o.team === 0);
        const R = [102, 135, 165].find((R) => !mine.some((o) => { const d = Math.hypot(o.x - S.c.x, o.y - S.c.y); let an = Math.atan2(o.y - S.c.y, o.x - S.c.x) - S.home; an = Math.atan2(Math.sin(an), Math.cos(an)); return Math.abs(d - R) < 34 && Math.abs(an) < 0.5 * Math.PI; })) || 190;
        A.ring(1, S.c.x, S.c.y, R, S.home - 0.42 * Math.PI, S.home + 0.42 * Math.PI, Math.round(R * 0.84 * Math.PI / 14));
      }
    },
    guide(A) {
      const S = A.state;
      // a circle against the band for an eye: a band that lives there keeps a piece of 동이's ground as ours (walking it
      // home also saves it, but gains nothing)
      if (A.t - (S.pt || -9) > 0.5 && !A.drawable(S.path)) { S.pt = A.t; S.path = A.bestWall(S.cands, 1); }
      let x = 0, y = 0, n = 0; for (const o of A.G.soldiers) if (o.tag === 'core') { x += o.x; y += o.y; n++; }
      if (!n || Math.hypot(x / n - S.c.x, y / n - S.c.y) > 120 || A.eyed('core')) return null;
      if (justDrawn(A, S, 12)) return { kind: 'look', at: { x: x / n, y: y / n }, watch: true }; // (the eye is counted once the golden line has passed)
      return S.path ? { kind: 'path', pts: S.path } : null;
    },
    // the band lives for good once it still has an eye of its own well after the net has closed (twenty seconds in), or
    // once it is back on our side of the river; it is lost when it is taken. Either way 동이 then plays in earnest (and after forty-five seconds he does anyway)
    after: (A) => A.calm(1),
    check(A) {
      if (A.tagged('core') < 10) return 'lose';
      let x = 0, y = 0, n = 0; for (const o of A.G.soldiers) if (o.tag === 'core') { x += o.x; y += o.y; n++; } x /= n; y /= n;
      const K = A.G.sides[0].king, home = Math.sign(A.riverX(y) - x) === Math.sign(A.riverX(K.y) - K.x);
      return home || (A.state.closed && A.t >= 34 && A.eyed('core')) ? 'win' : null;
    },
    timeout: (A) => A.G.score[0] > A.G.score[1] ? 'win' : 'lose'
  },
  {
    id: 'pz-ford', pz: 'ford', mission: true, noAI: true, opp: 'dolsoe', day: '셋째 날', title: '다리목', noScene: true, // (its scene, 돌쇠 sitting down, now opens the third day)
    scene1: '나뭇짐을 지고 지나가던 돌쇠가 마루 끝에 걸터앉았다.', scene2: '구경만 하겠다던 그가 어느새 동이 자리에 앉아 있었다.', sceneSay: 'hello', tag: '수비',
    goal: '시간이 다 됐을 때 집과 포로로 앞서기', fail: '왕 기력이 절반 아래로 떨어졌습니다.',
    tip: '적이 어느 다리로 오는지 보고 다리 끝을 선으로 막으세요. 왕 곁에는 낙관을 찍으세요.',
    time: 80, dead: true, map: 'lesson', ki: [50, 60],
    setup(A) {
      const S = A.state, K = A.G.sides[0].king; S.dir = A.riverX(K.y) > K.x ? 1 : -1;
      midBoard(A, [[0.21, 0, 125, 0, 1], [0.21, 1, 125, 1, 2], [0, 0.27, 120, -0.5, 0.5], [0, 0.76, 120, -0.5, 0.5], [0.39, 1, 115, 1, 2]], [[0.21, 0, 125, 0, 1], [0.21, 1, 125, 1, 2], [0, 0.27, 120, -0.5, 0.5], [0, 0.76, 120, -0.5, 0.5]]);
      // his army stands across from the lower bridge and comes over at once; a second wave follows by the other bridge
      const cr = A.crossings().slice().sort((a, b) => b - a); S.by = cr[0]; S.by2 = cr[cr.length - 1];
      const g = A.spot((A.riverX(S.by) + S.dir * 160) / A.W, (S.by - 30) / A.H); A.group(1, g.x, g.y, 26, 'charge');
    },
    tick(A) {
      const S = A.state; if (!A.G.aiOn) A.kingAnswer(KING_ANSWER);
      if (!S.wave && A.t >= 40) { S.wave = 1; const g = A.spot((A.riverX(S.by2) + S.dir * 170) / A.W, (S.by2 + 30) / A.H); A.group(1, g.x, g.y, 20, 'charge'); A.say('ms.ford.wave', { again: true }); }
    },
    guide(A) {
      const S = A.state, K = A.G.sides[0].king, G = A.G;
      // a half ring at the end of the bridge the enemy is using, then dark seals between the king and the nearest enemies
      const trim = (p) => { while (p.length && !A.lineOK(p[0][0], p[0][1])) p.shift(); while (p.length && !A.lineOK(p[p.length - 1][0], p[p.length - 1][1])) p.pop(); return p; };
      const y = S.wave ? S.by2 : S.by;
      if (!S.walled || S.walled !== y) {
        if (!A.drawable(S.path)) { S.path = null; for (const off of [14, 24]) for (const r of [84, 92, 76, 66]) { const a0 = S.dir > 0 ? 0.5 * Math.PI : -0.5 * Math.PI; const p = trim(A.arc(A.riverX(y) - S.dir * (A.riverHalf + off), y, r, a0, a0 + Math.PI, 12)); if (p.length >= 7 && A.drawable(p)) { S.path = p; break; } } }
        if (S.path && A.stats.line > (S.lines || 0)) { S.lines = A.stats.line; S.walled = y; S.path = null; }
        else if (S.path) return { kind: 'path', pts: S.path };
      }
      let x = 0, yy = 0, n = 0; for (const o of G.soldiers) if (o.team === 1 && Math.hypot(o.x - K.x, o.y - K.y) < 300) { x += o.x; yy += o.y; n++; }
      if (!n) return null; const d = Math.hypot(x / n - K.x, yy / n - K.y) || 1;
      if (!S.p || !A.can(S.p) || A.t - (S.pt || 0) > 3) { S.pt = A.t; S.p = A.near(K.x + (x / n - K.x) / d * 60, K.y + (yy / n - K.y) / d * 60); }
      return { kind: 'press', at: S.p };
    },
    // the king is safe for good once both waves are beaten off (the second has come and few of his soldiers are left near
    // the king); he is lost below half
    check(A) {
      const K = A.G.sides[0].king; if (K.hp < 50) return 'lose'; if (!A.state.wave || A.t < 50) return null;
      let n = 0; for (const o of A.G.soldiers) if (o.team === 1 && Math.hypot(o.x - K.x, o.y - K.y) < 260) n++;
      return n < 5 ? 'win' : null;
    },
    kept: (A) => A.G.sides[0].king.hp >= 50,
    // 돌쇠 has eyes only for our king while his waves come; once they are beaten off he goes back to the board
    after: (A) => { A.G.aiOn = true; A.G.sides[1].ki = Math.min(A.G.sides[1].ki, 20); }, // his ki went into the waves
    timeout: (A) => A.G.score[0] > A.G.score[1] ? 'win' : 'lose'
  },
  // the last day: 돌쇠 throws everything at our king, so his own is thinly kept. The day ends as a real game does: his
  // king falls (a win) or ours does; time running out is a loss
  {
    id: 'pz-counter', pz: 'counter', mission: true, noAI: true, opp: 'dolsoe', day: '넷째 날', title: '역습', noScene: true,
    scene1: '어제 왕을 못 잡은 돌쇠는 나무하러 갈 생각도 잊고 다시 왔다.', scene2: '이번에는 가진 군사를 모두 몰아 왕에게 달려든다.', tag: '반격',
    goal: '시간이 다 됐을 때 집과 포로로 앞서기', fail: '시간 안에 돌쇠 왕을 무너뜨리지 못했습니다.',
    tip: '쉬는 무리를 골라 왕 앞을 막고, 강 건너 무리를 골라 돌쇠 왕을 누르세요.',
    time: 90, dead: true, map: 'lesson', ki: [30, 30],
    setup(A) {
      const S = A.state, K = A.G.sides[0].king, E = A.G.sides[1].king; S.dir = E.x > K.x ? 1 : -1;
      const P = A.params || {}, n1 = P.n1 || 24, d1 = P.d1 || 270, g1 = P.g1 || 8, home = P.home || 40, far = P.far || 46, hd = P.hd || 235, hx = P.hx || 40, fd = P.fd || 440; S.to = P.to || 30;
      // his army is already over the river and close to our king
      const g = A.spot((K.x + S.dir * d1) / A.W, (K.y + 40) / A.H); A.group(1, g.x, g.y, n1, 'charge'); S.from = g;
      A.ring(1, E.x, E.y, 45, 0, Math.PI * 2, g1, 'guard');
      // a band of ours rests to one side of the king, out of the army's way; another stands near his king
      const h = A.spot((K.x + S.dir * hx) / A.W, (K.y - hd) / A.H); A.group(0, h.x, h.y, home, 'hold', 'home'); S.h = h;
      const c = A.spot((E.x - S.dir * fd) / A.W, (E.y - 30) / A.H); A.group(0, c.x, c.y, far, 'hold', 'far'); S.c = c;
      // the game is half over; his army has gone out and left his king with his guards alone
      midBoard(A, [[0.21, 0, 125, 0, 1], [0.21, 1, 125, 1, 2], [0, 0.27, 120, -0.5, 0.5], [0, 0.76, 120, -0.5, 0.5]], [[0.21, 0, 125, 0, 1], [0.21, 1, 125, 1, 2], [0, 0.27, 120, -0.5, 0.5], [0, 0.76, 120, -0.5, 0.5]], 1);
    },
    // a second wave comes over the ford forty seconds in: the shield has to stay or come back
    tick(A) { const S = A.state, K = A.G.sides[0].king; if (!A.G.aiOn) A.kingAnswer(KING_ANSWER); if (!S.wave && A.t >= 40) { S.wave = 1; const f = A.crossings().slice(-1)[0]; const g = A.spot((A.riverX(f) + S.dir * 140) / A.W, f / A.H); A.group(1, g.x, g.y, 18, 'charge'); } },
    guide(A) {
      const S = A.state, K = A.G.sides[0].king, E = A.G.sides[1].king;
      if (A.G.cmds[0]) return null;
      // first the shield: the resting band, led between the king and the army; then two taps on his king
      if (!S.shield) { if (A.stats.cmd) { S.shield = 1; } else { const d = Math.hypot(S.from.x - K.x, S.from.y - K.y) || 1; return { kind: 'move', at: S.h, to: A.spot((K.x + (S.from.x - K.x) / d * S.to) / A.W, (K.y + (S.from.y - K.y) / d * S.to) / A.H) }; } }
      if (A.reach(0, true) >= 8) return { kind: 'tap2', at: { x: E.x, y: E.y } };
      // the charge is spent and his army no longer presses our king: the band that shielded it goes over the river
      // toward his king (soldiers already charging are left alone), and charges in its turn
      let going = 0, foes = 0, hx = 0, hy = 0, hn = 0;
      for (const o of A.G.soldiers) { if (o.team === 0 && o.mode === 'free') going++; if (o.team === 1 && Math.hypot(o.x - K.x, o.y - K.y) < 260) foes++; if (o.team === 0 && o.tag === 'home' && o.mode === 'hold') { hx += o.x; hy += o.y; hn++; } }
      if (going >= 8 || foes >= 6 || hn < 10) return null;
      return { kind: 'move', at: { x: hx / hn, y: hy / hn }, to: A.spot((E.x - S.dir * 330) / A.W, E.y / A.H) };
    },
    // his king falling ends the game (a win); seventy-five seconds in, 돌쇠 comes back to his own camp and plays
    check: (A) => A.t >= 75 ? 'lose' : null,
    after: (A) => { A.G.aiOn = true; },
    timeout: (A) => A.G.score[0] > A.G.score[1] ? 'win' : 'lose'
  }
];
// the order of 익히기: 첫째 날 the controls, 둘째 날 the rules (land, taking a band, saving one, the king), 셋째 날 the
// ground (mountains, forests, stones, the crossings, holding a bridge end), 넷째 날 real play (the count at the end, a
// whole game, 돌쇠's last attack) and then the leave-taking
const ORDER = ['d-board', 'd-seal', 'd-line', 'd-move', 'd-charge', 'd-land', 'pz-river', 'pz-eye', 'd-king', 'd-terrain', 'd-cross', 'pz-ford', 'd-end', 'first-game', 'pz-counter'];
export const SCENARIOS = ORDER.map((id) => LESSONS.find((sc) => sc.id === id));
if (SCENARIOS.some((sc) => !sc) || SCENARIOS.length !== LESSONS.length) throw Error('익히기 order is missing a lesson');
// the list groups the lessons by what they teach (조작, 규칙, 지형, 실전) and numbers them in order; the days of 박 훈장's
// school (첫째 날 to 넷째 날) belong to the story and are named only in its scenes
const PART_OF_DAY = { '첫째 날': 1, '둘째 날': 2, '셋째 날': 3, '넷째 날': 4 };
for (const sc of SCENARIOS) { sc.part = PART_OF_DAY[sc.day]; if (!sc.part) throw Error('익히기 lesson without a part: ' + sc.id); }
