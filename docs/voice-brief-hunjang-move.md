# 박 훈장 옮기기와 돌격 대사 녹음 의뢰서 (제미나이용)

컨트롤을 바꿨습니다. 두 번 톡톡은 둘레 병사를 그 자리로 옮기고(두 번째에 누른 채 끌면 따라옴), 상대 왕을 두 번 톡톡 누르면 돌격합니다. 이에 맞춰 첫 대국과 왕 목덜미 문제의 대사를 새로 썼습니다. 여섯 대사를 네 언어로 녹음해 주세요(24개 파일). 녹음이 들어오기 전까지는 글 풍선으로 나옵니다.

| 파일 | 대사 |
|---|---|
| `tut-move-ko.mp3` | 이제 병사를 옮길 때네. 무리 곁을 두 번 톡톡 누르되, 두 번째에 손을 떼지 말고 강 건너로 끌어가게. |
| `tut-move-en.mp3` | Now move your soldiers. Tap twice beside the band, and keep the second tap down as you drag them over the river. |
| `tut-move-ja.mp3` | さあ、兵を動かす時じゃ。一団のそばを二度たたき、二度目は指を離さずに川向こうへ引いていきなされ。 |
| `tut-move-zh.mp3` | 现在该调兵了。在队伍旁边连点两下，第二下别松手，把他们拖到河对岸。 |
| `tut-move_full-ko.mp3` | 병력이 거의 다 찼네. 더 찍을 수 없을 땐 있는 병사를 옮겨 쓰게. 무리 곁을 두 번 톡톡 누르고, 두 번째에 누른 채 강 건너로 끌어가게. |
| `tut-move_full-en.mp3` | Your army is nearly full. When you can't place more, use the soldiers you have. Tap twice beside the band and drag the second tap over the river. |
| `tut-move_full-ja.mp3` | 兵がほぼいっぱいじゃ。もう置けぬときは、今いる兵を動かして使うのじゃ。一団のそばを二度たたき、二度目を押したまま川向こうへ引きなされ。 |
| `tut-move_full-zh.mp3` | 兵力快满了。放不下更多时，就调动已有的兵。在队伍旁边连点两下，第二下按住拖到河对岸。 |
| `tut-charge-ko.mp3` | 됐네. 이제 동이 왕을 두 번 톡톡 누르게. 강 건너 왕 가까이 있는 우리 병사가 모두 돌격하네. |
| `tut-charge-en.mp3` | Good. Now tap Dongi's king twice. All our soldiers near him across the river will charge. |
| `tut-charge-ja.mp3` | よし。今度はトンイの王を二度たたきなされ。川向こうで王の近くにいる味方の兵が皆、突撃するぞ。 |
| `tut-charge-zh.mp3` | 好。现在连点童伊的王两下。河对岸靠近王的我方士兵会全部冲锋。 |
| `tut-h_full2-ko.mp3` | 병사가 가득하네. 옮겨서 강을 건너고, 동이 왕을 두 번 누르면 돌격일세. |
| `tut-h_full2-en.mp3` | Your army is full. Move them over the river, then tap Dongi's king twice to charge. |
| `tut-h_full2-ja.mp3` | 兵がいっぱいじゃ。川を渡らせて、トンイの王を二度押せば突撃じゃ。 |
| `tut-h_full2-zh.mp3` | 兵已满了。把他们调过河，再连点童伊的王两下就是冲锋。 |
| `pz-neck-hint2-ko.mp3` | 무리 곁을 두 번 톡톡 누르고 누른 채 강 건너로 끌어가게. 그다음 동이 왕을 두 번 누르면 모두 돌격하네. |
| `pz-neck-hint2-en.mp3` | Tap twice beside your band and drag it over the river. Then tap Dongi's king twice and they all charge. |
| `pz-neck-hint2-ja.mp3` | 一団のそばを二度たたき、押したまま川向こうへ引いていきなされ。それからトンイの王を二度押せば、皆で突撃じゃ。 |
| `pz-neck-hint2-zh.mp3` | 在队伍旁边连点两下，按住拖到河对岸。然后连点童伊的王两下，大家一起冲锋。 |
| `pz-neck-intro-ko.mp3` | 동이 왕 둘레가 허술하네. 칠십 초 안에 기력을 절반으로 꺾어 보게. |
| `pz-neck-intro-en.mp3` | Dongi’s king is poorly guarded. Cut its strength in half within seventy seconds. |
| `pz-neck-intro-ja.mp3` | トンイの王のまわりが手薄じゃ。七十秒のうちに気力を半分まで削ってみなされ。 |
| `pz-neck-intro-zh.mp3` | 童伊的王身边防守很松。七十秒内把它的气力打掉一半。 |

- `tut-cmd`, `tut-cmd_full`, `tut-dtap`, `tut-dtap2`, `tut-h_full`, `pz-neck-hint`는 더 쓰지 않아 저장소에서 지웠습니다. `pz-neck-intro`는 제한 시간이 70초로 바뀌어 문장이 달라졌으므로 새로 녹음합니다. 다시 녹음하지 않아도 됩니다.

## 목소리와 형식 (기존 박 훈장 녹음과 같게)
- Gemini TTS `Orus`, 기존 녹음과 같은 목소리, 차분하고 따뜻한 50대 서당 훈장 말투.
- 모노, MP3 128 kbps, 48 kHz, 잔향과 음악 없이, 앞뒤 무음 50 ms, 피크 -3 dBFS.

## 작업 방식
- `assets/voice-tutor-move` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- 파일은 `assets/voice/tutor/`에 넣고 같은 폴더의 `index.json`에 24개 파일 이름을 더합니다. 그 밖의 파일과 `lines.json`의 문장은 건드리지 않습니다.
