// SUDAM tunes: the written music of each section. Eight bars of harmony and one eight-bar song per section: a phrase, its
// answer, a lift to the top, and the way home. All the songs grow out of one seed, three steps up and a long note
// (A B D), so the game has a tune of its own that a player can hum, whichever section is playing.
// A bar is sixteen sixteenths: "A4.6" is A4 held for six, "-.4" a rest of four. server/soundtest.mjs checks every bar.
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const noteNo = (s) => { const m = /^([A-G])(#?)(\d)$/.exec(s); return PC[m[1]] + (m[2] ? 1 : 0) + 12 * (+m[3] + 1); };
// "A4.6 B4.2 D5.8 | ..." -> for each bar, a list of [note, start, length]
export const song = (text) => text.split('|').map((bar) => { let at = 0; const out = []; for (const w of bar.trim().split(/\s+/)) { const [n, d] = w.split('.'); if (n !== '-') out.push([noteNo(n), at, +d]); at += +d; } return out; });

const D = [50, 57, 62, 66, 69], D9 = [50, 54, 57, 64, 66], Bm = [47, 54, 59, 62, 66], Bm7 = [47, 54, 57, 62, 64], G = [43, 50, 55, 59, 62], G9 = [43, 50, 54, 57, 62], A6 = [45, 52, 57, 59, 66], A4 = [45, 52, 57, 62, 64], Esus = [52, 57, 59, 64, 71];
const Em = [40, 52, 55, 59, 62], Am = [45, 52, 57, 60, 64], G6 = [43, 50, 55, 59, 62], Bmin = [47, 54, 59, 62, 66];
export const SECTIONS = [
  { name: '평조', chords: [D9, Bm7, G9, A6, D, G, A4, D], scale: [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86], lead: 'daegeum', jang: 'D..d..K.d.d.K.d.', arp: [0, 2, 4, 3, 5, 4, 2, 1],
    tune: song('A4.6 B4.2 D5.8 | E5.6 D5.2 B4.8 | A4.4 B4.4 D5.4 F#5.4 | E5.12 -.4 | A5.6 F#5.2 E5.4 D5.4 | B4.6 D5.2 E5.4 D5.4 | A4.4 D5.4 E5.6 F#5.2 | D5.12 -.4') },
  { name: '굿거리', chords: [Bm, G, A4, D, Bm, G, A4, Bm], scale: [59, 62, 64, 66, 69, 71, 74, 76, 78, 81, 83], lead: 'gayageum', jang: 'D.d.K.d.D.d.K.dd', arp: [0, 3, 1, 4, 2, 5, 3, 6],
    tune: song('F#5.3 E5.1 F#5.4 B4.4 D5.4 | B4.3 D5.1 B4.4 A4.4 -.4 | A4.3 B4.1 D5.4 E5.4 D5.4 | F#5.8 A5.4 F#5.4 | B5.3 A5.1 F#5.4 E5.4 D5.4 | B4.3 D5.1 E5.4 D5.4 B4.4 | A4.3 B4.1 D5.4 E5.4 A4.4 | B4.12 -.4') },
  { name: '자진모리', chords: [A4, Bm, D, Esus, G, A4, A6, D], scale: [64, 66, 69, 71, 74, 76, 78, 81, 83, 86, 88], lead: 'haegeum', jang: 'D..d..K..d..D.d.', arp: [0, 1, 2, 0, 3, 2, 4, 3],
    tune: song('E5.2 F#5.2 A5.4 E5.2 D5.2 A4.4 | B4.2 D5.2 F#5.4 E5.2 D5.2 B4.4 | A4.2 B4.2 D5.4 E5.2 F#5.2 A5.4 | B5.6 A5.2 E5.8 | B5.4 D6.4 B5.2 A5.2 D5.4 | E5.4 A5.4 F#5.2 E5.2 D5.4 | E5.2 F#5.2 E5.4 B4.2 D5.2 E5.4 | D5.4 A4.4 D5.8') },
  { name: '중모리', chords: [G, D, Bm, A4, G, Bm7, A4, D], scale: [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86], lead: 'daegeum', jang: 'D...d.K.D...d.K.', arp: [4, 2, 0, 2, 3, 1, 0, 1],
    tune: song('D5.8 B4.4 A4.4 | F#4.4 A4.12 | B4.6 D5.2 F#5.8 | E5.10 D5.2 -.4 | B5.8 A5.4 F#5.4 | F#5.6 E5.2 D5.8 | E5.4 D5.4 A4.4 B4.4 | D5.14 -.2') },
  { name: '세마치', chords: [D, A6, Bm, G, D, G, A6, D], scale: [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86], lead: 'gayageum', jang: 'D..K..d..D..K.d.', arp: [0, 2, 1, 3, 2, 4, 3, 1],
    tune: song('D5.6 E5.2 F#5.4 A5.4 | E5.6 F#5.2 E5.4 A4.4 | B4.6 D5.2 F#5.4 E5.4 | D5.6 B4.2 D5.8 | A5.6 B5.2 A5.4 F#5.4 | D5.6 E5.2 D5.4 B4.4 | A4.6 B4.2 E5.8 | D5.12 -.4') },
  { name: '엇모리', chords: [[45, 52, 57, 64, 66], [43, 50, 57, 62, 66], [47, 54, 59, 64, 69], [50, 57, 62, 66, 71], Bm, G, A4, D], scale: [64, 66, 69, 71, 74, 76, 78, 81, 83, 86, 88], lead: 'haegeum', jang: 'D...K..D..K....d', arp: [0, 3, 2, 5, 4, 2, 1, 3],
    tune: song('E5.5 F#5.5 A5.6 | F#5.5 D5.5 A4.6 | B4.5 E5.5 F#5.6 | D5.10 -.6 | B5.5 A5.5 F#5.6 | D5.5 B4.5 D5.6 | E5.5 A4.5 B4.6 | D5.12 -.4') },
  { name: '타령', chords: [Bm7, G9, D, A4, Bm, G, A4, D], scale: [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86], lead: 'gayageum', jang: 'D..d..K.d.D.d.K.', arp: [2, 0, 3, 1, 4, 2, 3, 0],
    tune: song('F#5.6 E5.2 D5.4 B4.4 | D5.6 B4.2 A4.8 | A4.4 D5.4 F#5.6 E5.2 | E5.12 -.4 | B5.6 A5.2 F#5.8 | D5.6 E5.2 B4.8 | A4.4 B4.2 D5.2 E5.8 | D5.12 -.4') },
  { name: '진양', chords: [D, Bm7, G9, A4, Bm, G, A4, D], scale: [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86], lead: 'daegeum', jang: 'D.......K.....d.', arp: [0, 4, 2, 5, 3, 4, 1, 2],
    tune: song('A4.12 D5.4 | F#5.10 E5.6 | D5.12 B4.4 | E5.14 -.2 | F#5.10 D5.6 | B4.12 D5.4 | A4.8 E5.8 | D5.14 -.2') }
];
// danger to the player's king or a group: the darker gyemyeon mode on E, the seed turned to the minor (B D E)
export const DARK = { name: '계면', chords: [Em, Am, G6, Bmin, Em, Am, Bmin, Em], scale: [64, 67, 69, 71, 74, 76, 79, 81, 83, 86, 88], lead: 'haegeum', jang: 'D.dKd.K.D.dKd.Kd', arp: [0, 2, 1, 3, 2, 4, 3, 5],
  tune: song('B4.6 D5.2 E5.8 | E5.4 D5.4 A4.8 | B4.4 D5.4 G5.6 E5.2 | D5.6 E5.2 B4.8 | E5.4 G5.4 A5.4 G5.4 | E5.6 D5.2 A4.8 | B4.4 A4.4 B4.4 D5.4 | E5.12 -.4') };
// 기신's realm: open fourths and fifths, a pentatonic without leading tones, played sparsely over wind and a temple bell
const Q1 = [38, 45, 50, 57, 64], Q2 = [41, 48, 53, 60, 67], Q3 = [36, 43, 50, 57, 62], Q4 = [40, 47, 52, 59, 64];
export const MYSTIC = { name: '선계', chords: [Q1, Q2, Q3, Q4, Q1, Q2, Q3, Q1], scale: [62, 65, 67, 69, 72, 74, 77, 79, 81, 84, 86], lead: 'daegeum', jang: '................', arp: [0, 3, 5, 7, 6, 4, 2, 1],
  tune: song('A4.12 C5.4 | C5.14 -.2 | D5.10 C5.6 | G4.12 -.4 | D5.12 F5.4 | F5.8 C5.8 | D5.8 C5.8 | A4.12 -.4') };

// each season has music of its own: two of the written songs, and a recording for mid-game (assets/music/music-<file>.mp3).
// Of the recording is written the chord under each of its sixteen bars, read off it, so that seals, land and captures ring with
// it as they do with the songs, and how loud it is to be (measured with tools/render-music.cjs)
const rec = (file, gain, chords) => ({ ...SECTIONS[0], name: '녹음 ' + file, file, gain, chords });
// A game plays three songs, the season's own and then guests that suit it. Summer is the liveliest: its drums come in sooner and
// play harder (drive), and the whole band is a little louder (level). Winter is the quiet one: slow songs only, and the hand held back however hard the board is fighting
export const SEASON_MUSIC = {
  spring: { songs: ['평조', '세마치'], guests: ['굿거리', '타령', '중모리'], rec: rec('flow', 1.02, [Bm7, G9, A4, D, Bm7, G9, G, D, Bm7, Bm7, G, D9, Bm, G, A4, D]) },
  summer: { songs: ['굿거리', '자진모리', '엇모리'], drive: 1.35, level: 1.25, rec: rec('summer', 1.4, [D9, Bm, Bm, D9, G, D9, Bm7, Bm, Bm7, D, G, Bm7, G, Bm7, G9, Bm]) },
  autumn: { songs: ['중모리', '타령'], guests: ['세마치', '평조', '진양'], rec: rec('evening', 1.1, [D9, A4, G9, D, G, Bm7, G, A4, D, A4, Bm7, D, G9, G9, D, D9]) },
  winter: { songs: ['진양'], guests: ['중모리', '평조'], drive: 0.5, level: 0.58, rec: rec('winter', 0.72, [D, A4, Bm7, D, G, Bm7, G, A4, D, A4, Bm7, D, G9, G9, D, D9]) }
};
// and of the one for danger and hard fighting (assets/music/music-battle.mp3), which is in E minor, the darker mode above
const Dmaj = [50, 54, 57, 62, 66];
export const BATTLE = { ...DARK, name: '전투 녹음', chords: [Em, Am, Dmaj, Bmin, Em, Am, G6, Em, Em, Am, Dmaj, Bmin, Em, Am, G6, Em] };
