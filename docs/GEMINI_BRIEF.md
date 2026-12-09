# Work brief for Gemini: SUDAM

SUDAM (수담, "hand talk", an old name for Go) is a real-time territory strategy game by HERSOFT. Read docs/GAME_DESIGN.md (Korean) for what the game is. This file says how to work and what to make first.

Your role for now is assets: concept art, textures, music and short voice lines. Game code is handled separately, so do not change index.html, vendor/ or the workflows unless a task asks for it.

## Repository rules

- Never push to main. Main is protected and only changes through pull requests.
- One branch per task (for example assets/concept-art), then open a pull request into main.
- Put files only under assets/ in the folder the task names. Do not commit anything else.
- Keep files small: images as PNG or WebP (WebP preferred for anything over 1 MB), audio as MP3 320 kbps or WAV 48 kHz.
- Name files in lowercase with hyphens, for example concept-a-ink-wash.webp.
- Every pull request description lists each file, what prompt or settings made it, and anything that did not come out as asked.

If your tool cannot save generated images or audio into the repository, say so in your reply and give the files to the user instead. Do not commit placeholders.

## Task 1: concept art (assets/concept/)

Three images, 16:9, at least 1920 x 1080, no text, no logos. They decide the art direction.

- concept-a-ink-wash: A real-time strategy battlefield painted in traditional East Asian ink wash on textured rice paper, seen from a high three-quarter angle. Misty layered mountains in grey ink, a winding river, small wooden bridges, pine trees in quick brush strokes. Two armies of tiny soldiers in neat formations, one in deep indigo ink and one in vermilion like a seal stamp, with territory spreading from each army like ink bleeding into paper. Swallowtail banners fluttering. Calm, elegant, lots of empty space.
- concept-b-pastel: The same battlefield as a small floating pastel diorama. Rounded mint hills, lavender peaks with pink snow, a light-blue river, tiny round soldiers in two soft colours marching in formations, territory glowing in each army's colour, banners fluttering, golden-hour light, toy-like.
- concept-c-night-light: The same battlefield at night in a music-visualizer style. Dark terrain with glowing contour lines, rivers of light, two armies as glowing dots in two vivid colours, territory as luminous colour fields pulsing to a beat, a soft vertical light sweep crossing the board.

## Later tasks (after the art direction is chosen)

- Task 2, textures (assets/textures/): paper grain, brush-stroke mountains and trees, banner emblems, all tileable where noted in the task.
- Task 3, music (assets/music/): one theme per skin with layers for calm, battle and climax. All layers of a skin share the same tempo, key and bar length so they can be stacked. The task will give the exact tempo and key.
- Task 4, voice (assets/voice/): a few very short call-outs only (battle start, king in danger, victory, defeat).

Each later task will be given as its own request with exact specs.
