import { t } from './i18n.js';
// SUDAM 익히기 (learn): eight short steps that teach one action each, in the spirit of a Go primer.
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
    id: 'pale-seal', title: '옅은 낙관', tag: '기본', teach: 'pale', free: true,
    brief: '꾹 눌러 병사를 모은 뒤 손가락을 튕기듯 떼면 옅은 낙관이 찍힙니다. 옅은 낙관의 병사들은 분대를 이뤄 스스로 판단합니다. 길을 찾아 강을 건너고, 상대 왕을 치거나 집을 허물고, 내 왕이 위험하면 돌아옵니다.',
    goal: '내 병사 6명 이상 강 건너기', time: 90, seed: 1250, ai: { level: 1, style: 'tutor' }, ki: [100, 0],
    g1: '꾹 눌러 병사를 모은 뒤, 손가락을 화살표처럼 튕기듯 떼세요',
    g2: '분대가 길을 찾아 움직입니다. 지켜보세요',
    tip: '손을 뗄 때 손가락을 멈추지 말고 옆으로 살짝 튕기세요. 멈춘 채 떼면 진한 낙관이 되어 병사들이 그 자리에 남습니다.',
    brief_pc: '마우스 오른쪽 단추로 누르고 있다가 떼면 옅은 낙관이 찍힙니다. 옅은 낙관의 병사들은 분대를 이뤄 스스로 판단합니다. 길을 찾아 강을 건너고, 상대 왕을 치거나 집을 허물고, 내 왕이 위험하면 돌아옵니다.',
    g1_pc: '여기를 마우스 오른쪽 단추로 누르고 있다가, 병사가 모이면 단추를 떼세요',
    tip_pc: '옅은 낙관은 오른쪽 단추로 찍습니다. 왼쪽 단추로 찍으면 진한 낙관이 되어 병사들이 그 자리에 남습니다.',
    setup(A) { A.state.p = A.open(0.36, 0.5); },
    guide(A) {
      if (!A.can(A.state.p)) A.state.p = A.near(A.state.p.x, A.state.p.y);
      return A.stats.pale === 0 ? { kind: 'flick', at: A.state.p, text: 'g1' } : { kind: 'note', text: 'g2' };
    },
    progress: (A) => t('scp.cross', { n: A.across(0) }),
    check: (A) => A.across(0) >= 6 ? 'win' : null,
    timeout: () => 'lose',
    stars: (A) => A.used <= 40 ? 3 : A.used <= 60 ? 2 : 1,
    starRule: '40초 안에 ★★★, 60초 안에 ★★'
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
    brief: '우리 땅에 들어온 적 무리를 내 병사들이 둘러쌌지만 한쪽이 열려 있습니다. 사방이 막힌 무리는 잠시 뒤 통째로 잡혀 포로가 됩니다. 열린 쪽을 선으로 막으세요.',
    goal: '적 병사 8명 이상 포로로', time: 60, seed: 1303, ai: { level: 1, style: 'tutor' }, ki: [60, 0],
    g1: '열린 쪽을 점선처럼 짧게 그어 막으세요',
    g1_pc: '열린 쪽을 마우스 왼쪽 단추를 누른 채 점선처럼 짧게 끌어 막으세요',
    g2: '사방이 막혔습니다. 잠시 뒤 통째로 잡힙니다',
    tip: '점으로 찍으면 병사들이 한자리에 뭉칩니다. 열린 쪽을 덮으려면 선으로 그어야 합니다.',
    setup(A) {
      // an enemy band that crossed into our land near the king, so closing the net is a legal wall
      const K = A.G.sides[0].king;
      let c = null;
      for (const [dx, dy] of [[150, 0], [140, -80], [140, 80], [170, -40], [170, 40], [120, -120], [120, 120]]) { const q = A.near(K.x + dx, K.y + dy); if (Math.hypot(q.x - K.x, q.y - K.y) < 200) { c = q; break; } }
      c = c || A.near(K.x + 150, K.y);
      A.group(1, c.x, c.y, 12, 'wall');
      A.ring(0, c.x, c.y, 62, 0.35 * Math.PI, 1.65 * Math.PI, 22);
      A.state.c = c;
    },
    guide(A) {
      if (A.G.prisoners[0] >= 8) return null;
      // the open side, re-checked as soldiers move: only a wall a person can really draw is shown
      if (!A.drawable(A.state.path)) { A.state.path = null; const c = A.state.c; for (const r of [64, 70, 76, 82]) for (const sp of [0.38, 0.32, 0.44]) { const p = arc(c.x, c.y, r, -sp * Math.PI, sp * Math.PI, 8); if (A.drawable(p)) { A.state.path = p; break; } } if (!A.state.path) for (const r of [64, 70, 76, 82]) { const p = arc(c.x, c.y, r, 0.38 * Math.PI, -0.38 * Math.PI, 8); if (A.drawable(p)) { A.state.path = p; break; } } }
      if (!A.state.path) return { kind: 'note', text: 'g2' };
      return A.stats.line === 0 ? { kind: 'path', pts: A.state.path, text: 'g1' } : { kind: 'note', text: 'g2' };
    },
    progress: (A) => t('scp.pri', { a: A.G.prisoners[0], b: 8 }),
    check: (A) => A.G.prisoners[0] >= 8 ? 'win' : null,
    timeout: () => 'lose',
    stars: (A) => A.used <= 20 ? 3 : A.used <= 35 ? 2 : 1,
    starRule: '20초 안에 ★★★, 35초 안에 ★★'
  },
  {
    id: 'two-eyes', title: '두 눈', tag: '살리기', teach: 'line',
    brief: '적진 깊숙이 들어간 내 무리가 둘러싸이고 있습니다. 상대는 10초와 24초에 열린 쪽을 막으러 옵니다. 바둑에서 빈 집을 가진 돌은 죽지 않듯, 무리 곁에 작은 원을 그려 내 집을 만들면 통째로 잡히지 않습니다.',
    goal: '40초 뒤 무리 10명 이상 생존', time: 40, seed: 1404, ai: { level: 1, style: 'builder' }, ki: [90, 60],
    g1: '무리 옆 열린 쪽에 점선처럼 작은 원을 그리세요',
    g1_pc: '무리 옆 열린 쪽에, 마우스 왼쪽 단추를 누른 채 점선처럼 작은 원을 그리세요',
    g2: '금빛 선이 지나가 원 안이 물들면 무리가 삽니다',
    tip: '원은 무리에 바짝 붙여, 상대가 막으러 오는 열린 쪽에 그리세요. 금빛 선이 지나가야 집이 되니 서두르세요.',
    setup(A) {
      const c = A.spot(0.64, 0.45);
      A.group(0, c.x, c.y, 18, 'wall', 'core');
      A.ring(1, c.x, c.y, 92, -0.1 * Math.PI, 1.3 * Math.PI, 24);
      A.settle(); // the group's ground is ours from the start, so a circle inside it can be drawn right away
      A.state.c = c;
      // the small circle: on the open side, drawable everywhere, and its inside really becomes our land
      const cands = [];
      for (let a = 1.35; a <= 1.95; a += 0.1) for (const d of [52, 60, 68, 76]) for (const r of [22, 26, 32]) {
        const ex = c.x + Math.cos(a * Math.PI) * d, ey = c.y + Math.sin(a * Math.PI) * d; cands.push(arc(ex, ey, r, 0, Math.PI * 2, 12));
      }
      A.state.cands = cands;
      A.state.path = A.bestWall(cands, 1) || arc(c.x + Math.cos(1.62 * Math.PI) * 66, c.y + Math.sin(1.62 * Math.PI) * 66, 30, 0, Math.PI * 2, 12);
    },
    tick(A) {
      // the opponent tries to close the gap twice
      for (const at of [10, 24]) if (A.t >= at && !A.state['closed' + at]) { A.state['closed' + at] = true; A.ring(1, A.state.c.x, A.state.c.y, 96, at === 10 ? 1.35 * Math.PI : 1.65 * Math.PI, at === 10 ? 1.6 * Math.PI : 1.88 * Math.PI, 6); }
    },
    guide(A) {
      if (A.stats.line > 0) return { kind: 'note', text: 'g2' };
      // the soldiers now on the board may block the circle chosen at the start: pick again if it can no longer be drawn
      if (!A.drawable(A.state.path) && A.t - (A.state.pt || -9) > 0.5) { A.state.pt = A.t; A.state.path = A.bestWall(A.state.cands, 1) || A.state.path; }
      return { kind: 'path', pts: A.state.path, text: 'g1' };
    },
    progress: (A) => t('scp.alive', { n: A.tagged('core') }),
    check: (A) => A.tagged('core') < 10 ? 'lose' : null,
    timeout: (A) => A.tagged('core') >= 10 ? 'win' : 'lose',
    stars: (A) => A.tagged('core') >= 16 ? 3 : A.tagged('core') >= 13 ? 2 : 1,
    starRule: '16명 이상 ★★★, 13명 이상 ★★'
  },
  {
    id: 'guard-king', title: '왕을 지켜라', tag: '수비', teach: 'dark',
    brief: '공격 위주의 상대가 강을 건너 몰려옵니다. 왕도 바둑돌처럼 여덟 방향의 활로가 있어, 네 방향 이상 막혀야 기력이 닳습니다. 왕 곁에 진한 낙관을 찍어 활로를 지키세요.',
    goal: '75초 동안 왕 지키기', time: 75, seed: 1505, ai: { level: 2, style: 'raider' }, ki: [100, 90],
    g1: '왕과 강 사이를 꾹 눌러 진한 낙관을 찍으세요',
    g1_pc: '왕과 강 사이를 마우스 왼쪽 단추로 누르고 있다가 떼어 진한 낙관을 찍으세요',
    g2: '적이 오는 쪽에 한 번 더 찍어 두세요',
    g3: '왕 둘레가 비지 않게 지켜 주세요',
    tip: '적이 오는 쪽, 왕과 강 사이에 낙관을 찍으세요. 기가 모이면 바로 쓰고, 왕 둘레 한쪽이 비지 않게 하세요.',
    setup(A) {
      const k = A.G.sides[0].king;
      A.ring(0, k.x, k.y, 45, 0, Math.PI * 2, 10, 'guard');
      const c = A.spot(0.58, 0.5);
      A.group(1, c.x, c.y, 30, 'charge');
      A.state.p1 = A.near(k.x + 110, k.y); A.state.p2 = A.near(k.x + 90, k.y + 90);
    },
    guide(A) {
      if (!A.can(A.state.p1)) A.state.p1 = A.near(A.state.p1.x, A.state.p1.y);
      if (!A.can(A.state.p2)) A.state.p2 = A.near(A.state.p2.x, A.state.p2.y);
      if (A.stats.dark === 0) return { kind: 'press', at: A.state.p1, text: 'g1' };
      if (A.stats.dark === 1) return { kind: 'press', at: A.state.p2, text: 'g2' };
      // after that, keep pointing between the king and the enemies closing in, whenever there is ki for a seal
      const k = A.G.sides[0].king; let x = 0, y = 0, n = 0;
      for (const s of A.G.soldiers) if (s.team === 1 && Math.hypot(s.x - k.x, s.y - k.y) < 300) { x += s.x; y += s.y; n++; }
      if (n >= 4 && A.G.sides[0].ki >= 24 && A.G.sides[0].cool <= 0) {
        if (!A.state.p3 || A.t - (A.state.p3t || 0) > 1.5 || !A.can(A.state.p3)) { const d = Math.hypot(x / n - k.x, y / n - k.y) || 1; A.state.p3 = A.near(k.x + (x / n - k.x) / d * 70, k.y + (y / n - k.y) / d * 70); A.state.p3t = A.t; }
        if (A.state.p3) return { kind: 'press', at: A.state.p3, text: 'g3' };
      }
      return { kind: 'note', text: 'g3' };
    },
    progress: (A) => t('scp.hp', { n: Math.ceil(A.G.sides[0].king.hp) }),
    check: () => null,
    timeout: () => 'win',
    stars: (A) => A.G.sides[0].king.hp >= 70 ? 3 : A.G.sides[0].king.hp >= 40 ? 2 : 1,
    starRule: '왕 기력 70 이상 ★★★, 40 이상 ★★'
  },
  {
    id: 'castle', title: '지휘와 돌격', tag: '공격', teach: ['cmd', 'dtap'],
    brief: '상대 땅을 꾹 누르고 있으면 손가락 둘레의 내 병사들이 그곳으로 모입니다. 모인 곳을 두 번 두드리면 병사들이 분대를 이뤄 여러 방향에서 상대 왕을 에워싸며 돌격합니다.',
    goal: '상대 왕 기력 50 이하로', time: 150, seed: 1606, ai: { level: 1, style: 'tutor' }, ki: [120, 60],
    g1: '강 건너 상대 땅을 꾹 누른 채 잠시 기다리세요. 둘레 병사들이 모여듭니다',
    g2: '병사가 모인 곳을 두 번 두드리세요',
    brief_pc: '상대 땅을 마우스 왼쪽 단추로 누르고 있으면 그 둘레의 내 병사들이 그곳으로 모입니다. 모인 곳을 더블클릭하면 병사들이 분대를 이뤄 여러 방향에서 상대 왕을 에워싸며 돌격합니다.',
    g1_pc: '강 건너 상대 땅을 마우스 왼쪽 단추로 누른 채 잠시 기다리세요. 둘레 병사들이 모여듭니다',
    g2_pc: '병사가 모인 곳을 더블클릭하세요',
    tip_pc: '먼저 병사를 넉넉히 모은 뒤 더블클릭하세요. 적은 수로 돌격하면 왕 둘레의 호위병에게 막힙니다. 오른쪽 단추로 옅은 낙관을 더해 분대를 늘려도 좋습니다.',
    g3: '분대가 왕을 에워쌉니다. 여러 방향을 막을수록 빨리 무너집니다',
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
      // a spot on enemy ground within reach of our group, so a press there really gathers them
      A.state.c = c; A.state.g = null;
    },
    guide(A) {
      // the gathering spot is found once our group stands on the board, and found again if the ground there changes hands
      if (A.stats.cmd === 0 && (!A.state.g || A.can(A.state.g)) && A.t - (A.state.gt || -9) > 0.5) { A.state.gt = A.t; A.state.g = A.cmdSpot(A.state.c.x + 140, A.state.c.y) || A.state.g; }
      if (A.stats.cmd === 0) return A.state.g && !A.can(A.state.g) ? { kind: 'press', at: A.state.g, text: 'g1' } : { kind: 'note', text: 'g1' };
      if (A.stats.dtap === 0) return { kind: 'tap2', at: A.state.g, text: 'g2' };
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
    brief: '이제 배운 것을 모아 짧은 대국을 둡니다. 상대는 느긋한 입문자입니다. 진으로 집을 넓히고, 다가오는 적은 왕 곁에서 막고, 기회가 오면 분대로 공격하세요.',
    goal: '끝났을 때 점수로 앞서기', time: 150, dead: true, seed: 1808, ai: { level: 1, style: 'builder' }, ki: null,
    g1: '강에 기대어 진을 쳐 집부터 넓히세요',
    tip: '처음 1분은 집을 넓히는 데 쓰세요. 강과 가장자리에 기댄 진이 가장 효율적입니다. 상대가 다가오면 왕 곁에 진한 낙관을 찍으세요.',
    setup() {},
    guide(A) { return A.t < 20 ? { kind: 'note', text: 'g1' } : null; },
    progress: (A) => t('scp.score', { a: A.G.score[0], b: A.G.score[1] }),
    check: () => null,
    timeout: (A) => A.G.score[0] > A.G.score[1] ? 'win' : 'lose',
    stars: (A) => A.G.sides[1].king.hp <= 0 || A.G.score[0] - A.G.score[1] >= 80 ? 3 : A.G.score[0] - A.G.score[1] >= 30 ? 2 : 1,
    starRule: '80점 차 이상 ★★★, 30점 차 이상 ★★'
  }
];
