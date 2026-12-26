// How land sounds as the golden line settles it. A style has step(AU, e), called on every sixteenth in which land was laid,
// and end(AU, e), called once where an unbroken stretch closes.
// e: k (which sixteenth of the run, from 1), n (cells now), total (cells so far), beat (0 on the beat, 1 to 3 between), i (a place on
// sc, the chord's notes from low to high: land near the top of the board and long runs lie higher), a (loudness), w (how wide
// the finished run was, 0 to 1), foe (the rival's land: kept short and soft in every style)
import { SIXTEENTH as S } from './map.js';
const at = (e, i) => e.sc[Math.max(0, Math.min(e.top, i))];
// the rival's land is the same in every style: a small far bell on the beat, so the ear knows whose it is
const foe = (AU, e) => { if (e.k === 1 || e.beat === 0) if (AU.fxRoom(2, 1, e.t)) AU.bell(at(e, e.i), e.t, e.a * 0.5, 0.9, e.pan, AU.sfx); };
const doong = (AU, e, n, v) => { AU.pluck(n < 43 ? n + 12 : n, e.t, e.a * 3.4 * v, 0, AU.sfx, true); if (AU.fxRoom(2, 1, e.t)) AU.pluck(n + 12, e.t + 0.012, e.a * 1.6 * v, e.pan * 0.5, AU.sfx); };

// gain: evens the styles out, measured on the phone's band (tools/render-music.cjs, the only- scenes)
export const LAND = {
  // a string for every sixteenth, thicker the more land there is, with a glassy bell over it
  flow: { step(AU, e) {
    if (AU.fxRoom(2, 1, e.t)) AU.voiceAt(e.team, at(e, e.i), e.t, e.a, e.pan);
    if (!e.foe && e.n >= 4 && AU.fxRoom(3, 0.7, e.t)) AU.glass(at(e, e.i) + 12, e.t, 0.018 + 0.02 * e.big, e.pan, 0.9, 0.8);
    if (e.n >= 6 && AU.fxRoom(2, 1, e.t)) AU.voiceAt(e.team, at(e, e.i + 2), e.t + 0.008, e.a * 0.65, -e.pan * 0.5);
    if (e.n >= 14 && AU.fxRoom(2, 1, e.t)) AU.voiceAt(e.team, at(e, e.i - 3), e.t + 0.016, e.a * 0.55, e.pan * 0.5);
  } },
  // 둥: the geomungo, low and grave. A stroke where the land begins and one to the beat, and where a wide field closes, the
  // string and its octave together
  doong: {
    gain: 1.2,
    step(AU, e) { if (e.foe) return foe(AU, e); if (e.k === 1 || e.beat === 0) doong(AU, e, e.ch[(e.k >> 2) % 3], 1); },
    end(AU, e) { if (!e.foe && e.total >= 14) doong(AU, e, e.ch[0], 1.1 + 0.4 * e.w); }
  },
  // both: 둥 opens and closes the house, and between them the strings and glass run over it as before, a little lighter
  both: {
    step(AU, e) { if (e.foe) return foe(AU, e); if (e.k === 1) doong(AU, e, e.ch[0], 1.15); LAND.flow.step(AU, { ...e, a: e.a * 0.85 }); },
    end(AU, e) { if (!e.foe && e.total >= 14) doong(AU, e, e.ch[0], 1.2 + 0.5 * e.w); }
  }
};
export const LAND_NOW = 'flow';
