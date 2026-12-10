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
  {
    id: 'first-seal', title: '첫 낙관', tag: '기본', teach: 'dark', free: true,
    brief: '빈 땅을 꾹 누르고 있으면 박자에 맞춰 병사가 늘어납니다. 손가락을 멈춘 채 떼면 진한 낙관이 찍히고, 병사들이 그 자리를 지킵니다. 금빛 선이 지나가면 병사 둘레가 내 집으로 물듭니다.',
    goal: '집 120 만들기', time: 100, seed: 1101, ai: { level: 1, style: 'tutor' }, ki: [120, 0],
    g1: '여기를 꾹 누르세요. 병사가 열 명쯤 모이면 손가락을 멈춘 채 떼세요',
    g2: '잘했습니다. 표시된 빈 땅에도 하나 더 찍어 보세요',
    g3: '금빛 선이 지나가면 병사 둘레가 집으로 물듭니다',
    tip: '꾹 누른 채 오래 기다릴수록 병사가 많아집니다. 낙관을 두세 곳에 나눠 찍으면 집이 빨리 넓어집니다.',
    brief_pc: '빈 땅을 마우스 왼쪽 단추로 누르고 있으면 박자에 맞춰 병사가 늘어납니다. 마우스를 움직이지 말고 단추를 떼면 진한 낙관이 찍히고, 병사들이 그 자리를 지킵니다. 금빛 선이 지나가면 병사 둘레가 내 집으로 물듭니다.',
    g1_pc: '여기를 마우스 왼쪽 단추로 누르고 있으세요. 병사가 열 명쯤 모이면 마우스를 움직이지 말고 단추를 떼세요',
    tip_pc: '단추를 오래 누르고 있을수록 병사가 많아집니다. 낙관을 두세 곳에 나눠 찍으면 집이 빨리 넓어집니다.',
    setup(A) { A.state.done = []; },
    guide(A) {
      // after each seal, the next best spot on our side (placeable, and a seal of twelve there really adds land), until the goal is met
      if (A.state.k !== A.stats.dark || !A.can(A.state.p)) {
        if (A.state.k !== A.stats.dark && A.state.p) A.state.done.push(A.state.p);
        A.state.k = A.stats.dark;
        A.state.p = A.bestSeal({ x0: 110, x1: A.riverX(A.H / 2) - 150, y0: 80, y1: A.H - 80 }, 12, A.state.done) || A.open(0.2, 0.4);
      }
      if (A.G.terr[0] >= 120) return null;
      if (A.stats.dark >= 2 && A.G.live && A.liveLand(0) >= 120) return { kind: 'note', text: 'g3' };
      return { kind: 'press', at: A.state.p, text: A.stats.dark === 0 ? 'g1' : 'g2' };
    },
    progress: (A) => t('scp.terr', { a: A.G.terr[0], b: 120 }),
    check: (A) => A.G.terr[0] >= 120 ? 'win' : null,
    timeout: () => 'lose',
    stars: (A) => A.used <= 45 ? 3 : A.used <= 70 ? 2 : 1,
    starRule: '45초 안에 ★★★, 70초 안에 ★★'
  },
  {
    id: 'line', title: '진 치기', tag: '기본', teach: 'line', free: true,
    brief: '누른 채 손가락을 그으면 붓이 지나간 자리를 따라 병사들이 늘어섭니다. 강과 판 가장자리도 담장 역할을 하니, 강에 기대어 반원을 그리면 적은 병사로 넓은 집이 생깁니다.',
    goal: '집 240 만들기', time: 120, seed: 1202, ai: { level: 1, style: 'tutor' }, ki: [140, 0],
    g1: '점선을 따라 누른 채 손가락을 그어 보세요. 선이 짧게 끝나면 조금 더 오래 누른 뒤 그으세요',
    g2: '표시된 곳에 진을 하나 더 쳐 보세요',
    g3: '금빛 선이 지나가면 진 안쪽이 집으로 물듭니다',
    tip: '선의 길이는 병사 수만큼입니다. 누른 채 잠시 기다려 병사를 모은 뒤 그으세요. 강이나 가장자리에 양 끝을 붙이면 안쪽이 집이 됩니다.',
    brief_pc: '마우스 왼쪽 단추를 누른 채 끌면 지나간 자리를 따라 병사들이 늘어섭니다. 강과 판 가장자리도 담장 역할을 하니, 강에 기대어 반원을 그리면 적은 병사로 넓은 집이 생깁니다.',
    g1_pc: '점선의 동그라미에서 마우스 왼쪽 단추를 누르고, 잠시 기다려 병사를 모은 뒤 점선을 따라 끌어 보세요',
    g2_pc: '표시된 곳에 하나 더 끌어 보세요',
    tip_pc: '선의 길이는 병사 수만큼입니다. 단추를 누른 채 잠시 기다려 병사를 모은 뒤 끄세요. 강이나 가장자리에 양 끝을 붙이면 안쪽이 집이 됩니다.',
    setup() {},
    guide(A) {
      // after each wall, the next wall that can really be drawn and encloses the most new land, until the goal is met:
      // first against the river, then against the edges of the board
      if (A.state.k !== A.stats.line) {
        A.state.k = A.stats.line;
        A.state.path = (A.stats.line === 0 ? A.bestWall(A.riverArcs(0.12, 0.88)) : A.bestWall(A.edgeArcs().concat(A.riverArcs(0.12, 0.88)))) || [];
      }
      if (A.G.terr[0] >= 240) return null;
      if (A.stats.line >= 1 && A.liveLand(0) >= 240) return { kind: 'note', text: 'g3' };
      return { kind: 'path', pts: A.state.path, text: A.stats.line === 0 ? 'g1' : 'g2' };
    },
    progress: (A) => t('scp.terr', { a: A.G.terr[0], b: 240 }),
    check: (A) => A.G.terr[0] >= 240 ? 'win' : null,
    timeout: () => 'lose',
    stars: (A) => A.used <= 60 ? 3 : A.used <= 90 ? 2 : 1,
    starRule: '60초 안에 ★★★, 90초 안에 ★★'
  },
  {
    id: 'atari', title: '단수', tag: '잡기', teach: 'line', free: true,
    brief: '우리 땅에 들어온 적 무리를 내 병사들이 둘러쌌지만 한쪽이 열려 있습니다. 사방이 막힌 무리는 잠시 뒤 통째로 잡혀 포로가 됩니다. 열린 쪽을 선으로 막으세요. 한 무리를 잡으면 또 한 무리가 들어옵니다.',
    goal: '들어온 적 두 무리 모두 잡기', time: 90, seed: 1303, ai: { level: 1, style: 'tutor' }, ki: [90, 0],
    g1: '열린 쪽을 점선처럼 짧게 그어 막으세요',
    g1_pc: '열린 쪽을 마우스 왼쪽 단추를 누른 채 점선처럼 짧게 끌어 막으세요',
    g2: '사방이 막혔습니다. 잠시 뒤 통째로 잡힙니다',
    g3: '또 한 무리가 들어왔습니다. 이번에도 열린 쪽을 찾아 막으세요',
    g3_pc: '또 한 무리가 들어왔습니다. 열린 쪽을 마우스 왼쪽 단추를 누른 채 끌어 막으세요',
    tip: '점으로 찍으면 병사들이 한자리에 뭉칩니다. 열린 쪽을 덮으려면 선으로 그어야 합니다.',
    setup(A) {
      // two enemy bands crossed into our land beside the king; the first is netted on all sides but one, the second comes once it is taken
      const K = A.G.sides[0].king, pick = (list) => { for (const [dx, dy] of list) { const q = A.near(K.x + dx, K.y + dy); if (Math.hypot(q.x - K.x, q.y - K.y) < 210) return q; } return A.near(K.x + list[0][0], K.y + list[0][1]); };
      const c1 = pick([[140, -90], [150, -50], [120, -130], [160, 0]]), c2 = pick([[140, 100], [150, 60], [120, 140], [100, 160]]);
      A.group(1, c1.x, c1.y, 12, 'wall', 'a1');
      A.ring(0, c1.x, c1.y, 62, 0.35 * Math.PI, 1.65 * Math.PI, 22);
      A.state.cur = { c: c1, th: 0 }; A.state.c2 = c2; A.state.wave = 1; A.state.line0 = 0;
    },
    tick(A) {
      // the second band walks in once the first is taken: this time the open side faces away from the king
      if (A.state.wave === 1 && A.tagged('a1') === 0) {
        const c = A.state.c2; A.state.wave = 2; A.state.line0 = A.stats.line; A.state.path = null;
        A.group(1, c.x, c.y, 14, 'wall', 'a2');
        A.ring(0, c.x, c.y, 64, 0.85 * Math.PI, 2.15 * Math.PI, 24);
        A.state.cur = { c, th: 0.5 * Math.PI };
      }
    },
    guide(A) {
      if (A.state.wave === 2 && A.tagged('a2') === 0) return null;
      if (A.stats.line > A.state.line0) return { kind: 'note', text: 'g2' };
      // the open side, re-checked as soldiers move: only a wall a person can really draw is shown
      if (!A.drawable(A.state.path)) {
        A.state.path = null; const { c, th } = A.state.cur;
        for (const r of [64, 70, 76, 82, 88]) for (const sp of [0.38, 0.32, 0.44]) { const p = arc(c.x, c.y, r, th - sp * Math.PI, th + sp * Math.PI, 8); if (A.drawable(p)) { A.state.path = p; break; } }
        if (!A.state.path) for (const r of [64, 70, 76, 82, 88]) { const p = arc(c.x, c.y, r, th + 0.38 * Math.PI, th - 0.38 * Math.PI, 8); if (A.drawable(p)) { A.state.path = p; break; } }
      }
      if (!A.state.path) return { kind: 'note', text: 'g2' };
      return { kind: 'path', pts: A.state.path, text: A.state.wave === 1 ? 'g1' : 'g3' };
    },
    // the bands may be taken whole or beaten in the fight: either way the step ends once both are gone
    progress: (A) => t('scp.left', { n: A.tagged('a1') + (A.state.wave === 2 ? A.tagged('a2') : 14) }),
    check: (A) => A.state.wave === 2 && A.tagged('a2') === 0 ? 'win' : null,
    timeout: () => 'lose',
    stars: (A) => A.used <= 35 ? 3 : A.used <= 55 ? 2 : 1,
    starRule: '35초 안에 ★★★, 55초 안에 ★★'
  },
  {
    id: 'pale-seal', title: '옅은 낙관', tag: '원정', teach: 'pale', free: true,
    brief: '꾹 눌러 병사를 모은 뒤 손가락을 튕기듯 떼면 옅은 낙관이 찍힙니다. 옅은 낙관의 병사들은 분대를 이뤄 스스로 판단합니다. 길을 찾아 강을 건너고, 상대 왕을 치거나 집을 허물고, 내 왕이 위험하면 돌아옵니다.',
    goal: '내 병사 10명 이상 강 건너기', time: 90, seed: 1250, ai: { level: 1, style: 'tutor' }, ki: [160, 0],
    g1: '꾹 눌러 병사를 모은 뒤, 손가락을 화살표처럼 튕기듯 떼세요',
    g2: '분대들이 스스로 길을 찾아 강을 건넙니다. 지켜보세요',
    g3: '좋아요. 다른 곳에서도 하나 더 튕겨 보세요. 분대마다 건널 길을 따로 고릅니다',
    tip: '손을 뗄 때 손가락을 멈추지 말고 옆으로 살짝 튕기세요. 멈춘 채 떼면 진한 낙관이 되어 병사들이 그 자리에 남습니다.',
    brief_pc: '마우스 오른쪽 단추로 누르고 있다가 떼면 옅은 낙관이 찍힙니다. 옅은 낙관의 병사들은 분대를 이뤄 스스로 판단합니다. 길을 찾아 강을 건너고, 상대 왕을 치거나 집을 허물고, 내 왕이 위험하면 돌아옵니다.',
    g1_pc: '여기를 마우스 오른쪽 단추로 누르고 있다가, 병사가 모이면 단추를 떼세요',
    g3_pc: '좋아요. 다른 곳에서도 오른쪽 단추로 하나 더 찍어 보세요. 분대마다 건널 길을 따로 고릅니다',
    tip_pc: '옅은 낙관은 오른쪽 단추로 찍습니다. 왼쪽 단추로 찍으면 진한 낙관이 되어 병사들이 그 자리에 남습니다.',
    setup(A) { A.state.p = A.open(0.34, 0.36); A.state.q = A.open(0.34, 0.66); },
    guide(A) {
      if (!A.can(A.state.p)) A.state.p = A.near(A.state.p.x, A.state.p.y);
      if (!A.can(A.state.q)) A.state.q = A.near(A.state.q.x, A.state.q.y);
      if (A.stats.pale === 0) return { kind: 'flick', at: A.state.p, text: 'g1' };
      if (A.stats.pale === 1 && A.G.sides[0].ki >= 30) return { kind: 'flick', at: A.state.q, text: 'g3' };
      return { kind: 'note', text: 'g2' };
    },
    progress: (A) => t('scp.cross', { n: A.across(0), b: 10 }),
    check: (A) => A.across(0) >= 10 ? 'win' : null,
    timeout: () => 'lose',
    stars: (A) => A.used <= 45 ? 3 : A.used <= 65 ? 2 : 1,
    starRule: '45초 안에 ★★★, 65초 안에 ★★'
  },
  {
    id: 'two-eyes', title: '두 눈', tag: '살리기', teach: 'line',
    brief: '적진 깊숙이 들어간 내 무리가 둘러싸이고 있습니다. 상대는 10초와 24초에 열린 쪽을 막으러 옵니다. 바둑에서 빈 집을 가진 돌은 죽지 않듯, 무리 곁에 작은 원을 그려 내 집을 만들면 통째로 잡히지 않습니다. 눈이 둘이면 더 든든합니다.',
    goal: '40초 뒤 무리 10명 이상 생존', time: 40, seed: 1404, ai: { level: 1, style: 'builder' }, ki: [110, 60],
    g1: '무리 옆 열린 쪽에 점선처럼 작은 원을 그리세요',
    g1_pc: '무리 옆 열린 쪽에, 마우스 왼쪽 단추를 누른 채 점선처럼 작은 원을 그리세요',
    g2: '금빛 선이 지나가 원 안이 물들면 무리가 삽니다',
    g3: '한 눈이 생겼습니다. 다른 쪽에 원을 하나 더 그려 두 눈을 만드세요',
    g3_pc: '한 눈이 생겼습니다. 다른 쪽에 마우스로 원을 하나 더 그려 두 눈을 만드세요',
    tip: '원은 무리에 바짝 붙여, 상대가 막으러 오는 열린 쪽에 그리세요. 금빛 선이 지나가야 집이 되니 서두르세요.',
    setup(A) {
      const c = A.openGround(0.62, 0.45, 120, 1); // on flat enemy ground, so the eyes can really be drawn
      A.ring(0, c.x, c.y, 22, 0, Math.PI * 2, 6, 'wall', 'core'); A.ring(0, c.x, c.y, 46, 0, Math.PI * 2 * 11 / 12, 12, 'wall', 'core');
      A.ring(1, c.x, c.y, 100, -0.1 * Math.PI, 1.3 * Math.PI, 26);
      A.settle(); // the group's ground is ours from the start, so a circle inside it can be drawn right away
      A.state.c = c;
      // the small circles: on the open side, drawable everywhere, and their inside really becomes our land
      const cands = [];
      for (let a = 1.35; a <= 1.95; a += 0.1) for (const d of [58, 66, 74]) for (const r of [20, 24, 28]) {
        const ex = c.x + Math.cos(a * Math.PI) * d, ey = c.y + Math.sin(a * Math.PI) * d; const p = arc(ex, ey, r, 0, Math.PI * 2, 12); p.cx = ex; p.cy = ey; cands.push(p);
      }
      A.state.cands = cands;
      // the second eye may sit on any side of the group, as long as it is apart from the first
      const all = [];
      for (let a = 0; a < 2; a += 1 / 12) for (const d of [64, 72]) for (const r of [20, 24]) { const ex = c.x + Math.cos(a * Math.PI) * d, ey = c.y + Math.sin(a * Math.PI) * d; const p = arc(ex, ey, r, 0, Math.PI * 2, 12); p.cx = ex; p.cy = ey; all.push(p); }
      A.state.cands2 = cands.concat(all);
      A.state.path = A.bestWall(cands, 1) || arc(c.x + Math.cos(1.62 * Math.PI) * 66, c.y + Math.sin(1.62 * Math.PI) * 66, 30, 0, Math.PI * 2, 12);
    },
    tick(A) {
      // the opponent tries to close the gap twice
      for (const at of [10, 24]) if (A.t >= at && !A.state['closed' + at]) { A.state['closed' + at] = true; A.ring(1, A.state.c.x, A.state.c.y, 104, at === 10 ? 1.35 * Math.PI : 1.65 * Math.PI, at === 10 ? 1.6 * Math.PI : 1.88 * Math.PI, 6); }
    },
    guide(A) {
      if (A.stats.line >= 2) return { kind: 'note', text: 'g2' };
      if (A.stats.line === 1) {
        // the second eye: a circle well apart from the first
        if (!A.state.eye1) { const p = A.state.path; let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } A.state.eye1 = { x: x / p.length, y: y / p.length }; A.state.path2 = null; }
        if (!A.drawable(A.state.path2) && A.t - (A.state.pt2 || -9) > 0.5) { A.state.pt2 = A.t; const e = A.state.eye1; A.state.path2 = A.bestWall(A.state.cands2.filter((p) => Math.hypot(p.cx - e.x, p.cy - e.y) > 70), 1); }
        return A.state.path2 ? { kind: 'path', pts: A.state.path2, text: 'g3' } : { kind: 'note', text: 'g2' };
      }
      // the soldiers now on the board may block the circle chosen at the start: pick again if it can no longer be drawn
      if (!A.drawable(A.state.path) && A.t - (A.state.pt || -9) > 0.5) { A.state.pt = A.t; A.state.path = A.bestWall(A.state.cands, 1) || A.state.path; }
      return { kind: 'path', pts: A.state.path, text: 'g1' };
    },
    progress: (A) => t('scp.alive', { n: A.tagged('core'), b: 10 }),
    check: (A) => A.tagged('core') < 10 ? 'lose' : null,
    timeout: (A) => A.tagged('core') >= 10 ? 'win' : 'lose',
    stars: (A) => A.tagged('core') >= 16 ? 3 : A.tagged('core') >= 13 ? 2 : 1,
    starRule: '16명 이상 ★★★, 13명 이상 ★★'
  },
  {
    id: 'guard-king', title: '왕을 지켜라', tag: '수비', teach: ['line', 'dark'],
    brief: '공격 위주의 상대가 강을 건너 몰려옵니다. 강은 다리와 여울로만 건너니, 적이 건너올 목을 진으로 막으면 적은 수로도 버틸 수 있습니다. 왕도 바둑돌처럼 여덟 방향의 활로가 있어, 네 방향 이상 막혀야 기력이 닳습니다. 왕 곁에 진한 낙관을 찍어 활로를 지키세요.',
    goal: '60초 동안 왕 지키기', time: 60, seed: 1505, ai: { level: 1, style: 'raider' }, ki: [130, 90],
    g1: '적이 건너올 목입니다. 강 이쪽 끝을 점선처럼 그어 막으세요',
    g1_pc: '적이 건너올 목입니다. 마우스 왼쪽 단추를 누른 채 강 이쪽 끝을 점선처럼 끌어 막으세요',
    g2: '이제 왕 곁을 꾹 눌러 진한 낙관을 찍으세요',
    g2_pc: '이제 왕 곁을 마우스 왼쪽 단추로 누르고 있다가 떼어 진한 낙관을 찍으세요',
    g3: '적이 다가오는 쪽에 진한 낙관을 더 찍어 왕 둘레를 지키세요',
    g4: '왕 둘레가 비지 않게 지켜 주세요',
    tip: '먼저 적이 건너올 다리목이나 여울목을 진으로 막으세요. 뚫리면 왕과 적 사이에 낙관을 찍어 왕 둘레 한쪽이 비지 않게 하세요.',
    setup(A) {
      const k = A.G.sides[0].king;
      A.ring(0, k.x, k.y, 45, 0, Math.PI * 2, 10, 'guard');
      const c = A.spot(0.7, 0.5);
      A.group(1, c.x, c.y, 26, 'charge');
      // the crossing the attackers will use: the one on the shortest way from them to our king
      let by = null, bd = 1e9;
      for (const y of A.crossings()) { const x = A.riverX(y), d = Math.hypot(c.x - x, c.y - y) + Math.hypot(k.x - x, k.y - y); if (d < bd) { bd = d; by = y; } }
      A.state.by = by;
      A.state.p1 = A.near(k.x + 90, k.y);
    },
    guide(A) {
      const k = A.G.sides[0].king;
      if (A.stats.line === 0) {
        // a half circle on our bank at the mouth of that crossing, leaning on the river at both ends
        if (!A.drawable(A.state.path) && A.t - (A.state.pt || -9) > 0.4) {
          A.state.pt = A.t; A.state.path = null; const y = A.state.by;
          // the ends lean on the bank: points that fall in the water are trimmed off, the rest must all be drawable
          const trim = (p) => { while (p.length && !A.lineOK(p[0][0], p[0][1])) p.shift(); while (p.length && !A.lineOK(p[p.length - 1][0], p[p.length - 1][1])) p.pop(); return p; };
          search: for (const off of [14, 24, 6]) for (const r of [60, 70, 52, 80]) for (const dy of [0, -12, 12]) {
            const p = trim(arc(A.riverX(y + dy) - A.riverHalf - off, y + dy, r, 0.5 * Math.PI, 1.5 * Math.PI, 14));
            if (p.length >= 8 && A.drawable(p)) { A.state.path = p; break search; }
          }
        }
        if (A.state.path && A.t < 25) return { kind: 'path', pts: A.state.path, text: 'g1' };
      }
      if (A.stats.dark === 0) { if (!A.can(A.state.p1)) A.state.p1 = A.near(A.state.p1.x, A.state.p1.y); return { kind: 'press', at: A.state.p1, text: 'g2' }; }
      // after that, keep pointing between the king and the enemies closing in, whenever there is ki for a seal
      let x = 0, y = 0, n = 0;
      for (const s of A.G.soldiers) if (s.team === 1 && Math.hypot(s.x - k.x, s.y - k.y) < 300) { x += s.x; y += s.y; n++; }
      if (n >= 4 && A.G.sides[0].ki >= 24 && A.G.sides[0].cool <= 0) {
        if (!A.state.p3 || A.t - (A.state.p3t || 0) > 1.5 || !A.can(A.state.p3)) { const d = Math.hypot(x / n - k.x, y / n - k.y) || 1; A.state.p3 = A.near(k.x + (x / n - k.x) / d * 70, k.y + (y / n - k.y) / d * 70); A.state.p3t = A.t; }
        if (A.state.p3) return { kind: 'press', at: A.state.p3, text: 'g3' };
      }
      return { kind: 'note', text: 'g4' };
    },
    progress: (A) => t('scp.hp', { n: Math.ceil(A.G.sides[0].king.hp) }),
    check: () => null,
    timeout: () => 'win',
    stars: (A) => A.G.sides[0].king.hp >= 70 ? 3 : A.G.sides[0].king.hp >= 40 ? 2 : 1,
    starRule: '왕 기력 70 이상 ★★★, 40 이상 ★★'
  },
  {
    id: 'castle', title: '지휘와 돌격', tag: '공격', teach: ['cmd', 'dtap', 'pale'],
    brief: '상대 땅을 꾹 누르고 있으면 손가락 둘레의 내 병사들이 그곳으로 모입니다. 모인 곳을 두 번 두드리면 병사들이 분대를 이뤄 여러 방향에서 상대 왕을 에워싸며 돌격합니다.',
    goal: '상대 왕 기력 50 이하로', time: 150, seed: 1606, ai: { level: 1, style: 'tutor' }, ki: [140, 60],
    g1: '강 건너 상대 땅을 꾹 누른 채 잠시 기다리세요. 둘레 병사들이 모여듭니다',
    g2: '병사가 모인 곳을 두 번 두드리세요',
    g3: '분대가 왕을 에워쌉니다. 여러 방향을 막을수록 빨리 무너집니다',
    g4: '힘이 모자라면 옅은 낙관을 튕겨 분대를 더 보내세요',
    g4_pc: '힘이 모자라면 오른쪽 단추로 옅은 낙관을 찍어 분대를 더 보내세요',
    brief_pc: '상대 땅을 마우스 왼쪽 단추로 누르고 있으면 그 둘레의 내 병사들이 그곳으로 모입니다. 모인 곳을 더블클릭하면 병사들이 분대를 이뤄 여러 방향에서 상대 왕을 에워싸며 돌격합니다.',
    g1_pc: '강 건너 상대 땅을 마우스 왼쪽 단추로 누른 채 잠시 기다리세요. 둘레 병사들이 모여듭니다',
    g2_pc: '병사가 모인 곳을 더블클릭하세요',
    tip_pc: '먼저 병사를 넉넉히 모은 뒤 더블클릭하세요. 적은 수로 돌격하면 왕 둘레의 호위병에게 막힙니다. 오른쪽 단추로 옅은 낙관을 더해 분대를 늘려도 좋습니다.',
    tip: '먼저 병사를 넉넉히 모은 뒤 두 번 두드리세요. 적은 수로 돌격하면 왕 둘레의 호위병에게 막힙니다. 옅은 낙관을 더해 분대를 늘려도 좋습니다.',
    setup(A) {
      const k = A.G.sides[1].king;
      A.ring(1, k.x, k.y, 110, 0.3 * Math.PI, 1.0 * Math.PI, 12);
      A.ring(1, k.x, k.y, 110, 1.2 * Math.PI, 1.9 * Math.PI, 12);
      A.ring(1, k.x, k.y, 45, 0, Math.PI * 2, 8, 'guard');
      // our army has already crossed the river and stands short of the rival's castle
      const c = A.spot(0.6, 0.5);
      A.group(0, c.x, c.y, 50, 'hold');
      const m = A.G.sides[0].king; A.ring(0, m.x, m.y, 45, 0, Math.PI * 2, 12, 'guard');
      A.settle();
      A.state.c = c; A.state.g = null; A.state.f = A.open(0.36, 0.5);
    },
    guide(A) {
      // the gathering spot is found once our group stands on the board, and found again if the ground there changes hands
      if (A.stats.cmd === 0 && (!A.state.g || A.can(A.state.g)) && A.t - (A.state.gt || -9) > 0.5) { A.state.gt = A.t; A.state.g = A.cmdSpot(A.state.c.x + 140, A.state.c.y) || A.state.g; }
      if (A.stats.cmd === 0) return A.state.g && !A.can(A.state.g) ? { kind: 'press', at: A.state.g, text: 'g1' } : { kind: 'note', text: 'g1' };
      if (A.stats.dtap === 0) return { kind: 'tap2', at: A.state.g, text: 'g2' };
      if (A.state.d0 === undefined) A.state.d0 = A.t;
      // a charge that stalls: send squads of pale seals to join it
      if (A.t - A.state.d0 > 14 && A.G.sides[1].king.hp > 65 && A.stats.pale < 2 && A.G.sides[0].ki >= 30) {
        if (!A.can(A.state.f)) A.state.f = A.near(A.state.f.x, A.state.f.y);
        return { kind: 'flick', at: A.state.f, text: 'g4' };
      }
      return { kind: 'note', text: 'g3' };
    },
    progress: (A) => t('scp.ehp', { n: Math.ceil(A.G.sides[1].king.hp) }),
    check: (A) => A.G.sides[1].king.hp <= 50 ? 'win' : null,
    timeout: () => 'lose',
    stars: (A) => A.used <= 70 ? 3 : A.used <= 105 ? 2 : 1,
    starRule: '70초 안에 ★★★, 105초 안에 ★★'
  },
  {
    id: 'first-match', title: '첫 실전', tag: '대국',
    brief: '이제 배운 것을 모아 짧은 대국을 둡니다. 상대는 집도 짓고 공격도 하는 입문자입니다. 판 아래 훈수가 때맞춰 할 일을 알려 줍니다.',
    goal: '끝났을 때 점수로 앞서기', time: 150, dead: true, seed: 1808, ki: null,
    ai: { level: 1, style: 'balanced', think: [3.0, 4.8], lvx: { react: 0.55, keep: 2, cmd: true, invade: 0.2, charge: 0.4, batch: 0.55 } },
    g1: '먼저 강에 기대어 진을 쳐 집부터 넓히세요',
    g1_pc: '먼저 강에 기대어 마우스로 진을 쳐 집부터 넓히세요',
    g2: '적이 왕에게 다가옵니다. 왕과 적 사이에 진한 낙관을 찍으세요',
    g3: '병사가 넉넉합니다. 상대 땅을 꾹 눌러 병사를 모으세요',
    g3_pc: '병사가 넉넉합니다. 상대 땅을 마우스 왼쪽 단추로 눌러 병사를 모으세요',
    g4: '모인 곳을 두 번 두드려 돌격하세요',
    g4_pc: '모인 곳을 더블클릭해 돌격하세요',
    g5: '시간이 얼마 남지 않았습니다. 집과 왕을 지키세요',
    g6: '상대 집이 더 넓습니다. 강이나 가장자리에 기대어 진을 더 치세요',
    tip: '처음 1분은 집을 넓히는 데 쓰세요. 강과 가장자리에 기댄 진이 가장 효율적입니다. 상대가 다가오면 왕 곁에 진한 낙관을 찍고, 병사가 넉넉할 때 모아서 돌격하세요.',
    setup(A) { A.state.k = -1; },
    guide(A) {
      // a coach, not a script: one hint at a time, only when the board calls for it
      const G = A.G, k = G.sides[0].king, sd = G.sides[0];
      let x = 0, y = 0, n = 0;
      for (const s of G.soldiers) if (s.team === 1 && Math.hypot(s.x - k.x, s.y - k.y) < 260) { x += s.x; y += s.y; n++; }
      if (n >= 5 && sd.ki >= 20 && sd.cool <= 0) {
        if (!A.state.p || A.t - (A.state.pt || 0) > 1.5 || !A.can(A.state.p)) { const d = Math.hypot(x / n - k.x, y / n - k.y) || 1; A.state.p = A.near(k.x + (x / n - k.x) / d * 70, k.y + (y / n - k.y) / d * 70); A.state.pt = A.t; }
        return { kind: 'press', at: A.state.p, text: 'g2' };
      }
      // walls first, and more walls while the rival holds more land and there is ki to spend
      if ((A.t < 40 && A.stats.line < 2) || (A.t < 110 && G.terr[0] < G.terr[1] + 60 && sd.ki >= 40 && sd.cool <= 0)) {
        if (A.state.k !== A.stats.line || !A.drawable(A.state.wall)) { A.state.k = A.stats.line; A.state.wall = A.bestWall(A.riverArcs(0.12, 0.88).concat(A.edgeArcs())); }
        if (A.state.wall) return { kind: 'path', pts: A.state.wall, text: A.stats.line < 2 ? 'g1' : 'g6' };
      }
      if (G.timeLeft < 25) return { kind: 'note', text: 'g5' };
      if (A.t > 55 && A.stats.dtap === 0) {
        if (A.state.cmd0 === undefined) A.state.cmd0 = A.stats.cmd;
        if (A.stats.cmd > A.state.cmd0 && A.state.g) return { kind: 'tap2', at: A.state.g, text: 'g4' };
        let free = 0; for (const s of G.soldiers) if (s.team === 0 && s.mode !== 'guard') free++;
        if (free >= 35) {
          if (!A.state.g || A.can(A.state.g) || A.t - (A.state.gt || 0) > 3) { A.state.gt = A.t; const ek = G.sides[1].king; A.state.g = A.cmdSpot((k.x + ek.x) / 2 + 120, (k.y + ek.y) / 2); }
          if (A.state.g) return { kind: 'press', at: A.state.g, text: 'g3' };
        }
      }
      return null;
    },
    progress: (A) => t('scp.score', { a: A.G.score[0], b: A.G.score[1] }),
    check: () => null,
    timeout: (A) => A.G.score[0] > A.G.score[1] ? 'win' : 'lose',
    stars: (A) => A.G.sides[1].king.hp <= 0 || A.G.score[0] - A.G.score[1] >= 80 ? 3 : A.G.score[0] - A.G.score[1] >= 30 ? 2 : 1,
    starRule: '80점 차 이상 ★★★, 30점 차 이상 ★★'
  }
];
