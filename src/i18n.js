// Languages: Korean is the source. Page text carries data-t keys (index.html), code text uses t('key').
// Translations live in src/lang/<code>.js as { html, attr, js }.
import en from './lang/en.js';
import ja from './lang/ja.js';
import zh from './lang/zh.js';

export const LANGS = [['ko', '한국어'], ['en', 'English'], ['ja', '日本語'], ['zh', '中文']];
const PACKS = { en, ja, zh };

// Korean source for text made in code
const KO = {
  'deny.side': '내 쪽에만 놓을 수 있어요', 'deny.foeLand': '상대의 집에는 놓을 수 없어요', 'deny.foeInfl': '상대 세력이 강한 곳이에요',
  'deny.king': '상대 왕 가까이에는 놓을 수 없어요', 'deny.near': '적 병사와 너무 가까워요', 'deny.hold': '옮기려면 무리를 두 번 톡톡 눌러 고른 뒤 여기를 누르세요.', 'charge.none': '상대 진영에서 왕 가까이 있는 우리 병사가 없어요', 'end.watch': '엔딩 보기', 'end.again': '엔딩 다시 보기', 'end.skip': '건너뛰기', 'end.home': '처음 화면으로', 'end.1': '마지막 돌이 놓이자, 봉우리를 덮던 안개가 걷혔다.', 'end.3': '수담(手談), 손으로 나누는 대화. 그대는 이제 이 판의 모든 이와 이야기를 나누었다.', 'end.4': '이제 자네가 가르칠 차례일세.', 'end.5': '끝까지 두어 주셔서 고맙습니다.', 'end.rec': '다섯 상대에게 거둔 승리 {w}번, 별 {s}개', 'study.pz': '판이 멈춰 있습니다. 천천히 살펴보고 두면 시간이 흐릅니다.', 'study.ls': '표시한 곳을 누르면 이어집니다.', 'pz.autoHint': '이번에는 처음부터 훈수를 보여 드립니다.', 'pz.skip': '이 단계 건너뛰기', 'ms.kingFell': '내 왕이 무너졌습니다.', 'scen.skipped': '건너뜀', 'scen.nextUp': '이어서 할 단계', 'opt.title': '설정', 'opt.sound': '소리', 'opt.music': '음악', 'opt.sfx': '효과음과 목소리', 'opt.vib': '진동', 'opt.on': '켜짐', 'opt.off': '꺼짐', 'opt.reset': '기록 지우기', 'opt.resetAsk': '익히기와 혼자서 기록, 상대들이 기억한 내 버릇을 모두 지웁니다. 한 번 더 누르면 지워집니다.', 'opt.resetDone': '기록을 지웠습니다.', 'opt.about': '정보', 'opt.privacy': '이 게임은 개인정보를 모으거나 밖으로 보내지 않습니다. 진행 기록과 설정은 이 기기 안에만 저장됩니다.', 'opt.ppol': '개인정보 처리방침', 'opt.oss': '사용한 공개 소프트웨어와 글꼴', 'opt.ver': '버전 {v}', 'back.exit': '한 번 더 누르면 종료합니다', 'hint.tap': '꾹 누르고 있어야 병사가 모여 낙관이 찍힙니다', 'hint.tap.pc': '누른 채 잠깐 기다려야 병사가 모여 낙관이 찍힙니다', 'pro.1': '안개 낀 봉우리 아래, 산골 서당에 수담을 배우러 온 첫날.', 'pro.2': '박 훈장은 마당을 쓸던 동자승 동이를 불러 맞은편에 앉혔다.', 'pro.3': '말로 다투지 말고 손으로 이야기해 보게. 그것이 수담(手談)일세.', 'pro.go': '대국 시작', 'scene.go': '판 앞에 앉기', 'learn.next': '이어서', 'grad.day': '서당을 나서며', 'grad.no': '그 뒤', 'grad.count': '닷새 가운데 {n}일', 'grad.tag': '작별', 'grad.card': '박 훈장과 작별하고 혼자서로', 'grad.locked': '닷새를 마치면 열립니다', 'grad.1': '닷새가 지나자 박 훈장은 더 일러 줄 것이 없다고 했다.', 'grad.2': '문을 나서며 돌아보니 뒷산 봉우리는 여전히 안개에 잠겨 있었다.', 'deny.here': '여기에는 놓을 수 없어요',
  'deny.mount': '산에는 낙관을 찍을 수 없어요', 'deny.stone': '돌밭에는 낙관을 찍을 수 없어요',
  cool: '붓을 고르는 중', cap: '병력이 가득 찼고, 교대해 올 병사도 없어요', noki: '기가 부족해요', far: '원정: 기가 1.5배 듭니다',
  'hint.pale': '옅은 낙관: 병사들이 분대를 이뤄 스스로 판단합니다. 공격, 포위, 집 허물기, 왕 수비 중 가장 나은 것을 고릅니다',
  'hint.relief': '병력이 가득 차면 뒤쪽에서 쉬던 병사가 새 낙관으로 교대해 옵니다',
  'hint.dark': '진한 낙관: 병사들이 이 자리를 지킵니다. 오래 누를수록 병사가 많이 나옵니다',
  "hint.pale.pc": "옅은 낙관: 병사들이 분대를 이뤄 스스로 판단합니다. 공격, 포위, 집 허물기, 왕 수비 중 가장 나은 것을 고릅니다",
  "hint.dark.pc": "진한 낙관: 병사들이 이 자리를 지킵니다. 오래 누를수록 병사가 많이 나옵니다",
  "pc.title": "PC 조작",
  "pc.l": "왼쪽 누르고 떼기",
  "pc.lD": "진한 낙관 (지킴)",
  "pc.r": "고른 뒤 갈 곳 더블클릭",
  "pc.rD": "싸우며 옮기기",
  "pc.drag": "왼쪽 누른 채 끌기",
  "pc.dragD": "진 치기",
  "pc.hold": "더블클릭 (누른 채 끌기)",
  "pc.holdD": "둘레 병사 옮기기",
  "pc.dbl": "상대 왕 더블클릭",
  "pc.dblD": "돌격",
  "learn.done": "익히기를 모두 마쳤습니다",
  "learn.doneNote": '이제 혼자서에서 동이부터 국수까지 네 명과 겨뤄 보세요.',
  "learn.toSolo": "혼자서로",
  "rv.1": "네 명을 모두 이겼구나.",
  "rv.2": "구름 너머, 아무도 본 적 없는 판이 펼쳐집니다.",
  "rv.go": "대국을 청하기",
  "rv.later": "나중에",
  "rv.call": "구름 너머로",
  "opp.starRule": "이기면 ★, 30점 차 ★★, 80점 차나 왕을 꺾으면 ★★★",
  "net.wait": "상대를 기다립니다",
  "net.left": "상대가 나갔습니다",
  "net.full": "방이 찼습니다",
  "net.fail": "연결이 끊겼습니다",
  "net.sideL": "왼쪽 진영에서 둡니다",
  "net.sideR": "오른쪽 진영에서 둡니다",
  "res.resign": "기권으로 대국이 끝났습니다",
  "res.left": "상대가 나가 대국이 끝났습니다",
  "net.back": "다시 연결되었습니다",
  "net.away": "상대의 연결이 끊겼습니다. 잠시 기다립니다",
  "net.peerBack": "상대가 돌아왔습니다",
  "net.retry": "연결이 끊겨 다시 연결하는 중입니다",
  "net.stall": "상대 쪽에서 판이 멈췄습니다. 잠시 기다립니다",
  "res.lost": "이쪽의 연결이 끊기거나 판이 멈춰 대국이 끝났습니다",
  "n.title": "둘이서",
  "n.signL": "온라인 대국은 Google 계정으로 로그인해야 합니다. 서버에는 계정을 알아볼 수 없게 바꾼 값과 별명만 저장합니다.",
  "n.dev": "개발용 로그인",
  "n.nickL": "대국에서 쓸 별명 (2~12자)",
  "n.ok": "정하기",
  "n.who": "{nick} 님",
  "n.make": "방 만들기",
  "n.join": "방 코드로 들어가기",
  "n.code": "방 코드",
  "n.room": "방 코드 <b>{code}</b> 상대에게 알려 주세요. 상대가 들어오면 바로 시작합니다.",
  "n.rename": "별명 바꾸기",
  "n.out": "로그아웃",
  "n.delete": "계정 삭제",
  "n.deleteAsk": "계정과 별명을 지웁니다. 한 번 더 누르면 지워집니다.",
  "n.deleted": "계정을 지웠습니다",
  "n.noServer": "온라인 서버에 연결할 수 없습니다",
  "n.loading": "연결하는 중입니다",
  "n.appSoon": "앱에서의 Google 로그인은 준비 중입니다",
  "n.err.length": "별명은 2~12자여야 합니다",
  "n.err.chars": "별명에는 글자, 숫자, 밑줄만 쓸 수 있습니다",
  "n.err.banned": "쓸 수 없는 별명입니다",
  "n.err.taken": "이미 있는 별명입니다",
  "n.err.soon": "별명은 30일에 한 번 바꿀 수 있습니다",
  "n.err.token": "로그인에 실패했습니다",
  "n.err.login": "다시 로그인해 주세요",
  "n.err.self": "같은 계정으로는 들어갈 수 없습니다",
  "n.peer": "상대: {nick}",
  "rvw.head": "{name}의 복기",
  "star.next2": "다음 별: 30점 차 이상으로 이기기 (이번 {m}점 차)",
  "star.next3": "다음 별: 80점 차 이상으로 이기거나 왕 꺾기 (이번 {m}점 차)",
  "star.full": "별 셋을 모두 받았습니다",
  "res.again": "다시 두기",
  "res.same": "같은 지형",
  "res.newMap": "새 지형",
  "res.replay": "승부처에서 다시 두기",
  "dm.kingLead": "{lead}점 앞섰지만 왕이 무너졌습니다. 상대가 왕의 {dir}에서 들어왔습니다. 남은 시간 {t}, 왕이 다치기 전으로 돌아가 막아 볼 수 있습니다.",
  "dm.king": "왕이 무너졌습니다. 상대가 왕의 {dir}에서 들어왔습니다. 남은 시간 {t}, 왕이 다치기 전으로 돌아가 막아 볼 수 있습니다.",
  "dm.dir.river": "강 쪽",
  "dm.dir.back": "뒤쪽",
  "dm.dir.side": "옆쪽",
  "dm.lead": "남은 시간 {t}에는 {m}점 앞서 있었습니다. 그때로 돌아가 다시 둘 수 있습니다.",
  "dm.swing": "남은 시간 {t}부터 20초 사이에 {m}점이 상대에게 넘어갔습니다. 그 직전으로 돌아가 다시 둘 수 있습니다.",
  "dm.start": "남은 시간 {t}, 승부처에서 다시 둡니다",
  "dm.practice": "승부처에서 다시 둔 연습 대국이라 기록과 별에는 넣지 않습니다.",
  "rvw.plan-creep": "{t} 집을 다 짓고 왕 쪽으로 다가갔습니다.",
  "rvw.plan-rush": "{t} 다리목으로 한꺼번에 돌격했습니다.",
  "rvw.plan-wall": "{t}부터 울타리를 먼저 두르며 집을 굳혔습니다.",
  "rvw.plan-cut": "{t}부터 멀리 나온 무리를 끊으려고 기다렸습니다.",
  "rvw.plan-feint": "{t} 한쪽 강가에 분대를 보여 주었습니다.",
  "rvw.plan-expand": "{t} 빈 땅을 넓히는 데 힘을 쏟았습니다.",
  "rvw.read-raider": "{t} 강을 자주 건너는 것을 보고, 건너온 무리를 끊는 쪽으로 바꿨습니다.",
  "rvw.read-turtle": "{t} 왕 곁에 병사를 모아 두는 것을 보고, 빈 땅을 넓혔습니다.",
  "rvw.read-builder": "{t} 벽을 많이 긋는 것을 보고, 그 안쪽 빈 땅으로 분대를 보냈습니다.",
  "rvw.remember-raider": "지난 판들에서 강을 자주 건너던 것을 기억하고 처음부터 대비했습니다.",
  "rvw.remember-turtle": "지난 판들에서 왕 곁을 두텁게 지키던 것을 기억하고 처음부터 땅을 넓혔습니다.",
  "rvw.remember-builder": "지난 판들에서 벽을 많이 긋던 것을 기억하고 처음부터 안쪽을 노렸습니다.",
  "rvw.pincer0": "{t} 왕 곁이 비어 있어 양쪽에서 협공했습니다.",
  "rvw.pincer": "{t} 왕 곁에 병사가 {def}명뿐이라 양쪽에서 협공했습니다.",
  "rvw.feint": "{t} 한쪽을 위협한 뒤 반대쪽으로 진짜 공격을 보냈습니다.",
  "rvw.last": "{t} 뒤지고 있어서 남은 힘을 모두 왕에게 보냈습니다.",
  "hud.sente": "선",
  "tbl.komi": "덤",
  "map.eye": "대국 준비",
  "map.title": "지도 고르기",
  "sente.solo": "도전하는 {team}이 선을 잡고 덤 없이 둡니다. 금빛 선이 {team} 쪽부터 집을 셉니다.",
  "sente.nigiri": "돌을 가려 {team}이 선을 잡았습니다. 금빛 선이 {team} 쪽부터 집을 셉니다.",
  "sente.lost": "지난 판에 진 {team}이 선을 잡습니다.",
  "sente.test": "{team}이 선입니다.",
  "sente.komi": "{other}은 덤 {komi}집을 받습니다.",
  "map.cloud-peaks": "운해",
  "title.learn": "{n} / {total} 단계",
  "mapn.0": "청산유수",
  "mapn.1": "만학천봉",
  "mapn.2": "송풍계곡",
  "mapn.3": "추강만리",
  "mapn.4": "운무산방",
  "mapn.5": "춘강월야",
  "mapn.6": "설중한림",
  "mapn.7": "백운심처",
  "deny.short": "여기에는 놓을 수 없어요",
  "map.use": "이 지도로",
  "learn.step": "{n} / {total}",
  "praise.0": "좋아요",
  "praise.1": "그렇죠",
  "praise.2": "잘했어요",
  "praise.3": "바로 그거예요",
  "praise.4": "멋져요",
  "cheer.0": "훌륭해요!",
  "cheer.1": "잘했어요!",
  "cheer.2": "좋아요!",
  "cheer.3": "해냈어요!",
  charge: '{n}명이 상대 왕에게 돌격', atari: '단수! {n}명이 둘러싸였습니다', captured: '{team}이 {n}명을 통째로 잡았습니다',
  minLeft: '{m}분 남았습니다', sec30: '30초 남았습니다',
  'opp.draw': '비겼구려. 한 판 더 두세.', 'opp.next': '다음 상대: {name} ({role})', 'opp.play': '{name}에게 도전',
  'res.draw': '두 나라의 점수가 같습니다', 'res.win2p': '{who} 승리', 'res.win': '승리', 'res.lose': '패배', 'res.drawBig': '무승부',
  'res.king': '{who}이 {loser} 왕의 기력을 모두 꺾었습니다', 'res.time': '3분이 지나 집과 포로를 셉니다',
  'sc.ok': '{title} 성공', 'sc.fail': '{title} 실패', 'sc.goal': '목표: {goal}', 'sc.next': '다음 단계', 'sc.tip': '요령: {tip}', 'scp.cross': '강 건넌 병사 {n} / {b}',
  'hud.terr': '집', 'hud.meta': '병사 {n}/{cap}', 'hud.pri': '포로 {n}', 'hud.relief': '교대 {n}', 'hud.flag': '깃발 {n}', 'hud.kiRate': '기 +{r}/초', 'cue.charge': '왕에게 돌격', 'gd.move': '두 번 톡톡, 두 번째에 누른 채 끌기', 'gd.move.pc': '두 번 클릭, 두 번째에 누른 채 끌기', 'cue.move': '옮기기', 'deny.nomove': '이 둘레에 옮길 병사가 없어요', 'hint.move': '옮기는 무리는 강을 만나면 다리나 여울로 돌아갑니다. 상대 왕을 두 번 톡톡 누르면 왕 가까이 있는 병사가 돌격합니다', 'hint.pick': '무리를 골랐어요. 갈 곳을 누르면 가고, 두 번 톡톡 누르면 싸우며 가요. 상대 왕을 누르면 돌격해요', 'hint.atk': '싸우며 옮기기: 가는 길에 만나는 적과 싸우며 갑니다', 'cue.atk': '싸우며 옮기기', 'hold.cap': '병력이 가득 찼어요', 'hold.ki': '기가 부족해요', 'hint.foeLand': '상대 집 안에서는 우리 병사가 쉽게 쓰러집니다. 내 집 안에서는 더 잘 버팁니다', 'hud.goal': '목표',
  'title.play': '상대 {total}명과 겨루기', 'title.playBeat': '상대 {total}명 중 {beat}명을 이김',
  'ros.lockRole': '앞 상대를 이기면', 'ros.about': '{name} · {role}  {about}  (전적 {w}승 {l}패)', 'ros.aboutNew': '{name} · {role}  {about}',
  'ros.lockAbout': '{name}을(를) 이기면 만날 수 있습니다.', 'ros.hiddenRole': '네 명을 모두 이기면', 'ros.hiddenAbout': '네 명을 모두 이기면 수담의 신이 기다립니다.', 'ros.wins': '이긴 상대 {beat} / {total}',
  'set.eyeAi': '대국 준비', 'set.eye2p': '둘이서 대국 준비', 'set.titleAi': '컴퓨터와 대국', 'set.title2p': '한 기기로 마주 앉아', 'set.vs': '{name}에게 도전',
  'set.me': '내 색', 'set.opp': '상대 색', 'set.left': '왼쪽 색', 'set.right': '오른쪽 색', 'set.map': '지도 {seed}', 'set.similar': '{a}: {b}과 비슷해서 고를 수 없어요',
  'scen.locked': '앞 단계를 마치면 열립니다', 'scen.no': '{i}단계 · {tag}', 'scen.goal': '목표 · {goal}', 'scen.time': '제한 시간 {time}',
  'rules.page': '{n}쪽', 'rules.close': '덮기', 'rules.next': '다음 ›', 'snd.off': '소리 끄기', 'snd.on': '소리 켜기',
  'tbl.terr': '집', 'tbl.pri': '포로', 'tbl.score': '점수', 'tbl.dead': '갇힌 병사 {n}',
  team0: '홍군', team1: '청군', seal: '진', logo: '수담', doctitle: '수담 · 실시간 바둑',
  tn0: '청군', tn1: '홍군', tn2: '황군', tn3: '녹군', tn4: '자군', tn5: '갈군',
  pig0: '쪽빛', pig1: '주홍', pig2: '송화', pig3: '청록', pig4: '자주', pig5: '대자', pig6: '연지', pig7: '하늘',
  lv1: '입문', lv2: '초급', lv3: '중급', lv4: '상급', lv5: '고수', lv6: '신', 'gd.tap2': '두 번 톡톡', 'gd.tap2.pc': '두 번 클릭', 'gd.press': '여기를 꾹 눌렀다 떼기', 'gd.flick': '꾹 누른 채 튕기듯 떼기', 'gd.flick.pc': '오른쪽 단추로 눌렀다 떼기', 'gd.path': '점선을 따라 긋기', 'scp.terr': '집 {a} / {b}', 'scp.pri': '포로 {a} / {b}', 'scp.left': "남은 적 {n}", 'scp.moves': "남은 수 {n}", 'scp.alive': '살아남은 병사 {n} / {b}', 'scp.hp': '왕 기력 {n}, 끝까지 지키기', 'scp.ehp': '상대 왕 기력 {n}, 50 이하로',   'sq.king': '왕 돌격', 'sq.hunt': '포위', 'sq.raid': '집 허물기', 'sq.defend': '왕 수비', 'sq.join': '합류', 'sq.rally': '집결'
};

