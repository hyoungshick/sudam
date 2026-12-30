// 혼자서: four computer opponents and a hidden fifth. Each has a level (how well it reads the board), a thinking time
// (how long it takes between moves) and a temperament layered on one of the three base styles.
// Portraits are drawn as ink-wash SVG so they match the board.

const INK = '#201f23';

export const OPPONENTS = [
  // the first rival plays the balanced style: builds, guards and now and then walks soldiers toward the king
  { id: 'dongi', name: '동이', role: '동자승', level: 1, think: [2.6, 4.0], style: 'balanced',
    sty: { line: 1.3, charge: 0.3, chargeMin: 60, guard: 16, invade: 0.15 },
    lvx: { react: 0.65, keep: 6, cmd: true, invade: 0.15, charge: 0.35, guard: 0.9, batch: 0.65 },
    about: '절 마당에서 수담을 어깨너머로 배운 꼬마 스님. 집을 짓다가도 틈이 보이면 슬금슬금 왕 쪽으로 다가옵니다.',
    hello: '스님이 그러셨어요. 천천히 두면 진다고요.', win: '어, 제가 이겼어요?', lose: '다음엔 더 빨리 둘게요.',
    draw: '어, 똑같네요! 한 판 더 둬요.',
    capture: '와, 잡았다!', kinghit: '왕님, 거기 계셨어요?', danger: '스님, 살려 주세요!',
    plan: '집은 다 지었으니, 이제 왕님 뵈러 가야겠다.', last: '아직 안 끝났어요! 다 같이 가자!',
    // creeps toward the king after a minute; looks at one part of the board at a time and sees a threat elsewhere late
    mind: { sig: 'creep', at: 60, sigDur: 25, focus: 0.75, delay: 3.5 } },
  // he comes at the king in bands (squads), as every rival above him does: seven in ten of his soldiers used to walk to the king
  // one behind the other and fall one by one. What ki piles up falls in one blow (mindBlow)
  { id: 'dolsoe', name: '돌쇠', role: '나무꾼', level: 2, think: [2.2, 3.4], style: 'raider',
    sty: { charge: 0.9, deep: 0.6, guard: 6 }, lvx: { squads: true },
    about: '힘이 장사인 나무꾼. 손이 생각보다 먼저 나가 왕을 향해 곧장 달려옵니다. 집 단속은 허술합니다.',
    hello: '도끼질이나 수담이나 세게 내리치면 그만이오.', win: '허허, 왕부터 잡으면 되는 것을.', lose: '집 짓는 것도 배워야겠소.',
    draw: '허허, 힘이 꼭 같았소. 한 판 더 붙읍시다.',
    capture: '한 번에 쓸어 담았소!', kinghit: '왕 목덜미가 보이는구려!', danger: '이크, 우리 왕이!',
    plan: '자, 이제 한번 내리쳐 볼까!', last: '이판사판이다, 전부 왕한테로!',
    mind: { sig: 'rush', at: 30, sigDur: 40, focus: 0.6, delay: 2.5, blow: { every: 14, ki: 76 }, last: true } },
  // 박 훈장 reads his walls: six candidates, each against two of the rival's best replies
  { id: 'hunjang', name: '박 훈장', role: '서당 훈장', level: 3, think: [1.1, 1.9], reads: 6, reply: 2, style: 'builder',
    sty: { guard: 28, reserve: 22, charge: 0.25, chargeMin: 70 },
    about: '서당에서 수담을 가르치는 훈장님. 강과 가장자리에 기대 단단한 집을 짓고 서두르지 않습니다.',
    hello: '집은 가장자리부터, 싸움은 두 눈을 만든 뒤에.', win: '기본이 단단해야 하느니라.', lose: '허, 제자에게 배우는구나.',
    draw: '허허, 막상막하로구나. 한 판 더 두자꾸나.',
    capture: '사활을 모르면 이리 되느니라.', kinghit: '왕 곁이 허술하구나.', danger: '허허, 내가 방심했구나.',
    plan: '먼저 울타리부터 단단히 두르겠네.', last: '이제는 물러설 곳이 없구나.',
    mind: { sig: 'wall', at: 5, sigDur: 60, focus: 0.4, delay: 1.5, last: true } },
  { id: 'guksu', name: '국수', role: '수담의 고수', level: 5, think: [0.9, 1.6], reads: 10, reply: 4, style: 'balanced',
    sty: { guard: 7 }, lvx: { flex: true, keep: 12, release: true },
    about: '팔도에 이름난 노국수. 상대의 응수까지 헤아리며, 판이 바뀌면 집을 넓히다가도 끊고, 끊다가도 왕을 노립니다.',
    hello: '수담이라, 손으로 나누는 이야기지.', win: '오늘은 내 이야기가 길었네.', lose: '좋은 이야기를 들었네.',
    draw: '비겼구먼. 이야기가 덜 끝났으니 한 판 더 두세.',
    capture: '한 무리를 거두었네.', kinghit: '왕을 지키는 손이 늦었군.', danger: '제법이로군.',
    plan: '멀리 나온 무리부터 거두어 보겠네.', read: '자네 버릇이 보이는군.', pincer: '왕 곁이 비었구먼. 양쪽에서 가겠네.', last: '마지막 한 수를 두어 보지.', remember: '지난번 자네 수를 아직 기억하네.',
    // weighs the board every few seconds and spreads, cuts or presses the king as it stands (mindFlow); remembers the player
    mind: { sig: 'cut', at: 40, sigDur: 40, flow: true, counter: true, pincer: true, memory: true, last: true } },
  // the hidden last rival, shown only once the four above are beaten. He reads the most (three times the candidates,
  // sixteen lines read ahead, each against six of the rival's best replies) and, unlike 국수, who changes with the board, presses the king
  // from the start like 돌쇠, but with reading: the quickest hand, early and frequent deep squads on the far bank, charges from
  // several sides, and little ki parked on guard duty (the all-out attack of the strategy tests, 2026-12-15).
  { id: 'gisin', name: '기신', role: '수담의 신', level: 5, label: 6, think: [0.28, 0.55], deep: 3.0, reads: 16, reply: 6, hidden: true, map: 'cloud-peaks', realm: 'mist', style: 'balanced',
    sty: { guard: 8, line: 0.6, charge: 1.0, chargeMin: 20, dtapMin: 40, cmd: 0.9, invade: 0.45, deep: 0.85, reserve: 12, relentless: true },
    lvx: { react: 1, keep: 16, charge: 1.1, deep: 1, invade: 0.9, guard: 1, flex: true },
    about: '수담의 신. 누구보다 많은 수를 읽고, 처음부터 왕의 숨통을 조여 옵니다.',
    hello: '네가 둘 수는 이미 다 읽었다.', win: '판은 넓으나 길은 하나뿐이다.', lose: '이토록 즐거운 수담은 오랜만이구나.',
    draw: '나와 같은 수를 읽었구나. 다시 오너라.',
    capture: '이미 정해진 일이다.', kinghit: '네 왕의 숨이 짧구나.', danger: '…흥미롭구나.',
    plan: '보이는 칼은 미끼일 뿐이다.', read: '네 손버릇은 이미 읽었다.', pincer: '양쪽에서 숨통을 죈다.', last: '끝까지 가 보자.', remember: '또 그 수로 오겠지.',
    // shows a squad on one bank and strikes on the other; reads, counters and remembers like 국수
    mind: { sig: 'feint', at: 35, sigDur: 30, counter: true, pincer: true, memory: true, last: true } }
];

