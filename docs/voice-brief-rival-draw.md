# 상대 무승부 대사 녹음 의뢰 (20개 파일)

비겼을 때 상대가 하는 말입니다. 지금은 말풍선 글로만 나옵니다. 아래 대사를 기존 상대 목소리 그대로 녹음해 주세요. 목소리와 형식은 `docs/GEMINI_BRIEF.md`의 Task 5(상대 목소리)와 같습니다. 줄마다 3초 이내(국수만 4초까지), 모노 MP3 128 kbps, 피크 -3 dBFS, 잔향 없음, 앞뒤 무음 50 ms.

파일 이름은 `<rival>-draw-<lang>.mp3`이고 `assets/voice/opp/`에 넣습니다. 언어는 ko, en, ja, zh입니다.

이긴 것도 진 것도 아니니 뽐내거나 분해하지 않고, 한 판 더 청하는 반가운 말투로 읽습니다. 기신은 웃지 않고 낮게, 인정하는 투로 읽습니다.

| rival | 이름 | ko | en | ja | zh |
|---|---|---|---|---|---|
| dongi | 동이 | 어, 똑같네요! 한 판 더 둬요. | Oh, we’re even! One more game? | あれ、同じだ！もう一局しましょう。 | 咦，一样多！再下一盘吧。 |
| dolsoe | 돌쇠 | 허허, 힘이 꼭 같았소. 한 판 더 붙읍시다. | Ha, evenly matched. Let’s go again. | ははっ、互角だったな。もう一番いこう。 | 哈哈，势均力敌。再来一盘！ |
| hunjang | 박 훈장 | 허허, 막상막하로구나. 한 판 더 두자꾸나. | Well, neck and neck. Let us play another. | ほほう、互角じゃな。もう一局打とう。 | 呵，不相上下。再下一盘吧。 |
| guksu | 국수 | 비겼구먼. 이야기가 덜 끝났으니 한 판 더 두세. | A draw. Our story is not finished; one more game. | 引き分けか。話はまだ終わっておらん、もう一局。 | 平局啊。话还没说完，再下一盘吧。 |
| gisin | 기신 | 나와 같은 수를 읽었구나. 다시 오너라. | You read the same moves I did. Come again. | わたしと同じ手を読んだか。また来るがよい。 | 你竟与我算到同一手。再来吧。 |

## 작업 방식
- `assets/voice-rival-draw` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- 파일을 넣은 뒤 `assets/voice/opp/index.json` 배열에 새 파일 이름을 모두 더합니다. 목록에 없는 파일은 재생되지 않습니다.
- 기존 파일과 다른 폴더는 건드리지 않습니다.
