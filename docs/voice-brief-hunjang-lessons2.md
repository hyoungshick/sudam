# 박 훈장 익히기 대사 녹음 의뢰서 (제미나이용, 2026-12-24)

소유자가 익히기를 직접 해 보고 고친 대사입니다. 21개 파일이며, 문장은 `assets/voice/tutor/lines.json`과 똑같습니다. `dr-board-8-ko.mp3`는 문장이 바뀌어 `index.json`에서 빼 두었으니 같은 이름으로 덮어써 주세요. 나머지는 새 파일입니다. 녹음 전에는 말풍선 글로만 나옵니다.

| 파일 | 대사 |
|---|---|
| `dr-board-8-ko.mp3` | 오른편은 동이 점수판일세. 두는 동안 누가 앞서는지 틈틈이 견주어 보게. 이기는 길은 둘, 집을 더 넓히거나 왕을 꺾는 것이네. 이제 손을 써 보세. |
| `dr-board-3b-ko.mp3` | 아직 아무것도 두지 않았는데 양쪽 다 9집이지? 왕이 선 자리와 그 둘레는 처음부터 제 집으로 치네. 여기서부터 집을 넓혀 가는 걸세. |
| `dr-board-3b-en.mp3` | Nothing has been played yet, and both sides already have 9? The ground a king stands on, and just around him, counts as his land from the start. You build out from there. |
| `dr-board-3b-ja.mp3` | まだ何も打っておらぬのに、どちらも9目あるじゃろう。王の立つ所とそのまわりは、はじめから自分の地に数える。ここから地を広げていくのじゃ。 |
| `dr-board-3b-zh.mp3` | 还什么都没下，双方却都已经有9目了吧？王站的地方和他身边一圈，一开始就算自己的地。地盘就从这里往外扩。 |
| `dr-terrain-4b-ko.mp3` | 돌밭은 걸을 수는 있지만, 산처럼 낙관도 선도 둘 수 없네. |
| `dr-terrain-4b-en.mp3` | Stony ground can be walked on, but like a mountain it takes neither seal nor line. |
| `dr-terrain-4b-ja.mp3` | 石原は歩けるが、山と同じく落款も線も置けぬ。 |
| `dr-terrain-4b-zh.mp3` | 石滩可以走，但和山一样，既不能盖落款，也不能画线。 |
| `dr-cross-2b-ko.mp3` | 다리는 평지처럼 빠르지만, 폭이 좁아 줄지어 건너야 하네. |
| `dr-cross-2b-en.mp3` | A bridge is as quick as level ground, but it is narrow, so soldiers must cross in a file. |
| `dr-cross-2b-ja.mp3` | 橋は平地と同じく速いが、幅が狭いゆえ列になって渡らねばならぬ。 |
| `dr-cross-2b-zh.mp3` | 桥上走得和平地一样快，但桥面窄，只能排成一列过去。 |
| `dr-cross-4b-ko.mp3` | 다리 위에는 아무것도 놓을 수 없으니, 다리 끝 앞에 반원으로 진을 치네. 점선을 따라 그어 보게. |
| `dr-cross-4b-en.mp3` | Nothing can be placed on a bridge, so we set a half ring in front of its end. Draw along the dotted line. |
| `dr-cross-4b-ja.mp3` | 橋の上には何も置けぬゆえ、橋のたもとの前に半円の陣を張るのじゃ。点線に沿って引いてみなされ。 |
| `dr-cross-4b-zh.mp3` | 桥上什么都不能放，所以要在桥头前布一个半圆阵。沿着虚线画一画。 |
| `dr-cross-5b-ko.mp3` | 돌쇠 병사들이 줄지어 다리를 건너오네. 앞선 몇 명씩만 반원 안에서 우리 병사 여럿과 맞붙으니, 둘러싼 쪽이 유리하지. 지켜보게. |
| `dr-cross-5b-en.mp3` | Dolsoe's soldiers are coming over the bridge in a file. Only the few in front meet many of ours inside the half ring, so the side that surrounds has the advantage. Watch. |
| `dr-cross-5b-ja.mp3` | トルセの兵が列になって橋を渡ってくる。先頭の数人ずつが半円の中でこちらの大勢とぶつかるゆえ、囲んだ側が有利なのじゃ。見ていなされ。 |
| `dr-cross-5b-zh.mp3` | 石头的士兵正排成一列过桥。每次只有前头几个人在半圆里碰上我们一群人，所以围住的一方占便宜。看着吧。 |

## 목소리와 형식 (기존 녹음과 같게)
- Gemini TTS `Orus`, 기존 녹음과 같은 목소리, 같은 말투(차분하고 따뜻한 50대 서당 훈장).
- 모노, MP3 128 kbps, 48 kHz, 잔향과 음악 없이.
- 앞뒤 무음 잘라내고(-42 dBFS 미만) 양쪽에 50 ms 무음, 피크 -3.0 dBFS로 정규화.

## 작업 방식
- `assets/voice-lessons2` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- 파일은 `assets/voice/tutor/`에 넣고 같은 폴더의 `index.json`에 21개 파일 이름을 더합니다. 그 밖의 파일과 `lines.json`의 문장은 건드리지 않습니다.
