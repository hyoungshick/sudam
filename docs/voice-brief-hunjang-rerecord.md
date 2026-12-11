# 박 훈장 해설 다시 녹음 의뢰서 (제미나이용)

첫 대국 처음에 한꺼번에 하던 긴 설명(`tut-goal`, 약 20초)을 나눴습니다. 처음에는 짧게 무엇을 하는 놀음인지만 말하고, 왕을 지키라는 말은 동이가 쳐들어올 때(`tut-ready`), 점수 계산은 처음 포로를 잡았을 때(`tut-capture_ok`), 왕을 잡으면 이긴다는 말은 처음 돌격했을 때(`tut-dtap_ok`) 합니다. 아래 16개를 같은 이름으로 덮어써 주세요. 나머지 음성은 그대로 둡니다.

## 다시 녹음할 파일 (16개)
대사는 아래 표의 문장을 그대로 읽어 주세요. 표의 문장은 현재 `lines.json`과 같습니다. 예전 음성이 새 문장과 맞지 않아 이 16개 이름을 `index.json`에서 빼 두었습니다. 녹음 후 다시 넣어 주세요.

| 파일 | 대사 |
|---|---|
| `tut-goal-ko.mp3` | 자, 첫 대국일세. 수담은 집을 넓게 지은 쪽이 이기는 놀음이네. |
| `tut-goal-en.mp3` | Now then, your first game. In Sudam, whoever builds the wider land wins. |
| `tut-goal-ja.mp3` | さて、初めての対局じゃ。手談は、地を広く築いた方が勝つ遊びじゃ。 |
| `tut-goal-zh.mp3` | 好，这是你的第一盘棋。手谈里，地盘建得大的一方获胜。 |
| `tut-ready-ko.mp3` | 터를 잘 잡았네. 이제 동이가 쳐들어올 걸세. 자네 왕이 에워싸이면 지니 눈을 떼지 말게. |
| `tut-ready-en.mp3` | You have staked your ground well. Now Dongi will come at you. If your king is surrounded, you lose, so keep watch. |
| `tut-ready-ja.mp3` | よく地を固めたの。これからトンイが攻めてくるぞ。そなたの王が囲まれれば負けじゃ、目を離すでない。 |
| `tut-ready-zh.mp3` | 地盘打得不错。童伊要打过来了。你的王被围住就输了，可别走神。 |
| `tut-capture_ok-ko.mp3` | 잘했네. 포로 하나는 집 한 칸과 같은 점수일세. 삼 분이 끝나면 집과 포로를 더해 많은 쪽이 이기지. |
| `tut-capture_ok-en.mp3` | Well done. Each prisoner is worth the same as one square of land. When three minutes are up, land and prisoners together decide the winner. |
| `tut-capture_ok-ja.mp3` | よくやった。アゲハマ一つは地一目と同じ点じゃ。三分が過ぎれば、地とアゲハマを合わせて多い方が勝つ。 |
| `tut-capture_ok-zh.mp3` | 干得好。一个提子和一格地的分数一样。三分钟结束时，地和提子加起来多的一方获胜。 |
| `tut-dtap_ok-ko.mp3` | 여러 쪽에서 에워쌀수록 왕이 빨리 무너지네. 왕의 기력을 다 빼면 그 자리에서 이기지. |
| `tut-dtap_ok-en.mp3` | The more sides you close around a king, the faster it falls. Drain its strength completely and you win on the spot. |
| `tut-dtap_ok-ja.mp3` | 多くの方向から囲むほど、王は早く崩れる。王の気力を尽きさせれば、その場で勝ちじゃ。 |
| `tut-dtap_ok-zh.mp3` | 从越多方向包围，王就倒得越快。耗尽王的气力，就能当场获胜。 |

## 발음 주의
- 영어의 Dongi는 기존 영어 녹음에서 읽은 것과 같게 읽습니다.
- 수담은 영어 Sudam, 일본어 手談(しゅだん), 중국어 手谈(shǒután)으로 읽습니다.

## 목소리와 형식 (기존 녹음과 같게)
- Gemini TTS `Orus`, 기존 녹음과 같은 목소리, 같은 말투(차분하고 따뜻한 50대 서당 훈장).
- 모노, MP3 128 kbps, 48 kHz, 잔향과 음악 없이.
- 앞뒤 무음 잘라내고(-42 dBFS 미만) 양쪽에 50 ms 무음, 피크 -3.0 dBFS로 정규화.
- 너무 길면 음높이를 유지한 채 1.25배까지만 빠르게. 그 이상 줄이지 않습니다.
- 새 파일이 기존 파일들과 음량과 속도가 비슷하게 들리는지 앞뒤 대사와 이어 들어 확인해 주세요.

## 작업 방식
- `assets/voice-tutor-split` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- `lines.json`과 `assets/voice/tutor/` 밖의 파일은 건드리지 않습니다.
