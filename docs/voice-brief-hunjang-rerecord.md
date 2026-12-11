# 박 훈장 해설 재녹음 의뢰서 (제미나이용)

PR #43으로 올린 박 훈장 음성 144개 가운데 8개를 다시 녹음하고, 새 대사 8개를 녹음해 주세요. 녹음 직전에 `assets/voice/tutor/lines.json`의 문장 몇 개를 다듬어서, 이 8개는 지금 말풍선 문구와 음성이 조금 다릅니다. 나머지 136개는 그대로 둡니다.

## 다시 녹음할 파일 (8개)
대사는 아래 표의 문장을 그대로 읽어 주세요. 표의 문장은 현재 `lines.json`과 같습니다.

| 파일 | 다시 읽을 대사 |
|---|---|
| `tut-open-en.mp3` | Now then, your first game. In three minutes, whoever has more land and prisoners wins. Start by pressing on the empty ground beside your king, then let go. |
| `tut-seal_ok-en.mp3` | Just so. The ground around the seal becomes yours, and it sets once the golden line passes. |
| `tut-line-en.mp3` | Seals alone will not keep pace with Dongi. Draw a long line leaning on the river. It takes wide ground in one go. |
| `tut-lose-en.mp3` | No matter. At Go, one grows by losing. Let us play again. |
| `pz-neck-intro-en.mp3` | Dongi’s king is poorly guarded. Cut its strength in half within a minute. |
| `tut-open-zh.mp3` | 好，这是你的第一盘棋。三分钟后，地和提子多的一方获胜。先在王旁边的空地上按住，再松开。 |
| `tut-pale-ja.mp3` | 兵に余裕があるの。押したまま指をはじくように離せば淡い落款じゃ。分隊が自分で川を渡り、トンイの地を崩す。 |
| `tut-pale-pc-ja.mp3` | 兵に余裕があるの。右ボタンで押して離せば淡い落款じゃ。分隊が自分で川を渡り、トンイの地を崩す。 |

## 새로 녹음할 파일 (8개)
첫 대국 도입부를 고치면서 대사 두 줄(`tut-seal2`, `tut-ready`)이 새로 생겼습니다. 네 언어로 녹음하고, 이 8개 파일 이름은 `index.json` 배열 끝에 더해 주세요(게임은 목록에 있는 파일만 부릅니다).

| 파일 | 대사 |
|---|---|
| `tut-seal2-ko.mp3` | 좋네, 하나 더. 표시한 빈 땅을 꾹 눌렀다 떼게. |
| `tut-seal2-en.mp3` | Good, one more. Press on the marked ground, then let go. |
| `tut-seal2-ja.mp3` | よし、もう一つ。印をつけた空き地を押して離すのじゃ。 |
| `tut-seal2-zh.mp3` | 好，再来一个。在标出的空地上按住，再松开。 |
| `tut-ready-ko.mp3` | 터를 잘 잡았네. 이제 동이가 쳐들어올 걸세. 눈을 떼지 말게. |
| `tut-ready-en.mp3` | You have staked your ground well. Now Dongi will come at you. Keep watch. |
| `tut-ready-ja.mp3` | よく地を固めたの。これからトンイが攻めてくるぞ。目を離すでない。 |
| `tut-ready-zh.mp3` | 地盘打得不错。童伊要打过来了，可别走神。 |

## 발음 주의
- 일본어 두 줄의 淡い落款은 あわいらっかん으로 읽습니다. 예전 녹음은 薄い落款(うすいらっかん)이었습니다.
- 영어의 Dongi는 기존 영어 녹음에서 읽은 것과 같게 읽습니다.

## 목소리와 형식 (기존 녹음과 같게)
- Gemini TTS `Orus`, 기존 144개와 같은 목소리, 같은 말투(차분하고 따뜻한 50대 서당 훈장).
- 모노, MP3 128 kbps, 48 kHz, 잔향과 음악 없이.
- 앞뒤 무음 잘라내고(-42 dBFS 미만) 양쪽에 50 ms 무음, 피크 -3.0 dBFS로 정규화.
- 너무 길면 음높이를 유지한 채 1.25배까지만 빠르게. 그 이상 줄이지 않습니다.
- 새 파일이 기존 파일들과 음량과 속도가 비슷하게 들리는지 앞뒤 대사와 이어 들어 확인해 주세요.

## 작업 방식
- `assets/voice-tutor-fix` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- 다시 녹음할 8개는 같은 이름으로 덮어쓰고, 새 대사 8개는 새 파일로 더한 뒤 `index.json`에 이름을 넣습니다. `lines.json`과 `assets/voice/tutor/` 밖의 파일은 건드리지 않습니다.