const pick = () => {
  try { const s = localStorage.getItem('sudam.lang'); if (s && (s === 'ko' || PACKS[s])) return s; } catch (_) { /* storage unavailable */ }
  const q = new URLSearchParams(location.search).get('lang'); if (q && (q === 'ko' || PACKS[q])) return q;
  for (const l of navigator.languages || [navigator.language || 'ko']) { const c = (l || '').slice(0, 2).toLowerCase(); if (c === 'ko' || PACKS[c]) return c; }
  return 'en';
};
let lang = pick();
export const getLang = () => lang;

const fill = (s, v) => v ? s.replace(/\{(\w+)\}/g, (_, k) => (v[k] === undefined ? '' : v[k])) : s;
export function t(key, v) { const P = PACKS[lang]; const s = (P && P.js[key]) || KO[key] || key; return fill(s, v); }
// text that lives in data files (scenarios, opponents): Korean in the file, translations in the packs
export function tx(key, ko, v) { const P = PACKS[lang]; return fill((P && P.js[key]) || ko, v); }

// the rulebook explains the controls for the device in hand: these replace the touch wording when a mouse is in use
const PC_HTML = {
 "ko": {
  "k044": "떼면 그 자리를 지킨다",
  "k047": "병사가 더 많이",
  "k049": "누른 만큼 병사가 나온다",
  "k050": "빈 땅을 마우스로 누르고 있으면 낙관이 찍히고, 누르는 동안 박자에 맞춰 병사가 늘어납니다.",
  "k051": "<b>진한 낙관</b>: 단추를 놓으면 병사들이 낙관 둘레에 모여 그 자리를 지킵니다. 다가오는 적은 둘레의 병사들이 맞서 싸웁니다.",
  "k056": "누른 채 끌면 선이 된다",
  "k057": "왼쪽 단추를 누른 채 마우스를 끌면 붓이 지나간 자리를 따라 병사들이 늘어서고, 그 자리를 지킵니다. 다가온 적만 상대합니다.",
  "k065": "내 무리를 <b>더블클릭</b>하면 골라집니다. 이어서 <b>갈 곳을 클릭</b>하면 무리 모양 그대로 행군하고, 끌어다 놓으면 놓은 곳으로 갑니다. 갈 곳을 <b>더블클릭</b>하면 가는 길의 적과 싸우며 갑니다. 다시 클릭하거나 Esc를 누르면 풀립니다.",
  "k067": "<b>상대 왕을 더블클릭</b>하면 상대 진영에서 왕 가까이 있는 내 병사가 모두 여러 방향에서 왕을 에워싸며 <b>돌격</b>합니다. 무리를 고른 뒤 상대 왕을 클릭해도 그 무리가 돌격합니다.",
  "k128": "눌렀다 떼기",
  "k130": "고른 뒤 갈 곳 더블클릭",
  "k132": "왼쪽 단추를 누른 채 끌기",
  "k134": "더블클릭, 갈 곳 클릭",
  "k136": "상대 왕을 더블클릭",
  "k139": "위쪽 가운데 ‖ 버튼 또는 Esc 키"
 },
 "en": {
  "k044": "Release: they hold",
  "k047": "More soldiers",
  "k049": "Hold longer, raise more",
  "k050": "Hold a mouse button on empty ground to set a seal; soldiers appear on the beat while you hold.",
  "k051": "<b>Dark seal</b>: release the button and the soldiers gather round the seal and hold that spot. Enemies that come close are met by the soldiers around it.",
  "k056": "Drag with the button held to draw a wall",
  "k057": "Hold the left button and drag the mouse: soldiers line up along your brush stroke and hold the line, engaging only enemies that come close.",
  "k065": "<b>Double-click a band of yours</b> to pick it. Then <b>click where it should go</b> and it marches there, or drag it and let go. <b>Double-click</b> the spot and it fights its way there. Click it again or press Esc to let it go.",
  "k067": "<b>Double-click the enemy king</b> and your soldiers near him on his side close in from several sides in a <b>charge</b>. A picked band charges too when you click the enemy king.",
  "k128": "Hold a button, release",
  "k130": "Pick, then double-click the spot",
  "k132": "Left button drag",
  "k134": "Double-click, then click the spot",
  "k136": "Double-click the enemy king",
  "k139": "‖ button at top centre, or the Esc key"
 },
 "ja": {
  "k044": "離すとその場を守る",
  "k047": "兵が多く出る",
  "k049": "押した分だけ兵が出る",
  "k050": "空き地でマウスのボタンを押し続けると落款が押され、押している間、拍子に合わせて兵が増えます。",
  "k051": "<b>濃い落款</b>：ボタンを離すと、兵は落款のまわりに集まってその場を守ります。近づく敵には、まわりの兵が立ち向かいます。",
  "k056": "ボタンを押したまま引くと線になる",
  "k057": "左ボタンを押したままマウスを引くと、筆の跡に沿って兵が並び、その場を守ります。近づいた敵とだけ戦います。",
  "k065": "味方の群れを<b>ダブルクリック</b>すると選ばれ、まわりに墨の輪が出ます。続けて<b>行き先をクリック</b>すると形を保ったまま行軍し、押したまま引いて放すと放した所へ向かいます。行き先を<b>ダブルクリック</b>すると、途中で出会う敵と戦いながら進みます。もう一度クリックするか Esc で解けます。",
  "k067": "<b>相手の王をダブルクリック</b>すると、相手の陣で王の近くにいる味方の兵がいくつもの方向から王を囲んで<b>突撃</b>します。選んだ群れで相手の王をクリックしても突撃します。",
  "k128": "ボタンで押して離す",
  "k130": "選んでから行き先をダブルクリック",
  "k132": "左ボタンでドラッグ",
  "k134": "ダブルクリック、行き先をクリック",
  "k136": "相手の王をダブルクリック",
  "k139": "上中央の ‖ ボタン、または Esc キー"
 },
 "zh": {
  "k044": "松开则守住此地",
  "k047": "士兵越多",
  "k049": "按多久出多少兵",
  "k050": "在空地上按住鼠标键会盖上落款，按住期间士兵随节拍增加。",
  "k051": "<b>浓落款</b>：松开按键，士兵聚在落款周围守住此地。靠近的敌人由周围的士兵迎战。",
  "k056": "按住键拖动即成线",
  "k057": "按住左键拖动鼠标，士兵会沿着笔迹排开并守住阵地，只与靠近的敌人交战。",
  "k065": "<b>双击我方队伍</b>即可选中，周围出现墨圈。接着<b>点击目的地</b>，队伍保持队形行军过去；按住拖到目的地松开，队伍就走向那里。<b>双击</b>目的地，队伍会边走边与途中遇到的敌人交战。再点击或按 Esc 即可取消。",
  "k067": "<b>双击对方的王</b>，对方阵地里靠近王的我方士兵会从多个方向包围并<b>冲锋</b>。选中队伍后点击对方的王，该队伍也会冲锋。",
  "k128": "按住按键后松开",
  "k130": "选中后双击目的地",
  "k132": "左键拖动",
  "k134": "双击，再点击目的地",
  "k136": "双击对方的王",
  "k139": "上方中间的 ‖ 按钮，或 Esc 键"
 }
};
let pcMode = false;
export function setPCMode(on) { if (pcMode === !!on) return; pcMode = !!on; applyDom(); }
export function applyDom() {
  document.documentElement.lang = lang;
  const P = PACKS[lang];
  document.querySelectorAll('[data-t]').forEach((el) => {
    if (el.dataset.ko === undefined) el.dataset.ko = el.innerHTML;
    const pc = pcMode && PC_HTML[lang] && PC_HTML[lang][el.dataset.t];
    el.innerHTML = pc || (P && P.html[el.dataset.t]) || el.dataset.ko;
  });
  document.querySelectorAll('[data-ta]').forEach((el) => {
    const a = el.hasAttribute('aria-label') ? 'aria-label' : 'title';
    if (el.dataset.koa === undefined) el.dataset.koa = el.getAttribute(a) || '';
    el.setAttribute(a, (P && P.attr[el.dataset.ta]) || el.dataset.koa);
  });
  document.title = t('doctitle');
}
export function setLang(code) { lang = code; try { localStorage.setItem('sudam.lang', code); } catch (_) { /* ignore */ } applyDom(); }
