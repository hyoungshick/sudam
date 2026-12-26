// How land sounds as the golden line settles it. A style has step(AU, e), called on every sixteenth in which land was laid,
// and end(AU, e), called once where an unbroken stretch closes.
// e: k (which sixteenth of the run, from 1), n (cells now), total (cells so far), beat (0 on the beat, 1 to 3 between), i (a place on
// sc, the chord's notes from low to high: land near the top of the board and long runs lie higher), a (loudness), w (how wide
// the finished run was, 0 to 1), foe (the rival's land: kept short and soft in every style)
import { SIXTEENTH as S } from './map.js';
const at = (e, i) => e.sc[Math.max(0, Math.min(e.top, i))];
// the rival's land is the same in every style: a small far bell on the beat, so the ear knows whose it is
const foe = (AU, e) => { if (e.k === 1 || e.beat === 0) if (AU.fxRoom(2, 1, e.t)) AU.bell(at(e, e.i), e.t, e.a * 0.5, 0.9, e.pan, AU.sfx); };
// 싸랭: the nail drawn across the strings
const strum = (AU, e, a) => { const n = 4 + Math.round(e.w * 4), i0 = Math.max(0, e.top - n); for (let k = 0; k <= n; k++) AU.pluck(at(e, i0 + k), e.t + k * 0.024, a * (0.45 + 0.55 * k / n), -0.4 + 0.8 * k / n, AU.sfx); };

// gain: evens the styles out, measured on the phone's band (tools/render-music.cjs, the only- scenes)
export const LAND = {
  // a string for every sixteenth, thicker the more land there is, with a glassy bell over it
  flow: { step(AU, e) {
    if (AU.fxRoom(2, 1, e.t)) AU.voiceAt(e.team, at(e, e.i), e.t, e.a, e.pan);
    if (!e.foe && e.n >= 4 && AU.fxRoom(3, 0.7, e.t)) AU.glass(at(e, e.i) + 12, e.t, 0.018 + 0.02 * e.big, e.pan, 0.9, 0.8);
    if (e.n >= 6 && AU.fxRoom(2, 1, e.t)) AU.voiceAt(e.team, at(e, e.i + 2), e.t + 0.008, e.a * 0.65, -e.pan * 0.5);
    if (e.n >= 14 && AU.fxRoom(2, 1, e.t)) AU.voiceAt(e.team, at(e, e.i - 3), e.t + 0.016, e.a * 0.55, e.pan * 0.5);
  } },
  // 당: one clear stroke where the land begins, and one on each beat while it goes on
  dang: { gain: 1.5, step(AU, e) { if (e.foe) return foe(AU, e); if (e.k === 1 || e.beat === 0) AU.dang(at(e, 2 + (e.k >> 2) * 2), e.t, e.a * 2.6, e.pan); } },
  // 당, 동, 당, 싸랭: the strokes climb the chord by eighths and a wide field closes with a sweep across the strings
  ssaraeng: {
    gain: 1.35,
    step(AU, e) { if (e.foe) return foe(AU, e); if (e.k === 1) AU.dang(at(e, 1), e.t, e.a * 2.4, e.pan); else if (e.beat % 2 === 0) AU.dang(at(e, 1 + (e.k >> 1)), e.t, e.a * (e.beat ? 1.4 : 2.0), e.pan); },
    end(AU, e) { if (e.foe || e.total < 10) return; strum(AU, e, e.a * 1.7); AU.dang(at(e, e.top - 1), e.t + S, e.a * (1.8 + e.w), 0); if (e.total >= 30) AU.glass(at(e, e.top) + 12, e.t + S, 0.03, 0, 1.8, 1); }
  },
  // 덩, 덕, 당: the janggu lays the land and the string signs it
  deong: {
    gain: 1.45,
    step(AU, e) { if (e.foe) return foe(AU, e); if (e.k === 1) { AU.hit('deong', e.t, e.a * 3.4, { dest: AU.sfx }); AU.dang(at(e, 1), e.t, e.a * 1.5, e.pan); } else if (e.beat === 0) AU.hit('kung', e.t, e.a * 2.2, { dest: AU.sfx }); else if (e.beat === 2) AU.hit('deok', e.t, e.a * 1.1, { dest: AU.sfx }); },
    end(AU, e) { if (e.foe || e.total < 6) return; AU.hit('deong', e.t, e.a * (2.6 + 1.6 * e.w), { dest: AU.sfx }); AU.dang(at(e, 3 + Math.round(e.w * 3)), e.t, e.a * 2.4, 0); }
  },
  // 둥: the geomungo, low and grave, a stroke to the beat
  doong: {
    gain: 1.2,
    step(AU, e) { if (e.foe) return foe(AU, e); if (e.k === 1 || e.beat === 0) { const n = e.ch[(e.k >> 2) % 3]; AU.pluck(n < 43 ? n + 12 : n, e.t, e.a * 3.4, 0, AU.sfx, true); if (AU.fxRoom(2, 1, e.t)) AU.pluck(n + 12, e.t + 0.012, e.a * 1.6, e.pan, AU.sfx); } },
    end(AU, e) { if (e.foe || e.total < 14) return; AU.dang(at(e, 0), e.t, e.a * 2.2, 0); }
  },
  // 편경: jade, clear and cool, a chime to every eighth and a pair to close
  jade: {
    gain: 1.4,
    step(AU, e) { if (e.foe) return foe(AU, e); if (e.k === 1 || e.beat % 2 === 0) AU.jade(at(e, e.i), e.t, e.a * (e.beat ? 1.3 : 1.9), e.pan); },
    end(AU, e) { if (e.foe || e.total < 10) return; AU.jade(at(e, e.top - 2), e.t, e.a * 1.8, -0.3); AU.jade(at(e, e.top), e.t + S, e.a * 2.0, 0.3); }
  }
};
export const LAND_NOW = 'flow';
