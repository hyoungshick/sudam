import { t } from './i18n.js';
// SUDAM scenarios: short problems in the spirit of a Go problem book.
// Each one sets up the board, states a goal, and is judged by check() every frame and timeout() when time runs out.
// Positions are given as fractions of the board (team 0 plays on the left) and snapped to walkable ground.

export const SCENARIOS = [
  {
    id: 'first-seal', title: '첫 낙관', tag: '기본',
    brief: '내 땅 아무 곳이나 꾹 누르세요. 누르는 동안 병사가 늘어나고, 손을 떼면 낙관이 찍힙니다. 병사들이 선 둘레는 금빛 선이 지나갈 때 내 집으로 물듭니다.',
    goal: '집 150 만들기', time: 75, seed: 1101, ai: null, ki: [120, 0],
    setup() {},
    progress: (A) => t('scp.terr', { a: A.G.terr[0], b: 150 }),
    check: (A) => A.G.terr[0] >= 150 ? 'win' : null,
    timeout: () => 'lose',
    stars: (A) => A.used <= 30 ? 3 : A.used <= 50 ? 2 : 1,
    starRule: '30초 안에 ★★★, 50초 안에 ★★'
  },
  {
    id: 'line', title: '진 치기', tag: '기본',
    brief: '누른 채 손가락을 그으면 그 선을 따라 진을 칩니다. 강과 판 가장자리에 기대어 둘러싸면 적은 병사로도 넓은 집이 생깁니다.',
    goal: '집 320 만들기', time: 90, seed: 1202, ai: null, ki: [120, 0],
    setup() {},
    progress: (A) => t('scp.terr', { a: A.G.terr[0], b: 320 }),
    check: (A) => A.G.terr[0] >= 320 ? 'win' : null,
    timeout: () => 'lose',
    stars: (A) => A.used <= 35 ? 3 : A.used <= 55 ? 2 : 1,
    starRule: '35초 안에 ★★★, 55초 안에 ★★'
  },
  {
    id: 'atari', title: '단수', tag: '잡기',
    brief: '강 건너 적 무리를 내 병사들이 둘러쌌지만 동쪽이 열려 있습니다. 열린 쪽에 짧게 선을 그어 막으면 무리가 통째로 잡힙니다. 점으로 찍은 병사는 왕을 향해 달려가 버리니 선으로 막으세요.',
    goal: '적 병사 8명 이상 포로로', time: 45, seed: 1303, ai: null, ki: [60, 0],
    setup(A) {
      const c = A.spot(0.66, 0.5);
      A.group(1, c.x, c.y, 12, 'wall');
      A.ring(0, c.x, c.y, 62, 0.35 * Math.PI, 1.65 * Math.PI, 22);
    },
    progress: (A) => t('scp.pri', { a: A.G.prisoners[0], b: 8 }),
    check: (A) => A.G.prisoners[0] >= 8 ? 'win' : null,
    timeout: () => 'lose',
    stars: (A) => A.used <= 15 ? 3 : A.used <= 28 ? 2 : 1,
    starRule: '15초 안에 ★★★, 28초 안에 ★★'
  },
  {
    id: 'two-eyes', title: '두 눈', tag: '살리기',
    brief: '적진 깊숙이 들어간 내 무리가 둘러싸이고 있습니다. 상대는 10초와 24초에 열린 쪽을 막으러 옵니다. 바둑에서 집이 있는 돌은 죽지 않듯, 열린 쪽 무리 곁에 작은 원을 그려 내 집을 만들면 통째로 잡히지 않습니다.',
    goal: '40초 뒤 무리 10명 이상 생존', time: 40, seed: 1404, ai: { level: 2, style: 'builder' }, ki: [90, 60],
    setup(A) {
      const c = A.spot(0.64, 0.45);
      A.group(0, c.x, c.y, 18, 'wall', 'core');
      A.ring(1, c.x, c.y, 92, -0.1 * Math.PI, 1.3 * Math.PI, 24);
      A.state.c = c;
    },
    tick(A) {
      // the opponent tries to close the gap twice
      for (const at of [10, 24]) if (A.t >= at && !A.state['closed' + at]) { A.state['closed' + at] = true; A.ring(1, A.state.c.x, A.state.c.y, 96, at === 10 ? 1.35 * Math.PI : 1.65 * Math.PI, at === 10 ? 1.6 * Math.PI : 1.88 * Math.PI, 6); }
    },
    progress: (A) => t('scp.alive', { n: A.tagged('core') }),
    check: (A) => A.tagged('core') < 10 ? 'lose' : null,
    timeout: (A) => A.tagged('core') >= 10 ? 'win' : 'lose',
    stars: (A) => A.tagged('core') >= 16 ? 3 : A.tagged('core') >= 13 ? 2 : 1,
    starRule: '16명 이상 ★★★, 13명 이상 ★★'
  },
  {
    id: 'guard-king', title: '왕을 지켜라', tag: '수비',
    brief: '공격 위주의 상대가 강을 건너 몰려옵니다. 왕 곁에 낙관을 찍으면 병사가 왕을 호위합니다. 90초 동안 왕을 지키세요.',
    goal: '90초 동안 왕 지키기', time: 90, seed: 1505, ai: { level: 3, style: 'raider' }, ki: [80, 110],
    setup(A) {
      const k = A.G.sides[0].king;
      A.ring(0, k.x, k.y, 45, 0, Math.PI * 2, 16, 'guard');
      const c = A.spot(0.58, 0.5);
      A.group(1, c.x, c.y, 40, 'charge');
    },
    progress: (A) => t('scp.hp', { n: Math.ceil(A.G.sides[0].king.hp) }),
    check: () => null,
    timeout: () => 'win',
    stars: (A) => A.G.sides[0].king.hp >= 70 ? 3 : A.G.sides[0].king.hp >= 40 ? 2 : 1,
    starRule: '왕 기력 70 이상 ★★★, 40 이상 ★★'
  },
  {
    id: 'castle', title: '왕성 공략', tag: '공격',
    brief: '상대는 왕 둘레를 집으로 감싸 두었습니다. 상대 집 안에는 낙관을 찍을 수 없으니, 강 건너 빈 땅을 꾹 눌러 병사를 모은 뒤 그 자리를 두 번 두드려 돌격하세요. 왕은 여러 방향에서 둘러쌀수록 빨리 무너집니다.',
    goal: '120초 안에 상대 왕 꺾기', time: 120, seed: 1606, ai: { level: 2, style: 'builder' }, ki: [120, 60],
    setup(A) {
      const k = A.G.sides[1].king;
      A.ring(1, k.x, k.y, 110, 0.3 * Math.PI, 1.0 * Math.PI, 12);
      A.ring(1, k.x, k.y, 110, 1.2 * Math.PI, 1.9 * Math.PI, 12);
      A.ring(1, k.x, k.y, 45, 0, Math.PI * 2, 12, 'guard');
      const c = A.spot(0.47, 0.5);
      A.group(0, c.x, c.y, 50, 'hold');
      const m = A.G.sides[0].king; A.ring(0, m.x, m.y, 45, 0, Math.PI * 2, 12, 'guard');
      A.settle();
    },
    progress: (A) => t('scp.ehp', { n: Math.ceil(A.G.sides[1].king.hp) }),
    check: (A) => A.G.sides[1].king.hp <= 0 ? 'win' : null,
    timeout: () => 'lose',
    stars: (A) => A.used <= 70 ? 3 : A.used <= 95 ? 2 : 1,
    starRule: '70초 안에 ★★★, 95초 안에 ★★'
  },
  {
    id: 'comeback', title: '역전', tag: '형세',
    brief: '1분 15초가 남았고 집이 뒤져 있습니다. 상대의 얇은 곳에 침입하거나, 무리를 잡아 포로를 얻거나, 왕을 노려 판을 뒤집으세요.',
    goal: '끝났을 때 점수로 앞서기', time: 75, dead: true, seed: 1707, ai: { level: 3, style: 'balanced' }, ki: [120, 30],
    setup(A) {
      for (const [fx, fy] of [[0.18, 0.25], [0.3, 0.6], [0.2, 0.8]]) { const c = A.spot(fx, fy); A.ring(0, c.x, c.y, 60, 0, Math.PI * 1.4, 12); }
      for (const [fx, fy] of [[0.62, 0.2], [0.75, 0.42], [0.65, 0.72], [0.82, 0.84]]) { const c = A.spot(fx, fy); A.ring(1, c.x, c.y, 65, 0, Math.PI * 1.5, 14); }
      A.settle();
    },
    progress: (A) => t('scp.score', { a: A.G.score[0], b: A.G.score[1] }),
    check: () => null,
    timeout: (A) => A.G.score[0] > A.G.score[1] ? 'win' : 'lose',
    stars: (A) => A.G.score[0] - A.G.score[1] >= 60 ? 3 : A.G.score[0] - A.G.score[1] >= 25 ? 2 : 1,
    starRule: '60점 차 이상 ★★★, 25점 차 이상 ★★'
  },
  {
    id: 'master', title: '명국', tag: '대국',
    brief: '고수와의 정식 대국입니다. 집을 넓히고, 상대의 얇은 곳을 찌르고, 왕을 지키세요. 3분 동안 모든 것을 걸어 보세요.',
    goal: '고수에게 이기기', time: 180, dead: true, seed: 1808, ai: { level: 5, style: 'random' }, ki: null,
    setup() {},
    progress: (A) => t('scp.score', { a: A.G.score[0], b: A.G.score[1] }),
    check: (A) => A.G.sides[1].king.hp <= 0 ? 'win' : A.G.sides[0].king.hp <= 0 ? 'lose' : null,
    timeout: (A) => A.G.score[0] > A.G.score[1] ? 'win' : 'lose',
    stars: (A) => A.G.sides[1].king.hp <= 0 || A.G.score[0] - A.G.score[1] >= 80 ? 3 : A.G.score[0] - A.G.score[1] >= 30 ? 2 : 1,
    starRule: '왕을 꺾거나 80점 차 ★★★, 30점 차 ★★'
  }
];
