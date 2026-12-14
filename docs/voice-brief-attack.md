# 박 훈장 녹음 의뢰: 싸우며 옮기기 (8개 파일)

옅은 낙관을 없애고, 그 자리에 싸우며 옮기기(attack-move)를 넣었습니다. 무리를 두 번 톡톡 눌러 고른 뒤 갈 곳을 두 번 톡톡 누르면, 무리가 가는 길에 만나는 적과 싸우며 갑니다. 익히기 첫째 날의 옅은 낙관 대목(`tut-pale`, `tut-pale-pc`)도 이것으로 바뀌었으니 새 대사를 녹음해 주세요. 휴대폰용과 PC용(더블클릭) 두 가지입니다.

## 녹음할 대사

| 파일 | 대사 |
|---|---|
| `tut-atk-ko.mp3` | 병사가 넉넉하군. 우리 무리를 두 번 톡톡 눌러 고르고, 강 건너 갈 곳을 두 번 톡톡 누르게. 가는 길에 만나는 적과 싸우며 건너가네. |
| `tut-atk-en.mp3` | You have soldiers to spare. Tap a band of ours twice to pick it, then tap twice where it should go over the river. It fights whatever it meets on the way. |
| `tut-atk-ja.mp3` | 兵に余裕があるの。味方の一団を二度たたいて選び、川向こうの行き先を二度たたきなされ。途中で出会う敵と戦いながら渡っていくぞ。 |
| `tut-atk-zh.mp3` | 士兵很充足。连点我方队伍两下选中它，再在河对岸的目的地连点两下。队伍会一路与遇到的敌人交战着过河。 |
| `tut-atk-pc-ko.mp3` | 병사가 넉넉하군. 우리 무리를 더블클릭해 고르고, 강 건너 갈 곳을 더블클릭하게. 가는 길에 만나는 적과 싸우며 건너가네. |
| `tut-atk-pc-en.mp3` | You have soldiers to spare. Double-click a band of ours to pick it, then double-click where it should go over the river. It fights whatever it meets on the way. |
| `tut-atk-pc-ja.mp3` | 兵に余裕があるの。味方の一団をダブルクリックして選び、川向こうの行き先をダブルクリックしなされ。途中で出会う敵と戦いながら渡っていくぞ。 |
| `tut-atk-pc-zh.mp3` | 士兵很充足。双击我方队伍选中它，再双击河对岸的目的地。队伍会一路与遇到的敌人交战着过河。 |

- 판이 잠시 멈춘 채 나오는 가르침입니다. 다른 가르침 대사(`tut-move`, `tut-charge`)와 같은 빠르기와 말투로, 두 번 톡톡(더블클릭) 두 군데를 또렷하게 읽습니다.
- 문장은 `assets/voice/tutor/lines.json`의 `tut-atk`, `tut-atk-pc`와 똑같습니다.

## 목소리와 형식 (기존 박 훈장 녹음과 같게)
- Gemini TTS `Orus`, 기존 녹음과 같은 목소리, 차분하고 따뜻한 50대 서당 훈장 말투.
- 모노, MP3 128 kbps, 48 kHz, 잔향과 음악 없이, 앞뒤 무음 50 ms, 피크 -3 dBFS.

## 작업 방식
- `assets/voice-tutor-attack` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- 파일은 `assets/voice/tutor/`에 넣고, 같은 폴더의 `index.json` 목록에 8개 파일 이름을 더합니다. 그 밖의 파일과 `lines.json`의 문장은 건드리지 않습니다.
- `tut-pale` 녹음 파일은 이제 쓰지 않지만 지우지 않아도 됩니다.
