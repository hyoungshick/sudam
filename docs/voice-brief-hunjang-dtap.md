# 박 훈장 돌격 안내 새 대사 녹음 의뢰서 (제미나이용)

두 번 누르기가 누른 자리가 아니라 상대 왕에게 돌격한다는 것을 분명히 하려고, 첫 대국에서 돌격을 가르치는 대사를 새로 썼습니다(`tut-dtap2`). 녹음이 들어오면 게임이 예전 대사(`tut-dtap`) 대신 이 대사를 씁니다. 네 언어로 녹음해 주세요(4개 파일).

| 파일 | 대사 |
|---|---|
| `tut-dtap2-ko.mp3` | 됐네. 그 자리를 두 번 누르면 모인 병사가 동이 왕에게 돌격하네. |
| `tut-dtap2-en.mp3` | Good. Tap that spot twice and the gathered soldiers charge Dongi's king. |
| `tut-dtap2-ja.mp3` | よし。その場所を二度押せば、集めた兵がトンイの王へ突撃するぞ。 |
| `tut-dtap2-zh.mp3` | 好。在那里点两下，集合的士兵就会冲向童伊的王。 |

## 목소리와 형식 (기존 박 훈장 녹음과 같게)
- Gemini TTS `Orus`, 기존 녹음과 같은 목소리, 차분하고 따뜻한 50대 서당 훈장 말투.
- 모노, MP3 128 kbps, 48 kHz, 잔향과 음악 없이, 앞뒤 무음 50 ms, 피크 -3 dBFS.

## 작업 방식
- `assets/voice-tutor-dtap` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- 파일은 `assets/voice/tutor/`에 넣고 같은 폴더의 `index.json`에 네 파일 이름을 더합니다. 그 밖의 파일과 `lines.json`의 문장은 건드리지 않습니다.
