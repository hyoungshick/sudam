# Work brief for Gemini: SUDAM

SUDAM (수담, "hand talk", an old name for Go) is a real-time territory strategy game by HERSOFT. Read docs/GAME_DESIGN.md (Korean) for the rules. The art direction is decided: East Asian ink wash with light colour (sumuk-damchae) on rice paper. Open the live prototype at https://hyoungshick.github.io/sudam/ to see the current look before you start.

Your role is assets: key art, textures, music and short voice lines. Game code is handled separately, so do not change index.html, src/, vendor/ or the workflows.

## Repository rules

- Never push to main. Main is protected and only changes through pull requests.
- One branch per task (for example assets/key-art), then open a pull request into main.
- Put files only under assets/ in the folder the task names. Do not commit anything else.
- Images as PNG (transparent where asked) or WebP; audio as MP3 320 kbps or WAV 48 kHz.
- Name files in lowercase with hyphens, for example key-art-river-battle.webp.
- Every pull request description lists each file, the prompt or settings used, and anything that did not come out as asked.

If your tool cannot save generated images or audio into the repository, say so and give the files to the user instead. Do not commit placeholders.

## Shared style

Rice paper (warm off-white, about #efe7d6) with visible fibre. Ink from dense black to pale grey wash, dry-brush texture strokes on rocks, moss dots on ridges, pines drawn with a few confident strokes. Colour only as light washes: pale sage on fields, stone green on lit mountain faces. Two armies in mineral pigments (default indigo #2f4b8c and vermilion #d04a2c). Lots of empty paper and mist. No text, no logos, no modern objects.

## Task 1: key art (assets/concept/)

Three images, 16:9, at least 2560 x 1440.
- key-art-river-battle: high three-quarter view of a misty valley with a winding river, two wooden bridges and a ford of stepping stones. Two armies of tiny round soldiers in conical hats, indigo on the left bank and vermilion on the right, in long lines and clusters. Territory spreads from each army like pigment soaking into paper. A thin gold line crosses the scene from top to bottom.
- key-art-king: a close view of one king, a small round figure in an indigo robe and a black horsehair gat, with a tall swallowtail banner on his back, standing on a hill while a ring of vermilion soldiers closes in through the mist.
- key-art-title: a vertical ink landscape (mountains, pines, mist) with a large empty area of paper in the upper middle where the game title will be placed later.

## Task 2: textures (assets/textures/)

- paper-1024.png: rice paper texture, 1024 x 1024, seamless tile, very low contrast.
- pine-1.png to pine-4.png: single ink pine trees on a transparent background, 512 x 512, trunk base at the bottom centre, different shapes (leaning, twin trunk, tall, small).
- rock-cun-1024.png: dry-brush texture strokes for mountain faces, black on transparent, seamless tile.

## Task 3: music (assets/music/)

One theme in three layers that can be stacked: calm, battle, climax. All layers 100 BPM, D major pentatonic (D E F# A B), 4/4, 8 bars (19.2 s) each, loop seamlessly, start and end exactly on the bar.
- calm: gayageum plucks and a soft daegeum melody, sparse.
- battle: adds janggu (deong, kung, deok) and a driving gayageum ostinato.
- climax: adds buk on every beat and a fuller ensemble.
Name them music-calm.mp3, music-battle.mp3, music-climax.mp3. No vocals.

## Task 4: voice (assets/voice/)

Very short Korean call-outs, calm male or female narrator, dry (no reverb), WAV 48 kHz: 대국 시작, 왕이 위험합니다, 대마를 잡았습니다, 승리, 패배. One file each, named voice-start.wav, voice-king-danger.wav, voice-capture.wav, voice-win.wav, voice-lose.wav.

## Task 5: rival voices (assets/voice/opp/)

Five rivals speak short lines in four languages. The text below is exactly what appears on screen; record it as written, one file per line. Keep each line under 3 seconds, mono, MP3 128 kbps, 44.1 or 48 kHz, peak at -3 dBFS, dry (no reverb, no music), 50 ms of silence at both ends.

File names: `<rival>-<line>-<lang>.mp3`, for example `dongi-hello-en.mp3`. Rivals: dongi, dolsoe, hunjang, guksu, gisin. Lines: hello, win, lose, capture, kinghit, danger. Languages: ko, en, ja, zh. That is 120 files.

After adding files, list every file name in `assets/voice/opp/index.json` (a JSON array of strings). The game only plays files listed there and quietly skips the rest, so a pull request may cover one language or one rival at a time.

When each line plays: hello when the match starts, win when the rival wins, lose when the rival loses, capture when the rival captures a group of six or more, kinghit when the rival's soldiers first wound the player's king, danger when the rival's own king falls below 40 strength.

- ko: Korean (old-fashioned speech where the line uses it, e.g. -구려, -느니라)
- en: English (neutral, not American cartoon; slight storytelling tone)
- ja: Japanese (period drama register for the older rivals)
- zh: Mandarin Chinese (standard, light classical flavour for 국수 and 기신)

### dongi: 동이 (Dongi, 동자승)
Voice: a boy of about nine, bright and a little shy, quick breaths, giggles slightly on the win line. Use the same voice actor across all four languages if the tool allows it.

| line | ko | en | ja | zh |
|---|---|---|---|---|
| hello | 스님이 그러셨어요. 천천히 두면 진다고요. | The master says slow play loses. | お師匠さまが、ゆっくり打つと負けるって。 | 师父说，下得慢就会输。 |
| win | 어, 제가 이겼어요? | Oh, did I win? | あれ、ぼくの勝ち？ | 咦，我赢了？ |
| lose | 다음엔 더 빨리 둘게요. | I’ll play faster next time. | 次はもっと速く打ちます。 | 下次我会下快一点。 |
| capture | 와, 잡았다! | Wow, got them! | わあ、取った！ | 哇，抓到了！ |
| kinghit | 왕님, 거기 계셨어요? | Oh, is the king over there? | あれ、王さまそこにいたの？ | 咦，王在那边吗？ |
| danger | 스님, 살려 주세요! | Master, help! | お師匠さま、助けて！ | 师父，救命！ |

### dolsoe: 돌쇠 (Dolsoe, 나무꾼)
Voice: a hearty woodcutter in his thirties, loud chest voice, rough and cheerful, a little boastful. Use the same voice actor across all four languages if the tool allows it.

| line | ko | en | ja | zh |
|---|---|---|---|---|
| hello | 도끼질이나 수담이나 세게 내리치면 그만이오. | Sudam or firewood, you just swing hard. | 斧も手談も、強く振り下ろせばいい。 | 砍柴也好，手谈也好，使劲砍下去就行。 |
| win | 허허, 왕부터 잡으면 되는 것을. | Ha, catch the king and that’s that. | ははっ、王を取ればいいのさ。 | 哈哈，抓住王就完事了。 |
| lose | 집 짓는 것도 배워야겠소. | Maybe I should learn to build. | 地の作り方も覚えないとな。 | 看来得学学怎么围地了。 |
| capture | 한 번에 쓸어 담았소! | Swept them all up in one go! | 一気にかっさらったぞ！ | 一下子全收了！ |
| kinghit | 왕 목덜미가 보이는구려! | I can see your king’s neck! | 王の首筋が見えるぞ！ | 看到你王的脖子了！ |
| danger | 이크, 우리 왕이! | Whoa, my king! | うわっ、うちの王が！ | 哎呀，我的王！ |

### hunjang: 박 훈장 (Teacher Park, 서당 훈장)
Voice: a village teacher in his fifties, measured and dry, slightly formal, clears his throat before lecturing. Use the same voice actor across all four languages if the tool allows it.

| line | ko | en | ja | zh |
|---|---|---|---|---|
| hello | 집은 가장자리부터, 싸움은 두 눈을 만든 뒤에. | Land from the edge first; fight once you have two eyes. | 地は隅と辺から、戦いは二眼を作ってから。 | 先围边角之地，做出两眼再开战。 |
| win | 기본이 단단해야 하느니라. | The basics must be firm. | 基本が堅くなければならん。 | 基本功必须扎实。 |
| lose | 허, 제자에게 배우는구나. | Ah, the student teaches the teacher. | ほう、弟子に教わるとはな。 | 呵，倒向学生学了一课。 |
| capture | 사활을 모르면 이리 되느니라. | This is what comes of not knowing life and death. | 死活を知らぬとこうなる。 | 不懂死活，就是这个下场。 |
| kinghit | 왕 곁이 허술하구나. | Your king is poorly guarded. | 王のそばが手薄じゃな。 | 王的身边太空虚了。 |
| danger | 허허, 내가 방심했구나. | Hm, I grew careless. | ほう、油断したわい。 | 呵，是我大意了。 |

### guksu: 국수 (The Master, 바둑의 고수)
Voice: an old master in his seventies, warm and unhurried, gentle humour, soft breathy ending. Use the same voice actor across all four languages if the tool allows it.

| line | ko | en | ja | zh |
|---|---|---|---|---|
| hello | 수담이라, 손으로 나누는 이야기지. | Sudam: a conversation held with the hands. | 手談とは、手で交わす話のことよ。 | 手谈者，以手对话也。 |
| win | 오늘은 내 이야기가 길었네. | My story ran longer today. | 今日はわしの話が長かったな。 | 今天我的话多了些。 |
| lose | 좋은 이야기를 들었네. | I heard a fine story. | よい話を聞かせてもらった。 | 听了一段好故事。 |
| capture | 한 무리를 거두었네. | One group gathered in. | 一団、いただいた。 | 收下一块棋。 |
| kinghit | 왕을 지키는 손이 늦었군. | Your hand was late to guard the king. | 王を守る手が遅かったな。 | 护王的手慢了一步。 |
| danger | 제법이로군. | Not bad at all. | なかなかやるのう。 | 颇有两下子。 |

### gisin: 기신 (Kishin, 바둑의 신)
Voice: the god of Go: ageless, calm and low, almost whispered, with a faint airy shimmer; never shouts. Use the same voice actor across all four languages if the tool allows it.

| line | ko | en | ja | zh |
|---|---|---|---|---|
| hello | 네가 둘 수는 이미 다 읽었다. | I have already read every move you will make. | お前の手は、もうすべて読んである。 | 你的每一手，我都已算尽。 |
| win | 판은 넓으나 길은 하나뿐이다. | The board is wide, yet there is only one path. | 盤は広いが、道は一つ。 | 棋盘虽广，路只有一条。 |
| lose | 이토록 즐거운 수담은 오랜만이구나. | It has been long since I enjoyed a game this much. | これほど楽しい手談は久しぶりだ。 | 许久没有下得这么痛快了。 |
| capture | 이미 정해진 일이다. | It was already decided. | すでに決まっていたことだ。 | 这早已注定。 |
| kinghit | 네 왕의 숨이 짧구나. | Your king’s breath grows short. | お前の王の息が細いな。 | 你的王气息短了。 |
| danger | …흥미롭구나. | …Interesting. | ……面白い。 | ……有意思。 |

Each task can be done in its own pull request, in any order.
