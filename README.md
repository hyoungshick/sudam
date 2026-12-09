# 수담 SUDAM: Real-time Go

A real-time territory strategy game by HERSOFT. Engrave barracks with your finger, watch tiny soldiers spread across a living landscape, surround the enemy and capture their king.

- Play the prototype: https://hyoungshick.github.io/sudam/
- Design: [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md) (Korean)
- Asset brief for Gemini: [docs/GEMINI_BRIEF.md](docs/GEMINI_BRIEF.md)

## Run locally

    npx serve . -l 8080

Debug options: `?notitle` skips the HERSOFT ident, `?autoplay` lets two computer players fight.

## Layout

    index.html        the whole prototype (three.js, Web Audio)
    vendor/           three.js r160 module, Black Han Sans font (offline, no CDN)
    assets/           concept art, textures, music, voice (added by pull request)
    docs/             design and briefs

Main is protected: every change goes through a pull request. Pushing to main deploys to GitHub Pages.

© HERSOFT. three.js is MIT licensed (vendor/three.LICENSE).
