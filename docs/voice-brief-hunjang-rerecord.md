# 박 훈장 해설 추가 녹음 의뢰서 (제미나이용)

첫 대국 도입부를 다시 고쳤습니다. 게임의 목적을 먼저 알려 주는 대사(`tut-goal`)를 맨 앞에 넣고, 그 뒤의 첫 안내(`tut-open`)는 짧게 줄였습니다. 아래 16개를 녹음해 주세요. 지난번(PR #46)에 다시 녹음한 8개를 포함해 나머지 음성은 그대로 둡니다.

## 새로 녹음할 파일 (12개)
대사는 아래 표의 문장을 그대로 읽어 주세요. 표의 문장은 현재 `lines.json`과 같습니다. 새 파일 이름은 `index.json` 배열 끝에 더해 주세요(게임은 목록에 있는 파일만 부릅니다).

| 파일 | 대사 |
|---|---|
| `tut-goal-ko.mp3` | 자, 첫 대국일세. 집을 넓게 짓고, 동이 왕을 사방에서 에워싸 기력을 다 빼면 그 자리에서 이기네. 자네 왕도 에워싸이지 않게 지켜야 하네. 삼 분이 끝나면 집과 포로가 많은 쪽이 이기지. |
| `tut-goal-en.mp3` | Now then, your first game. Build wide land, and if you surround Dongi's king from every side until its strength runs out, you win on the spot. Keep your own king from being surrounded too. When three minutes are up, more land and prisoners wins. |
| `tut-goal-ja.mp3` | さて、初めての対局じゃ。地を広く築き、トンイの王を四方から囲んで気力を尽きさせれば、その場で勝ちじゃ。そなたの王も囲まれぬよう守らねばならん。三分が過ぎれば、地とアゲハマの多い方が勝つ。 |
| `tut-goal-zh.mp3` | 好，这是你的第一盘棋。把地盘建得大大的；从四面围住童伊的王，耗尽它的气力，就能当场获胜。你的王也别让人围住。三分钟结束时，地和提子多的一方获胜。 |
| `tut-seal2-ko.mp3` | 좋네, 하나 더. 표시한 빈 땅을 꾹 눌렀다 떼게. |
| `tut-seal2-en.mp3` | Good, one more. Press on the marked ground, then let go. |
| `tut-seal2-ja.mp3` | よし、もう一つ。印をつけた空き地を押して離すのじゃ。 |
| `tut-seal2-zh.mp3` | 好，再来一个。在标出的空地上按住，再松开。 |
| `tut-ready-ko.mp3` | 터를 잘 잡았네. 이제 동이가 쳐들어올 걸세. 눈을 떼지 말게. |
| `tut-ready-en.mp3` | You have staked your ground well. Now Dongi will come at you. Keep watch. |
| `tut-ready-ja.mp3` | よく地を固めたの。これからトンイが攻めてくるぞ。目を離すでない。 |
| `tut-ready-zh.mp3` | 地盘打得不错。童伊要打过来了，可别走神。 |

## 다시 녹음할 파일 (4개)
`tut-open`은 문장이 바뀌었으니 같은 이름으로 덮어써 주세요. 예전 음성이 새 문장과 맞지 않아 `index.json`에서 이 네 파일 이름을 빼 두었습니다. 녹음 후 다시 넣어 주세요.

| 파일 | 다시 읽을 대사 |
|---|---|
| `tut-open-ko.mp3` | 먼저 터부터 잡세. 왕 곁 빈 땅을 꾹 눌렀다 떼어 보게. |
| `tut-open-en.mp3` | First, stake out your ground. Press on the empty ground beside your king, then let go. |
| `tut-open-ja.mp3` | まずは地を取ろう。王のそばの空き地をぐっと押して、離してみなされ。 |
| `tut-open-zh.mp3` | 先占地盘。在王旁边的空地上按住，再松开。 |

## 발음 주의
- 영어의 Dongi는 기존 영어 녹음에서 읽은 것과 같게 읽습니다.
- `tut-goal`은 게임 규칙을 처음 알려 주는 말이라 다른 대사보다 조금 또박또박, 서두르지 않게 읽어 주세요. 1.25배 속도 줄이기는 이 줄에는 쓰지 않습니다.

## 목소리와 형식 (기존 녹음과 같게)
- Gemini TTS `Orus`, 기존 녹음과 같은 목소리, 같은 말투(차분하고 따뜻한 50대 서당 훈장).
- 모노, MP3 128 kbps, 48 kHz, 잔향과 음악 없이.
- 앞뒤 무음 잘라내고(-42 dBFS 미만) 양쪽에 50 ms 무음, 피크 -3.0 dBFS로 정규화.
- 너무 길면 음높이를 유지한 채 1.25배까지만 빠르게. 그 이상 줄이지 않습니다.
- 새 파일이 기존 파일들과 음량과 속도가 비슷하게 들리는지 앞뒤 대사와 이어 들어 확인해 주세요.

## 작업 방식
- `assets/voice-tutor-goal` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- `lines.json`과 `assets/voice/tutor/` 밖의 파일은 건드리지 않습니다.