// shared filters for a brush edge and a soft wash; inserted once into the page
export function inkDefs() {
  if (document.getElementById('inkDefs')) return;
  const d = document.createElement('div');
  d.innerHTML = `<svg id="inkDefs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <filter id="brush" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="2.4"/></filter>
    <filter id="wash" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="7" result="d"/><feGaussianBlur in="d" stdDeviation="1.4"/></filter>
    <filter id="dry" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.12 0.5" numOctaves="2" seed="11" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 2.15" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in" result="t"/><feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="5" result="n"/><feDisplacementMap in="t" in2="n" scale="2.6"/></filter>
    <filter id="enso" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.08 0.6" numOctaves="2" seed="2" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3 2.2" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in" result="t"/><feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="9" result="n"/><feDisplacementMap in="t" in2="n" scale="5"/></filter>
    <radialGradient id="halo"><stop offset="0" stop-color="#e3d6bd" stop-opacity=".9"/><stop offset=".75" stop-color="#e3d6bd" stop-opacity=".45"/><stop offset="1" stop-color="#e3d6bd" stop-opacity="0"/></radialGradient>
  </defs></svg>`;
  document.body.appendChild(d.firstChild);
}

const L = (d, w = 2, extra = '') => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const F = (d, fill, op = 1, extra = '') => `<path d="${d}" fill="${fill}" opacity="${op}" ${extra}/>`;
const face = (cx, cy, rx, ry, skin = '#efe3cc') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${skin}"/>` + `<ellipse cx="${cx + rx * 0.35}" cy="${cy + ry * 0.2}" rx="${rx * 0.7}" ry="${ry * 0.8}" fill="#6d6559" opacity=".13" filter="url(#wash)"/>` + `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${INK}" stroke-width="1.8"/>`;
const robe = (fill, op = 0.55) => F('M10 100 Q14 76 50 72 Q86 76 90 100 Z', fill, op, 'filter="url(#wash)"') + L('M12 100 Q16 77 50 73 Q84 77 88 100', 2.2);

