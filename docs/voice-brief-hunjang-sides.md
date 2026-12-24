# 박 훈장 익히기 대사 다시 녹음 의뢰서: 진영과 점수판, 붉은 표시 (제미나이용, 2026-12-24)

소유자가 익히기에서 '진영'과 '칸'이 섞여 쓰이고, 붉은 점선을 '막힌 땅'이라고 부르는 것을 고치라고 했습니다. 판의 양쪽은 '진영', 위의 정보판은 '점수판'으로 나누었고, 붉은 표시는 '둘 수 없는 곳을 누르면 붉게 알려 준다'는 뜻으로 바꿨습니다. 8개 파일이며 문장은 `assets/voice/tutor/lines.json`과 똑같습니다. 모두 문장이 바뀌어 `index.json`에서 빼 두었으니 같은 이름으로 덮어써 주세요. 녹음 전에는 말풍선 글로만 나옵니다.

| 파일 | 대사 |
|---|---|
| `dr-board-3-ko.mp3` | 위 왼편이 자네 점수판일세. 큰 숫자가 자네 집, 곧 차지한 땅의 넓이네. 바둑의 집과 같지. |
| `dr-seal-7-ko.mp3` | 금빛 선이 판을 가로지르면 낙관 둘레가 자네 집으로 굳네. 자네 점수판의 집 숫자가 느는 것을 보게. |
| `dr-end-5-ko.mp3` | 점수는 집과 포로를 더한 것일세. 위 두 점수판의 집 숫자에, 끝날 때 잡힌 포로가 더해지지. 이제 시계를 돌리겠네. |
| `why-line-ko.mp3` | 선이 둘 수 없는 곳에 닿아 거기서 끊겼네. 붉게 물든 곳과 강, 다리, 산을 피해서 긋게. |
| `dr-seal-5-ko.mp3` | 방금처럼 둘 수 없는 곳을 누르면, 거기는 안 된다고 붉게 물들여 알려 주네. 붉은 점선 안, 동이 왕 둘레에는 낙관을 찍을 수 없지. 강 건너 동이 진영에는 찍을 수는 있어도 氣가 한 배 반 드네. |
| `dr-seal-5-en.mp3` | Just like that: press where nothing can be placed, and the ground there turns red to tell you so. Inside the red dotted ring round Dongi's king no seal can go. On Dongi's side of the river you may stamp, but it costs half as much ki again. |
| `dr-seal-5-ja.mp3` | 今のように、置けぬ所を押すと、そこは駄目じゃと赤く染まって知らせてくれる。赤い点線の内、トンイの王のまわりには落款を押せぬ。川向こうのトンイの陣には押せても、気が一倍半かかる。 |
| `dr-seal-5-zh.mp3` | 就像刚才那样，按到不能下的地方，那里会染成红色告诉你不行。红色虚线里面、童伊的王周围不能盖落款。河对岸童伊的阵营可以盖，但要花一倍半的气。 |

`docs/voice-brief-hunjang-lessons2.md`의 `dr-board-8-ko.mp3`도 같은 까닭으로 '동이 점수판'으로 바뀌었습니다. 아직 녹음 전이면 바뀐 문장으로 녹음해 주세요.

## 목소리와 형식 (기존 녹음과 같게)
- Gemini TTS `Orus`, 기존 녹음과 같은 목소리, 같은 말투(차분하고 따뜻한 50대 서당 훈장).
- 모노, MP3 128 kbps, 48 kHz, 잔향과 음악 없이.
- 앞뒤 무음 잘라내고(-42 dBFS 미만) 양쪽에 50 ms 무음, 피크 -3.0 dBFS로 정규화.

## 작업 방식
- `assets/voice-sides` 브랜치에서 작업하고 main으로 PR을 엽니다(`assets/voice-lessons2`와 함께 해도 됩니다). main에 직접 올리지 않습니다.
- 파일은 `assets/voice/tutor/`에 넣고 같은 폴더의 `index.json`에 8개 파일 이름을 다시 더합니다. 그 밖의 파일과 `lines.json`의 문장은 건드리지 않습니다.
