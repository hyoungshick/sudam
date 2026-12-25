# 수담 SUDAM: Real-time Go

A real-time territory strategy game by HERSOFT. Engrave barracks with your finger, watch tiny soldiers spread across a living landscape, surround the enemy and capture their king.

- Play the prototype: https://hyoungshick.github.io/sudam/
- Design: [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md) (Korean)
- Asset brief for Gemini: [docs/GEMINI_BRIEF.md](docs/GEMINI_BRIEF.md)

## Run locally

    npx serve . -l 8080

Debug options: `?map=draft` plays the editor's draft and `?map=river-bend` a map from maps/, `?sweep=48` changes the golden-line period, `?nosw` skips the service worker, `?opp0=hunjang&opp1=guksu` puts rivals on either side, `?nosq1` turns squads off for one side, `?notitle` skips the HERSOFT ident, `?autoplay` lets two computer players fight, `?speed=4` runs the simulation faster, `?seed=4242` fixes the map, `?ai0=builder&ai1=raider` sets computer styles (balanced, builder, raider), `?lv0=5&lv1=3` sets computer levels (1 to 5), `?season=winter` sets the season (spring, summer, autumn, winter), `?lowfx` turns off the ink post-process.

The title screen offers Solo (four ink-portrait rivals and a hidden fifth, each a computer level plus a thinking time and a temperament, unlocked one after another), fifteen lessons that teach one idea each, online games for two, and an illustrated eleven-page rulebook. The interface is in Korean, English, Japanese and Chinese (`?lang=en`, or the buttons on the title screen; the device language is used first). Progress and settings are kept in localStorage (`sudam.opp`, `sudam.scen`, `sudam.colors2`, `sudam.lang`, `sudam.hints`).

Controls: press and hold to raise soldiers, and lift to set the seal they hold; drag to draw a wall; tap a band twice to pick it, then tap where it should go (twice to fight on the way); tap the rival king twice to charge.

## Layout

    index.html        page, HUD, title, setup, scenario list, rulebook, pause and result screens
    src/map.js        terrain generation, heights, path costs, tuning values (CFG)
    src/audio.js      the music and the effects on one beat clock
    src/instruments.js the drums, gongs and strings, worked out once when the sound starts
    src/scenery.js    the four seasons: painted ground, trees, falling petals and snow, geese, the marks of a fight
    src/main.js       rules, territory, AI levels, ink-wash rendering, input, screens
    src/scenarios.js  the fifteen lessons (setup, goal, check)
    src/opponents.js  the five rivals and their ink-wash portraits
    src/squads.js     pale-seal squads: objective scoring, shared path fields, formation and encirclement
    src/i18n.js       language switch; translations in src/lang/{en,ja,zh}.js
    editor.html       internal map editor (not linked from the game); maps/ holds saved maps
    sw.js, manifest.webmanifest   offline play and install as an app
    vendor/           three.js r160, fonts (Nanum Brush Script, Gowun Batang, Black Han Sans), offline
    assets/           concept art, textures, music, voice (added by pull request)
    docs/             design and briefs

Main is protected: every change goes through a pull request. Pushing to main deploys to GitHub Pages.

© HERSOFT. three.js is MIT licensed (vendor/three.LICENSE).