const ART = {
  dongi: () =>
    robe('#8f8b83') + L('M40 74 L50 88 L60 74', 1.6) + L('M50 88 L50 100', 1.2) +
    face(50, 50, 19, 20) + F('M31.5 46 Q34 28 50 29 Q66 28 68.5 46 Q60 38 50 38 Q40 38 31.5 46 Z', '#a9a49a', 0.45, 'filter="url(#wash)"') +
    L('M30 51 q-4 1 -2 6', 1.4) + L('M70 51 q4 1 2 6', 1.4) +
    `<circle cx="43" cy="50" r="2.3" fill="${INK}"/><circle cx="57" cy="50" r="2.3" fill="${INK}"/>` +
    `<circle cx="38" cy="58" r="3.8" fill="#c9493a" opacity=".22"/><circle cx="62" cy="58" r="3.8" fill="#c9493a" opacity=".22"/>` +
    L('M45 60 q5 4 10 0', 1.6) +
    `<circle cx="64" cy="91" r="5" fill="${INK}"/><circle cx="74" cy="93" r="5" fill="#f4efe4" stroke="${INK}" stroke-width="1.4"/>`,
  dolsoe: () =>
    L('M22 100 L34 34', 3.4, 'opacity=".75"') + L('M78 100 L66 34', 3.4, 'opacity=".75"') + L('M27 70 L73 70', 2.6, 'opacity=".6"') +
    robe('#7a5f45') + L('M42 74 Q50 82 58 74', 1.8) +
    face(50, 50, 21, 21, '#e6d3b4') +
    F('M29 41 Q50 33 71 41 L71 46 Q50 38 29 46 Z', '#2f4b8c', 0.75, 'filter="url(#wash)"') + L('M71 43 q8 -2 11 4 M71 45 q6 4 4 10', 1.8) +
    L('M36 49 l9 -1.5', 3.6) + L('M55 47.5 l9 1.5', 3.6) + L('M39 54 l5 0', 2) + L('M56 54 l5 0', 2) +
    L('M41 62 Q50 68 59 62', 2) +
    `<g fill="${INK}" opacity=".55"><circle cx="40" cy="65" r=".9"/><circle cx="44" cy="68" r=".9"/><circle cx="50" cy="69.5" r=".9"/><circle cx="56" cy="68" r=".9"/><circle cx="60" cy="65" r=".9"/><circle cx="47" cy="66" r=".8"/><circle cx="53" cy="66" r=".8"/></g>`,
  hunjang: () =>
    robe('#efe8da', 0.95) + L('M40 74 L50 92 L60 74', 1.8) + F('M40 74 L50 92 L60 74 L56 74 L50 85 L44 74 Z', INK, 0.75) +
    face(50, 54, 16, 18) +
    L('M38 53 q4 -3 8 0', 1.8) + L('M54 53 q4 -3 8 0', 1.8) +
    L('M43 63 q-6 1 -9 6', 1.6) + L('M57 63 q6 1 9 6', 1.6) + L('M50 66 q-1 7 0 12', 2.2) + L('M48 67 q-2 6 -1 10 M52 67 q2 6 1 10', 1.2) +
    L('M36 44 L34 62 M64 44 L66 62', 1, 'opacity=".7"') +
    F('M38 41 L40 13 Q50 10 60 13 L62 41 Z', INK, 0.82, 'filter="url(#brush)"') +
    `<ellipse cx="50" cy="41" rx="36" ry="6.5" fill="${INK}" opacity=".8" filter="url(#brush)"/>` +
    `<ellipse cx="50" cy="40" rx="30" ry="3.6" fill="#5a5650" opacity=".35"/>`,
  maehwa: () =>
    L('M18 98 L84 56', 3, 'opacity=".85"') + L('M77 55 L86 63', 3.6) + L('M84 56 L93 50', 2.6) +
    robe('#2f4b8c', 0.5) + L('M42 74 L50 84 L58 74', 1.8) +
    `<circle cx="50" cy="28" r="8.5" fill="${INK}" opacity=".9" filter="url(#brush)"/>` + L('M36 25 L66 30', 2.2, 'stroke="#b8892f"') + `<circle cx="66" cy="30" r="1.8" fill="#b3352a"/>` +
    F('M30 52 Q28 30 50 29 Q71 29 70 50 Q66 38 50 38 Q35 40 30 52 Z', INK, 0.88, 'filter="url(#brush)"') +
    face(50, 53, 17, 19) +
    F('M33 50 Q35 36 50 36 Q66 36 67 50 Q62 41 50 41 Q38 41 33 50 Z', INK, 0.9) +
    L('M39 52 l8 1.5', 2.2) + L('M53 53.5 l8 -1.5', 2.2) + `<circle cx="43.5" cy="55.5" r="1.6" fill="${INK}"/><circle cx="56.5" cy="55.5" r="1.6" fill="${INK}"/>` +
    F('M46 64 Q50 66.5 54 64 Q50 63 46 64 Z', '#b3352a', 0.9) +
    [[20, 24], [14, 36], [26, 34]].map(([x, y]) => `<g fill="#b3352a" opacity=".75">${[0, 1, 2, 3, 4].map((k) => `<circle cx="${(x + Math.cos(k * 1.2566) * 3).toFixed(1)}" cy="${(y + Math.sin(k * 1.2566) * 3).toFixed(1)}" r="2.2"/>`).join('')}</g><circle cx="${x}" cy="${y}" r="1" fill="#b8892f"/>`).join('') +
    L('M10 30 Q18 26 22 20 M22 34 Q24 28 18 24', 1.4, 'opacity=".7"'),
  janggun: () =>
    robe('#8c3b2c', 0.5) +
    [0, 1, 2].map((r) => [0, 1, 2, 3, 4, 5].map((k) => L(`M${20 + k * 11 + (r % 2) * 5} ${80 + r * 7} q5 5 10 0`, 1.2, 'opacity=".7"')).join('')).join('') +
    face(50, 55, 18, 19, '#e4cfae') +
    L('M36 51 l10 3', 3.4) + L('M54 54 l10 -3', 3.4) + `<circle cx="42" cy="57" r="1.8" fill="${INK}"/><circle cx="58" cy="57" r="1.8" fill="${INK}"/>` +
    F('M34 62 Q36 80 50 82 Q64 80 66 62 Q58 70 50 69 Q42 70 34 62 Z', INK, 0.8, 'filter="url(#wash)"') + L('M43 66 q7 -3 14 0', 2) +
    F('M28 48 Q30 26 50 24 Q70 26 72 48 L66 46 Q62 34 50 33 Q38 34 34 46 Z', '#3b3833', 0.9, 'filter="url(#brush)"') +
    L('M27 48 Q50 40 73 48', 2.6) + L('M50 24 L50 16', 2.4) +
    F('M50 17 Q40 10 43 4 Q50 11 57 4 Q60 10 50 17 Z', '#b3352a', 0.85, 'filter="url(#wash)"') + `<circle cx="50" cy="17" r="2.4" fill="#b8892f"/>`,
  guksu: () =>
    robe('#9aa3a8', 0.45) +
    face(50, 48, 17, 19) +
    `<circle cx="50" cy="27" r="5" fill="${INK}" opacity=".8"/>` + L('M45 30 Q50 26 55 30', 1.4) +
    L('M36 44 q6 -4 11 0 q-4 1 -8 6', 1.6) + L('M64 44 q-6 -4 -11 0 q4 1 8 6', 1.6) +
    L('M39 50 q4 2.5 8 0', 1.8) + L('M53 50 q4 2.5 8 0', 1.8) +
    F('M36 58 Q36 72 42 84 Q46 96 50 99 Q54 96 58 84 Q64 72 64 58 Q57 66 50 65 Q43 66 36 58 Z', '#f6f1e6', 1) +
    L('M36 58 Q36 72 42 84 Q46 96 50 99 Q54 96 58 84 Q64 72 64 58', 1.6) +
    L('M44 70 Q46 82 49 92 M50 68 L50 94 M56 70 Q54 82 51 92', 0.9, 'opacity=".55"') +
    L('M42 60 q8 -4 16 0', 1.8) +
    `<g opacity=".8"><rect x="66" y="80" width="22" height="18" fill="#d9c08f" stroke="${INK}" stroke-width="1.2"/>` + L('M66 86 h22 M66 92 h22 M73 80 v18 M80 80 v18', 0.7) + `<circle cx="73" cy="86" r="2.4" fill="${INK}"/><circle cx="80" cy="92" r="2.4" fill="#f4efe4" stroke="${INK}" stroke-width=".8"/></g>`
};

