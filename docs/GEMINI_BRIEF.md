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

Each task can be done in its own pull request, in any order.
