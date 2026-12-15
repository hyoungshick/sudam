# 상대 새 대사 녹음 의뢰: 작전, 버릇 읽기, 협공, 승부수, 기억 (64개 파일)

상대마다 대표 작전과 상황 대사를 넣었습니다. 지금은 말풍선 글로만 나오니, 아래 대사를 기존 상대 목소리 그대로 녹음해 주세요. 목소리와 형식은 `docs/GEMINI_BRIEF.md`의 Task 5(상대 목소리)와 같습니다. 줄마다 3초 이내, 모노 MP3 128 kbps, 피크 -3 dBFS, 잔향 없음, 앞뒤 무음 50 ms.

파일 이름은 `<rival>-<line>-<lang>.mp3`이고 `assets/voice/opp/`에 넣습니다. 새로 쓰는 줄 이름은 plan, read, pincer, last, remember입니다. 동이, 돌쇠, 박 훈장은 plan과 last만, 국수와 기신은 다섯 줄 모두입니다.

## 언제 나오나

- plan: 자기 대표 작전을 시작할 때
- read: 사람의 버릇을 읽고 작전을 바꿀 때
- pincer: 왕 곁이 빈 것을 보고 양쪽에서 협공할 때
- last: 뒤지는 채로 끝이 다가와 승부수를 던질 때
- remember: 지난 판들의 버릇을 기억하고 대국을 시작할 때(인사 뒤)

## dongi: 동이

| line | ko | en | ja | zh |
|---|---|---|---|---|
| plan | 집은 다 지었으니, 이제 왕님 뵈러 가야겠다. | My land is built. Time to go and see the king. | 地はできたから、王さまに会いに行こう。 | 地盘盖好了，该去见王了。 |
| last | 아직 안 끝났어요! 다 같이 가자! | It's not over! Everyone, come on! | まだ終わってないよ！みんな行こう！ | 还没结束呢！大家一起上！ |

## dolsoe: 돌쇠

| line | ko | en | ja | zh |
|---|---|---|---|---|
| plan | 자, 이제 한번 내리쳐 볼까! | Right, time to swing the axe! | さあ、ひと振りしてやるか！ | 好，来狠狠劈一下！ |
| last | 이판사판이다, 전부 왕한테로! | All or nothing. Everyone at the king! | 一か八かだ、みんな王へ！ | 拼了，全都冲向王！ |

## hunjang: 박 훈장

| line | ko | en | ja | zh |
|---|---|---|---|---|
| plan | 먼저 울타리부터 단단히 두르겠네. | First, a sturdy fence around my land. | まずは垣根をしっかり巡らせよう。 | 先把篱笆围牢。 |
| last | 이제는 물러설 곳이 없구나. | There is nowhere left to step back. | もう退く場所はないのう。 | 已经无路可退了。 |

## guksu: 국수

| line | ko | en | ja | zh |
|---|---|---|---|---|
| plan | 멀리 나온 무리부터 거두어 보겠네. | I'll gather in whatever reaches too far. | 遠くまで出た群れから刈り取るとしよう。 | 先收拾走得太远的队伍。 |
| read | 자네 버릇이 보이는군. | I can see your habits. | そなたの癖が見えるぞ。 | 我看出你的习惯了。 |
| pincer | 왕 곁이 비었구먼. 양쪽에서 가겠네. | Your king stands alone. I'll come from both sides. | 王のそばが空いておるな。両側から行こう。 | 王身边空了，我从两边来。 |
| last | 마지막 한 수를 두어 보지. | Let me play one last move. | 最後の一手を打ってみよう。 | 来下最后一手吧。 |
| remember | 지난번 자네 수를 아직 기억하네. | I still remember your moves from last time. | 前にそなたが打った手を、まだ覚えておるよ。 | 你上次的棋，我还记得。 |

## gisin: 기신

| line | ko | en | ja | zh |
|---|---|---|---|---|
| plan | 보이는 칼은 미끼일 뿐이다. | The blade you see is only bait. | 見える刃は囮にすぎぬ。 | 看得见的刀，不过是诱饵。 |
| read | 네 손버릇은 이미 읽었다. | I have read your hand already. | お前の手癖はもう読んだ。 | 你的手法我早已读透。 |
| pincer | 양쪽에서 숨통을 죈다. | I tighten the noose from both sides. | 両側から息の根を締める。 | 从两侧扼住咽喉。 |
| last | 끝까지 가 보자. | Let us see it through. | 最後まで行こう。 | 走到最后吧。 |
| remember | 또 그 수로 오겠지. | You will come the same way again. | また同じ手で来るのだろう。 | 你还会用同一招来的。 |

## 작업 방식
- `assets/voice-rival-minds` 브랜치에서 작업하고 main으로 PR을 엽니다. main에 직접 올리지 않습니다.
- 파일을 넣은 뒤 `assets/voice/opp/index.json` 배열에 새 파일 이름을 모두 더합니다. 목록에 없는 파일은 재생되지 않으니, 한 상대나 한 언어씩 나눠 올려도 됩니다.
- 기존 파일과 다른 폴더는 건드리지 않습니다.
