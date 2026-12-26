// SUDAM instruments: the drums, gongs and strings, worked out once from how each one sounds and kept as short recordings.
// A drum head is a set of ringing modes whose pitch sinks as the stroke relaxes, with the noise of the stick on top; a gong
// is a crowd of partials that beat against each other and bloom late; a string is a looped wave that loses its highs as it
// goes round, heard through the wooden body it is stretched on. Playing a recording also costs a phone far less than
// running the oscillators for every stroke.
const TAU = Math.PI * 2;
const rng = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// modes: [frequency, seconds to fall by 60 dB, level, seconds to swell]; glide: how much sharper the stroke starts, and how fast it settles
function modes(d, sr, list, glide = 0, settle = 0.03, ph = 0) {
  for (const [f, dec, a, swell = 0] of list) {
    if (f > sr * 0.45) continue;
    const k = Math.exp(-6.9 / (dec * sr)), gk = Math.exp(-1 / (settle * sr)), n = Math.min(d.length, Math.ceil(dec * 1.25 * sr)); let e = a, g = glide, p = ph;
    for (let i = 0; i < n; i++) { d[i] += Math.sin(p) * e * (swell ? 1 - Math.exp(-i / (swell * sr)) : 1); p += TAU * f * (1 + g) / sr; e *= k; g *= gk; }
  }
}
// a burst of noise between two frequencies, dying away in dec seconds
function burst(d, sr, r, at, dec, a, lo, hi) {
  const cl = Math.exp(-TAU * hi / sr), ch = Math.exp(-TAU * lo / sr), i0 = Math.floor(at * sr), n = Math.min(d.length - i0, Math.ceil(dec * 1.3 * sr)), k = Math.exp(-6.9 / (dec * sr)); let l1 = 0, l2 = 0, l3 = 0, e = a;
  for (let i = 0; i < n; i++) { const v = r() * 2 - 1; l1 += (1 - cl) * (v - l1); l2 += (1 - cl) * (l1 - l2); l3 += (1 - ch) * (l2 - l3); d[i0 + i] += (l2 - l3) * e * 2.2; e *= k; }
}
const finish = (d, sr, peak = 1, tail = 0.02) => { let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); const g = peak / (pk || 1), n = Math.floor(tail * sr), a = Math.floor(0.0006 * sr); for (let i = 0; i < d.length; i++) d[i] *= g * Math.min(1, i / a) * Math.min(1, (d.length - i) / n); return d; };

