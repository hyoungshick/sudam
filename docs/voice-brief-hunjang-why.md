# 박 훈장 새 대사 녹음 의뢰서 (제미나이용)

익히기 첫 대국을 고쳤습니다. 박 훈장이 동작을 가르칠 때 그 동작이 왜 좋은지를 상황에 맞춰 말하도록 대사를 더했고, 대국 전 이야기 화면에서 박 훈장이 동이에게 하는 말도 목소리로 들려주려 합니다. 새 대사 다섯 개를 네 언어로 녹음해 주세요(20개 파일).

## 녹음할 파일 (20개)
대사는 아래 표의 문장을 그대로 읽어 주세요. 표의 문장은 현재 `assets/voice/tutor/lines.json`과 같습니다.

| 파일 | 대사 |
|---|---|
| `pro-3-ko.mp3` | 말로 다투지 말고 손으로 이야기해 보게. 그것이 수담일세. |
| `pro-3-en.mp3` | Do not argue with words; talk with your hands. That is sudam. |
| `pro-3-ja.mp3` | 言葉で争わず、手で語り合いなされ。それが手談じゃ。 |
| `pro-3-zh.mp3` | 不要用嘴争，用手来交谈。这就是手谈。 |
| `tut-guard-ko.mp3` | 동이 무리가 왕 쪽으로 오네. 진한 낙관은 그 자리를 버티며 지키니, 왕과 적 사이에 찍어 막게. |
| `tut-guard-en.mp3` | Dongi's band is heading for your king. A dark seal stays put and holds its ground, so set one between your king and them. |
| `tut-guard-ja.mp3` | トンイの兵が王に迫っておる。濃い落款はその場に踏みとどまって守るから、王と敵の間に押して防ぐのじゃ。 |
| `tut-guard-zh.mp3` | 童伊的兵马朝你的王来了。深落款会守在原地，把它按在王和敌兵之间挡住他们。 |
| `tut-guard_ok-ko.mp3` | 그렇지. 진한 낙관은 성벽처럼 그 자리를 버티네. |
| `tut-guard_ok-en.mp3` | That's it. A dark seal holds its place like a wall. |
| `tut-guard_ok-ja.mp3` | そうじゃ。濃い落款は城壁のようにその場を守る。 |
| `tut-guard_ok-zh.mp3` | 对了。深落款会像城墙一样守住原地。 |
| `tut-cmd_full-ko.mp3` | 병력이 거의 다 찼네. 더 찍을 수 없을 땐 있는 병사를 모아 쓰게. 강 건너 동이 땅을 꾹 누르고 있게. |
| `tut-cmd_full-en.mp3` | Your army is nearly full. When you can't place more, use the soldiers you have. Press and hold on Dongi's land across the river. |
| `tut-cmd_full-ja.mp3` | 兵がほぼいっぱいじゃ。もう置けぬときは、今いる兵を集めて使うのじゃ。川向こうのトンイの地をぐっと押し続けなされ。 |
| `tut-cmd_full-zh.mp3` | 兵力快满了。放不下更多时，就把已有的兵集合起来用。在河对岸童伊的地盘上按住不放。 |
| `tut-h_full-ko.mp3` | 병사가 가득하네. 모아서 두 번 누르면 돌격일세. |
| `tut-h_full-en.mp3` | Your army is full. Gather them, then tap twice to charge. |
| `tut-h_full-ja.mp3` | 兵がいっぱいじゃ。集めて二度押せば突撃じゃ。 |
| `tut-h_full-zh.mp3` | 兵已满了。集合后点两下就是冲锋。 |

- `pro-3`: 대국 전 이야기 화면에서 박 훈장이 동이와 플레이어에게 하는 말. 천천히, 조금 엄숙하게.
- `tut-guard`: 동이 무리가 처음 왕에게 다가올 때. 다급하지 않게, 가르치는 말투로.
- `tut-cmd_full`, `tut-h_full`: 병력이 가득 찼을 때.

## 목소리와 형식 (기존 녹음과 같게)
- Gemini TTS `Orus`, 기존 녹음과 같은 목소리, 같은 말투(차분하고 따뜻한 50대 서당 훈장).
- 모노, MP3 128 kbps, 48 kHz, 잔향과 음악 없이.
- 앞뒤 무음 잘라내고(-42 dBFS 미만) 양쪽에 50 ms 무음, 피크 -3.0 dBFS로 정규화.
- 너무 길면 음높이를 유지한 채 1.25배까지만 빠르게. 그 이상 줄이지 않습니다.

## 작업 방식
- `assets/voice-tutor-why` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- 파일은 `assets/voice/tutor/`에 넣고, 같은 폴더의 `index.json`에 20개 파일 이름을 더합니다.
- `assets/voice/tutor/` 밖의 파일은 건드리지 않습니다. `lines.json`의 문장도 바꾸지 않습니다.
- 녹음이 들어오기 전까지 게임은 이 대사를 글 풍선으로 보여 줍니다.