ART.gisin = () =>
  `<circle cx="50" cy="40" r="30" fill="#b8892f" opacity=".16" filter="url(#wash)"/><circle cx="50" cy="40" r="27" fill="none" stroke="#b8892f" stroke-width="1.6" opacity=".7"/>` +
  F('M8 100 Q10 70 50 66 Q90 70 92 100 Z', '#e9e1cf', 0.95, 'filter="url(#wash)"') + L('M10 100 Q12 71 50 67 Q88 71 90 100', 2) +
  [[24, 84], [36, 92], [62, 90], [76, 82], [50, 96]].map(([x, y], k) => `<circle cx="${x}" cy="${y}" r="3.2" fill="${k % 2 ? '#f6f1e6' : INK}" stroke="${INK}" stroke-width=".8"/>`).join('') +
  F('M26 40 Q24 70 30 92 L36 92 Q32 70 34 44 Z', INK, 0.8, 'filter="url(#brush)"') + F('M74 40 Q76 70 70 92 L64 92 Q68 70 66 44 Z', INK, 0.8, 'filter="url(#brush)"') +
  face(50, 44, 16, 18, '#f1e9d8') +
  F('M34 40 Q34 22 50 21 Q66 22 66 40 Q60 30 50 30 Q40 30 34 40 Z', INK, 0.9) + `<circle cx="50" cy="19" r="4.5" fill="${INK}"/>` + L('M42 18 L58 20', 1.6, 'stroke="#b8892f"') +
  L('M40 44 q4 -2 8 0', 1.5) + L('M52 44 q4 -2 8 0', 1.5) + `<circle cx="44" cy="45.5" r="1.3" fill="#b8892f"/><circle cx="56" cy="45.5" r="1.3" fill="#b8892f"/>` +
  F('M40 54 Q42 68 50 80 Q58 68 60 54 Q55 59 50 58 Q45 59 40 54 Z', '#f6f1e6', 1) + L('M40 54 Q42 68 50 80 Q58 68 60 54', 1.4) + L('M46 60 Q48 70 50 76 M54 60 Q52 70 50 76', 0.8, 'opacity=".5"') +
  L('M6 70 q8 -6 16 0 q8 6 16 0 M66 72 q8 -6 16 0 q8 6 14 0', 1.4, 'opacity=".55"');

export function portrait(id) {
  return `<svg viewBox="0 0 100 100" class="por" role="img" aria-hidden="true"><circle cx="50" cy="52" r="47" fill="url(#halo)"/>`
    + `<path d="M84 30 A40 40 0 1 0 90 52" fill="none" stroke="${INK}" stroke-width="6.5" stroke-linecap="round" opacity=".16" filter="url(#enso)"/>`
    + `<g filter="url(#dry)"><g filter="url(#brush)">${ART[id]()}</g></g></svg>`;
}