const HEAD = [1, 1.594, 2.136, 2.296, 2.653, 2.918, 3.156, 3.50, 3.60];
const DRUMS = {
  // 북: a barrel drum, deep and round, the wooden shell answering
  buk: (d, sr, r) => { modes(d, sr, HEAD.map((m, i) => [66 * m * (1 + (r() - 0.5) * 0.01), 1.15 / (1 + i * 0.75), i ? 0.42 / (i + 0.4) : 1]), 0.42, 0.028); modes(d, sr, [[186, 0.16, 0.16], [331, 0.10, 0.10], [512, 0.07, 0.06]]); burst(d, sr, r, 0, 0.05, 0.9, 60, 900); burst(d, sr, r, 0, 0.012, 0.5, 900, 4200); },
  // 궁: the left head of the 장구, struck with the round-headed beater
  kung: (d, sr, r) => { modes(d, sr, HEAD.slice(0, 7).map((m, i) => [84 * m * (1 + (r() - 0.5) * 0.012), 0.62 / (1 + i * 0.9), i ? 0.34 / (i + 0.3) : 1]), 0.30, 0.022); modes(d, sr, [[248, 0.09, 0.12]]); burst(d, sr, r, 0, 0.035, 0.5, 50, 600); },
  // 덕: the right head, cracked with the thin bamboo stick, a grace stroke just before it
  deok: (d, sr, r) => { const n = Math.floor(0.011 * sr), t = new Float32Array(d.length - n); modes(t, sr, HEAD.slice(0, 6).map((m, i) => [342 * m, 0.17 / (1 + i * 0.35), 0.62 / (1 + i * 0.5)]), 0.10, 0.012); burst(t, sr, r, 0, 0.045, 1.5, 1500, 8200); burst(t, sr, r, 0, 0.009, 1.4, 3000, 12000); for (let i = 0; i < t.length; i++) { d[i + n] += t[i]; if (i < sr * 0.03) d[i] += t[i] * 0.22; } },
  // 덩: both heads at once
  deong: (d, sr, r) => { DRUMS.kung(d, sr, r); const t = new Float32Array(d.length); DRUMS.deok(t, sr, r); for (let i = 0; i < d.length; i++) d[i] += t[i] * 0.55; },
  // 목탁: a hollow block of wood
  wood: (d, sr, r) => { modes(d, sr, [[608, 0.13, 1], [1012, 0.08, 0.42], [1655, 0.05, 0.36], [2490, 0.035, 0.2]], 0.05, 0.008); burst(d, sr, r, 0, 0.008, 0.7, 900, 5200); },
  // 꽹과리: the small brass gong, many close partials ringing against each other, a little flat as it settles
  kkwaeng: (d, sr, r) => { const L = []; for (let i = 0; i < 26; i++) { const f = 640 * Math.pow(1.128, i) * (1 + (r() - 0.5) * 0.05), a = (i === 3 || i === 6 ? 1.5 : 1) * Math.exp(-Math.abs(i - 7) * 0.13), q = 0.95 / (1 + i * 0.07); L.push([f, q, a, i > 9 ? 0.004 : 0], [f * (1.004 + r() * 0.006), q * 0.8, a * 0.7]); } modes(d, sr, L, 0.018, 0.05, 1); burst(d, sr, r, 0, 0.012, 3, 2000, 9000); },
  // 편경: a chime of jade at D5, stone partials far apart, the hum a hair out with itself, a dry click of horn
  jade: (d, sr, r) => { const f = 587.33; modes(d, sr, [[f, 1.5, 1], [f * 1.0016, 1.2, 0.5], [f * 2.0, 0.9, 0.20], [f * 2.71, 0.55, 0.34], [f * 4.13, 0.30, 0.22], [f * 5.95, 0.16, 0.15]], 0, 0.03); burst(d, sr, r, 0, 0.010, 0.8, 2500, 9500); },
  // 징: the large gong. The low tone comes first, the shimmer swells in behind it, and the pitch leans upward as it opens
  jing: (d, sr, r) => { const R = [1, 1.506, 1.987, 2.41, 2.76, 3.17, 3.62, 4.12, 4.71, 5.38, 6.02, 6.9, 7.8, 9.1]; const L = []; R.forEach((m, i) => { const f = 98 * m * (1 + (r() - 0.5) * 0.008), a = (i === 0 ? 1.1 : i === 2 ? 0.8 : 0.62) / (1 + i * 0.32); L.push([f, 4.6 / (1 + i * 0.22), a, i < 2 ? 0.012 : 0.05 + i * 0.022], [f * (1.0022 + r() * 0.0035), 4.0 / (1 + i * 0.25), a * 0.75, 0.03 + i * 0.025]); }); modes(d, sr, L, -0.022, 0.42); burst(d, sr, r, 0, 0.05, 0.35, 60, 700); }
};
const LEN = { buk: 1.3, kung: 0.75, deok: 0.26, deong: 0.75, wood: 0.18, kkwaeng: 1.0, jade: 1.6, jing: 5.0 };
// two takes of each drum, so a roll does not repeat one identical stroke
export function buildDrum(ctx, k) {
  const sr = ctx.sampleRate, i = Object.keys(DRUMS).indexOf(k);
  return (k === 'jing' || k === 'jade' ? [1] : [1, 2]).map((s) => { const b = ctx.createBuffer(1, Math.floor(LEN[k] * sr), sr), d = b.getChannelData(0); DRUMS[k](d, sr, rng(s * 101 + i * 7)); finish(d, sr); return b; });
}

