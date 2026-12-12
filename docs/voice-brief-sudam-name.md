# 수담 이름 맞추기 다시 녹음 의뢰서 (제미나이용)

게임 안 인물들이 이 놀이를 바둑이 아니라 수담이라고 부르도록 바꿨습니다. 예전 녹음은 바둑이라고 말하므로 목록 파일(index.json)에서 빼 두었습니다. 아래 두 대사를 네 언어로 다시 녹음해 주세요(8개 파일).

## 1. 돌쇠 인사말 (assets/voice/opp/)


| 파일 | 대사 |
|---|---|
| `dolsoe-hello-ko.mp3` | 도끼질이나 수담이나 세게 내리치면 그만이오. |
| `dolsoe-hello-en.mp3` | Sudam or firewood, you just swing hard. |
| `dolsoe-hello-ja.mp3` | 斧も手談も、強く振り下ろせばいい。 |
| `dolsoe-hello-zh.mp3` | 砍柴也好，手谈也好，使劲砍下去就行。 |

- 수담은 한국어 수담, 영어 Sudam(수담), 일본어 手談(しゅだん), 중국어 手谈(shǒután)으로 읽습니다.

## 2. 박 훈장, 첫 대국에서 졌을 때 (assets/voice/tutor/)

| 파일 | 대사 |
|---|---|
| `tut-lose-ko.mp3` | 괜찮네. 수담은 지면서 느는 법일세. 다시 두어 보세. |
| `tut-lose-en.mp3` | No matter. At sudam, one grows by losing. Let us play again. |
| `tut-lose-ja.mp3` | かまわぬ。手談は負けて強くなるものじゃ。もう一局打とう。 |
| `tut-lose-zh.mp3` | 没关系。手谈是输着输着才长进的。再下一盘吧。 |

- 박 훈장은 기존 녹음과 같은 Gemini TTS `Orus` 목소리, 차분하고 따뜻한 50대 서당 훈장 말투. 형식은 기존 박 훈장 녹음과 같게(모노, MP3 128 kbps, 48 kHz, 피크 -3 dBFS, 앞뒤 무음 50 ms).

## 돌쇠 목소리와 형식 (기존 돌쇠 녹음과 같게)
- 기존 돌쇠 녹음과 같은 목소리: 30대 나무꾼, 크고 거친 가슴 소리, 쾌활하고 조금 허세 섞인 말투.
- 모노, MP3 128 kbps, 48 kHz, 잔향과 음악 없이, 3초 안쪽, 피크 -3 dBFS.

## 작업 방식
- `assets/voice-sudam-name` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- 기존 `dolsoe-hello-*.mp3`와 `tut-lose-*.mp3`를 새 녹음으로 덮어쓰고, 각 폴더의 `index.json`에 파일 이름을 다시 넣습니다.
- `assets/voice/opp/`와 `assets/voice/tutor/` 밖의 파일, `lines.json`의 문장은 건드리지 않습니다.
