# 수담 SUDAM: Real-time Go

A real-time territory strategy game by HERSOFT. Engrave barracks with your finger, watch tiny soldiers spread across a living landscape, surround the enemy and capture their king.

- Play the prototype: https://hyoungshick.github.io/sudam/
- Design: [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md) (Korean)
- Asset brief for Gemini: [docs/GEMINI_BRIEF.md](docs/GEMINI_BRIEF.md)

## Run locally

    npx serve . -l 8080

Debug options: `?notitle` skips the HERSOFT ident, `?autoplay` lets two computer players fight, `?speed=4` runs the simulation faster, `?seed=4242` fixes the map, `?ai0=builder&ai1=raider` sets computer styles (balanced, builder, raider), `?lowfx` turns off the ink post-process.

## Layout

    index.html        page, HUD and menu
    src/map.js        terrain generation, heights, path costs, tuning values (CFG)
    src/audio.js      synthesised gayageum, janggu, bells and gong on one beat clock
    src/main.js       rules, territory, AI, ink-wash rendering, input
    vendor/           three.js r160, fonts (Nanum Brush Script, Gowun Batang, Black Han Sans), offline
    assets/           concept art, textures, music, voice (added by pull request)
    docs/             design and briefs

Main is protected: every change goes through a pull request. Pushing to main deploys to GitHub Pages.

© HERSOFT. three.js is MIT licensed (vendor/three.LICENSE).