// 가야금 (and 거문고 below about D3, plucked with a bamboo plectrum that knocks on the soundboard)
export function buildString(ctx, f, low) {
  const sr = ctx.sampleRate, dur = low ? 3.4 : f < 330 ? 2.8 : f < 700 ? 2.2 : 1.5, L = Math.floor(sr * dur), out = new Float32Array(L), r = rng(Math.round(f * 10));
  const loss = low ? 0.36 : Math.max(0.05, Math.min(0.30, 0.34 - f / 2600)); // how much of its highs the string gives up on each round trip: a short string makes many
  // the same pluck shakes the string in two planes that die away at different speeds, a hair apart in pitch: the slow beating of silk
  for (const [det, amp, t60, br] of [[1, 1, dur * 1.15, loss], [1.0009, 0.5, dur * 0.7, loss + 0.08]]) {
    const P = sr / (f * det) - br, M = Math.floor(P), fr = P - M, ap = (1 - fr) / (1 + fr), d = new Float32Array(L + 2); let lp = 0, px = 0, py = 0;
    // the shape the string is pulled into, written as its overtones: strongest where the finger is not, thinning out upward.
    // (it used to start from noise, which gave every string a different, sometimes hollow, colour and loudness)
    const at = low ? 0.11 : 0.15, H = Math.min(low ? 60 : 40, Math.floor(M * 0.45)), x = new Float32Array(M);
    for (let h = 1; h <= H; h++) { const a = Math.pow(h, low ? -0.95 : -0.85) * (0.12 + Math.abs(Math.sin(Math.PI * h * at))) / (1 + Math.pow(h * f / 6500, 2)), p = r() * TAU, w = TAU * h / M; for (let i = 0; i < M; i++) x[i] += a * Math.sin(w * i + p); }
    for (let i = 0; i < M; i++) d[i] = x[i];
    const rho = Math.pow(0.001, 1 / (f * t60));
    for (let i = M; i < L; i++) { const a = d[i - M], b = i - M - 1 >= 0 ? d[i - M - 1] : 0, v = rho * ((1 - br) * a + br * b); const y = ap * v + px - ap * py; px = v; py = y; d[i] = y; }
    for (let i = 0; i < L; i++) out[i] += d[i] * amp;
  }
  // the paulownia body: a few broad resonances under the string
  const src = out.slice();
  for (const [bf, q, g] of low ? [[118, 5, 0.30], [236, 6, 0.24], [470, 7, 0.14]] : [[214, 6, 0.22], [438, 7, 0.20], [905, 8, 0.13]]) { const w = TAU * bf / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al, c1 = 2 * Math.cos(w) / a0, c2 = (1 - al) / a0, b0 = al / a0; let y1 = 0, y2 = 0, x1 = 0, x2 = 0; for (let i = 0; i < L; i++) { const y = b0 * (src[i] - x2) + c1 * y1 - c2 * y2; x2 = x1; x1 = src[i]; y2 = y1; y1 = y; out[i] += y * g * 4; } }
  if (low) { burst(out, sr, r, 0, 0.03, 0.5, 90, 1500); modes(out, sr, [[172, 0.07, 0.22]]); } else burst(out, sr, r, 0, 0.007, 0.25, 1200, 6000);
  finish(out, sr, 0.6, 0.12);
  const b = ctx.createBuffer(1, L, sr); b.getChannelData(0).set(out); return b;
}

// a wooden hall open to the garden: a few early returns from the walls and floor, then a tail that darkens as it fades
export function buildHall(ctx, sec = 2.7) {
  const sr = ctx.sampleRate, L = Math.floor(sr * sec), b = ctx.createBuffer(2, L, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch), r = rng(41 + ch * 13); let l1 = 0, l2 = 0;
    for (let i = 0; i < L; i++) { const u = i / sr, fc = 1100 + 7600 * Math.exp(-u * 2.6), c = Math.exp(-TAU * fc / sr), v = r() * 2 - 1; l1 += (1 - c) * (v - l1); l2 += (1 - c) * (l1 - l2); d[i] = l2 * Math.exp(-u * 6.9 / sec) * Math.min(1, u / 0.035) * (1 + 0.9 * Math.exp(-u * 2)); }
    for (const [ms, g] of [[11, 0.5], [19, 0.42], [27, 0.36], [38, 0.3], [53, 0.24], [71, 0.18]]) { const k = Math.floor((ms * (1 + (r() - 0.5) * 0.24)) / 1000 * sr); for (let j = 0; j < 24; j++) d[k + j] += g * 0.5 * (r() * 2 - 1) * (1 - j / 24); }
  }
  return b;
}
