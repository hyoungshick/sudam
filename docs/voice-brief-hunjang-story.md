# 박 훈장 익히기 이야기 대사 녹음 의뢰서 (제미나이용)

익히기를 서당에서 보내는 닷새 이야기로 고쳤습니다. 첫 대국 뒤 문제 넷이 이어지고, 넷째 날과 닷새째에는 동이 대신 돌쇠가 상대로 나옵니다. 이에 맞춰 박 훈장 대사 다섯을 새로 쓰거나 고쳤으니, 네 언어로 녹음해 주세요(20개 파일). 녹음이 들어오기 전까지 이 대사들은 말풍선 글로만 나옵니다.

| 파일 | 대사 |
|---|---|
| `tut-win-ko.mp3` | 훌륭하네. 첫날치고는 손이 좋구먼. 내일 또 오게. |
| `tut-win-en.mp3` | Well played. A good hand for a first day. Come again tomorrow. |
| `tut-win-ja.mp3` | 見事じゃ。初日にしては筋がよい。明日もまた来なされ。 |
| `tut-win-zh.mp3` | 下得好。头一天就有这样的手法，不错。明天再来。 |
| `pz-ford-intro-ko.mp3` | 돌쇠는 집은 안 보고 왕만 보네. 군사가 몰려오니 두 수로 왕을 지켜 보게. |
| `pz-ford-intro-en.mp3` | Dolsoe never looks at land, only at the king. His soldiers are coming. Guard your king in two moves. |
| `pz-ford-intro-ja.mp3` | トルセは地など見ず、王ばかり見ておる。兵が押し寄せてくるぞ。二手で王を守ってみなされ。 |
| `pz-ford-intro-zh.mp3` | 石头不看地，只盯着王。他的兵冲过来了。用两手守住你的王。 |
| `pz-counter-intro-ko.mp3` | 돌쇠가 군사를 다 끌고 왔네. 그러니 저쪽 왕 곁은 비었지. 한 손으로는 막고 한 손으로는 치게. |
| `pz-counter-intro-en.mp3` | Dolsoe has brought every soldier he has, so his own king is thinly kept. Block with one hand and strike with the other. |
| `pz-counter-intro-ja.mp3` | トルセは兵をみな連れてきおった。だから向こうの王のそばは手薄じゃ。片手で防ぎ、片手で攻めなされ。 |
| `pz-counter-intro-zh.mp3` | 石头把兵全带来了，所以他的王身边空虚。一只手挡，一只手攻。 |
| `pz-counter-hint-ko.mp3` | 쉬고 있는 무리 곁을 두 번 톡톡 누르고, 누른 채 왕 앞으로 끌어다 막게. 그다음 돌쇠 왕을 두 번 누르면 강 건너 병사가 돌격하네. |
| `pz-counter-hint-en.mp3` | Tap twice by the resting band and, holding the second tap, drag it in front of your king. Then tap Dolsoe’s king twice and your soldiers over the river will charge. |
| `pz-counter-hint-ja.mp3` | 休んでいる一群のそばを二度トントンと押し、押したまま王の前へ引いて防ぎなされ。それからトルセの王を二度押せば、川向こうの兵が突撃する。 |
| `pz-counter-hint-zh.mp3` | 在休整的那队兵旁边连点两下，第二下按住拖到王的前面挡住。然后连点两下石头的王，河对岸的兵就会冲锋。 |
| `grad-1-ko.mp3` | 서당에서 가르칠 것은 여기까지일세. 다음에는 스승이 아니라 맞수로 마주 앉세. |
| `grad-1-en.mp3` | That is all this school can teach you. Next time, let us sit down not as teacher and pupil but as rivals. |
| `grad-1-ja.mp3` | この書堂で教えられるのはここまでじゃ。次は師匠としてではなく、好敵手として向かい合おう。 |
| `grad-1-zh.mp3` | 这书堂能教你的就到这里了。下次相见，不做师徒，做对手吧。 |

- `tut-win`: 첫 대국을 이긴 뒤 하는 말입니다. 이야기가 이튿날로 이어지도록 문장을 바꿨습니다.
- `pz-ford-intro`: 넷째 날 문제(다리목)를 여는 말입니다. 상대가 동이에서 돌쇠로 바뀌었습니다.
- `pz-counter-intro`, `pz-counter-hint`: 닷새째 문제(역습)를 여는 말과 훈수입니다. 문제가 바뀌어 왕 곁으로 무리를 옮겨 막는 일과 상대 왕 돌격을 함께 해야 풉니다.
- `grad-1`: 익히기를 마치고 서당을 나설 때 하는 말입니다. 새 대사입니다.
- 위 네 대사의 예전 녹음과, 없앤 문제(터진 둑, 빈 땅 먼저, 왕 목덜미)의 녹음 `pz-dyke-*`, `pz-empty-*`, `pz-neck-*`는 저장소에서 지웠습니다. 다시 녹음하지 않아도 됩니다.

## 목소리와 형식 (기존 박 훈장 녹음과 같게)
- Gemini TTS `Orus`, 기존 녹음과 같은 목소리, 차분하고 따뜻한 50대 서당 훈장 말투.
- `grad-1`은 제자를 떠나보내는 말이므로 조금 느리고 낮게, 끝을 길게 끌지 않고 담담하게 읽습니다.
- 모노, MP3 128 kbps, 48 kHz, 잔향과 음악 없이, 앞뒤 무음 50 ms, 피크 -3 dBFS.

## 작업 방식
- `assets/voice-tutor-story` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- 파일은 `assets/voice/tutor/`에 넣고 같은 폴더의 `index.json`에 20개 파일 이름을 더합니다. 그 밖의 파일과 `lines.json`의 문장은 건드리지 않습니다.
