# 돌쇠 인사말 다시 녹음 의뢰서 (제미나이용)

돌쇠의 대국 시작 인사말에서 바둑을 게임 이름인 수담으로 바꿨습니다. 예전 녹음은 바둑이라고 말하므로 `assets/voice/opp/index.json`에서 빼 두었습니다. 새 문장으로 네 언어를 다시 녹음해 주세요(4개 파일).

## 녹음할 파일 (4개)

| 파일 | 대사 |
|---|---|
| `dolsoe-hello-ko.mp3` | 도끼질이나 수담이나 세게 내리치면 그만이오. |
| `dolsoe-hello-en.mp3` | Sudam or firewood, you just swing hard. |
| `dolsoe-hello-ja.mp3` | 斧も手談も、強く振り下ろせばいい。 |
| `dolsoe-hello-zh.mp3` | 砍柴也好，手谈也好，使劲砍下去就行。 |

- 수담은 한국어 수담, 영어 Sudam(수담), 일본어 手談(しゅだん), 중국어 手谈(shǒután)으로 읽습니다.

## 목소리와 형식 (기존 돌쇠 녹음과 같게)
- 기존 돌쇠 녹음과 같은 목소리: 30대 나무꾼, 크고 거친 가슴 소리, 쾌활하고 조금 허세 섞인 말투.
- 모노, MP3 128 kbps, 48 kHz, 잔향과 음악 없이, 3초 안쪽, 피크 -3 dBFS.

## 작업 방식
- `assets/voice-dolsoe-hello` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- 기존 `dolsoe-hello-*.mp3` 네 파일을 새 녹음으로 덮어쓰고, `assets/voice/opp/index.json`에 네 파일 이름을 다시 넣습니다.
- `assets/voice/opp/` 밖의 파일은 건드리지 않습니다.
