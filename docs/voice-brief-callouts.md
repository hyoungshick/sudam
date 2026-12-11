# 대국 안내 음성 외국어판 의뢰서 (제미나이용)

대국 중에 나오는 짧은 안내 음성 네 마디는 지금 한국어(`assets/voice/*-ko.wav`)만 있습니다. 게임은 이제 고른 언어의 파일을 찾아 부르고, 파일이 없는 언어에서는 아무 소리도 내지 않습니다. 영어, 일본어, 중국어로 녹음해 주세요. 모두 12개입니다.

## 녹음할 파일 (12개)
아래 문장을 그대로 읽어 주세요.

| 파일 | 대사 | 언제 나오는지 (한국어판) |
|---|---|---|
| `battle-start-en.wav` | Let the game begin. | 대국 시작 |
| `battle-start-ja.wav` | 対局開始。 | 대국 시작 |
| `battle-start-zh.wav` | 对局开始。 | 대국 시작 |
| `king-danger-en.wav` | Your king is in danger. | 왕이 위험합니다 |
| `king-danger-ja.wav` | 王が危険です。 | 왕이 위험합니다 |
| `king-danger-zh.wav` | 王有危险。 | 왕이 위험합니다 |
| `victory-en.wav` | Victory. | 승리 |
| `victory-ja.wav` | 勝利。 | 승리 |
| `victory-zh.wav` | 胜利。 | 승리 |
| `defeat-en.wav` | Defeat. | 패배 |
| `defeat-ja.wav` | 敗北。 | 패배 |
| `defeat-zh.wav` | 失败。 | 패배 |

## 목소리와 형식 (한국어판과 같게)
- 한국어판 네 파일을 먼저 들어 보고, 같은 해설자 목소리와 말투로 녹음합니다. 박 훈장 목소리가 아닙니다.
- 짧고 또렷하게, 차분한 톤. 한 파일은 2초 안쪽(한국어판은 0.7~1.9초).
- WAV, 모노, 48 kHz, 잔향과 음악 없이.
- 앞뒤 무음 잘라내고(-42 dBFS 미만) 양쪽에 50 ms 무음, 피크 -3.0 dBFS로 정규화.
- 같은 마디의 네 언어 파일을 이어 들어 음량과 속도가 비슷한지 확인해 주세요.

## 작업 방식
- `assets/voice-callouts` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- `assets/voice/`에 위 12개 파일만 더합니다. 한국어 파일과 다른 폴더, 코드는 건드리지 않습니다.
