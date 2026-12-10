// SUDAM sound: everything is scheduled on one beat clock so play and music stay in time (Lumines style).
// Instruments are synthesised: gayageum plucks (Karplus-Strong, rendered once into buffers), janggu and buk drums,
// FM bells, a gong, and go-stone clicks for captured groups.
import { SIXTEENTH } from './map.js';

const PENTA_PC = [2, 4, 6, 9, 11]; // D major pentatonic
const isPenta = (n) => PENTA_PC.includes(((n % 12) + 12) % 12);
const mtof = (n) => 440 * Math.pow(2, (n - 69) / 12);

export const AU = {
  ctx: null, on: true, t0: 0, step: 0, nextTime: 0, timer: null, intensity: 0.15, climax: false, countdown: false, settleQ: [],
  fxQ: [], playerTeam: 0, dieIdx: 0, spawnIdx: 0,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.on ? 0.85 : 0; this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; comp.connect(this.master);
    this.music = ctx.createGain(); this.music.gain.value = 0.55; this.music.connect(comp);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 0.8; this.sfx.connect(comp);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const nd = this.noise.getChannelData(0); for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
    // a large, soft hall
    const rlen = Math.floor(ctx.sampleRate * 3.8), rb = ctx.createBuffer(2, rlen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const dd = rb.getChannelData(ch); for (let i = 0; i < rlen; i++) dd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / rlen, 2.6); }
    this.verb = ctx.createConvolver(); this.verb.buffer = rb;
    const vg = ctx.createGain(); vg.gain.value = 0.38; this.verb.connect(vg).connect(comp);
    // ping-pong delay at a dotted eighth
    const dl = ctx.createDelay(1), dr = ctx.createDelay(1), fb = ctx.createGain(), mg = ctx.createChannelMerger(2), dlv = ctx.createGain();
    dl.delayTime.value = SIXTEENTH * 3; dr.delayTime.value = SIXTEENTH * 3; fb.gain.value = 0.33; dlv.gain.value = 0.28;
    this.delay = ctx.createGain(); this.delay.connect(dl); dl.connect(dr); dr.connect(fb); fb.connect(dl);
    dl.connect(mg, 0, 0); dr.connect(mg, 0, 1); mg.connect(dlv).connect(comp); dlv.connect(this.verb);
    this.buildStrings();
    this.ambience();
    this.loadVoices();
  },
  // short Korean call-outs (assets/voice); missing files are simply skipped
  voices: {},
  loadVoices() {
    for (const k of ['battle-start', 'king-danger', 'victory', 'defeat']) {
      fetch(`./assets/voice/${k}-ko.wav`).then((r) => r.ok ? r.arrayBuffer() : Promise.reject(new Error(k))).then((b) => this.ctx.decodeAudioData(b)).then((buf) => { this.voices[k] = buf; }).catch(() => {});
    }
  },
  sayAt: {},
  say(k, gap) {
    const b = this.voices[k]; if (!b || !this.ctx) return;
    const now = this.ctx.currentTime; if (gap && now - (this.sayAt[k] || -99) < gap) return; this.sayAt[k] = now;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; g.gain.value = 0.85;
    s.connect(g); g.connect(this.sfx); const v = this.ctx.createGain(); v.gain.value = 0.15; g.connect(v).connect(this.verb);
    s.start(now + 0.03);
  },
  // Karplus-Strong gayageum strings, one buffer per pentatonic note
  buildStrings() {
    const ctx = this.ctx, sr = ctx.sampleRate;
    this.ks = {};
    for (let n = 38; n <= 93; n++) {
      if (!isPenta(n)) continue;
      const f = mtof(n), p = Math.max(2, Math.floor(sr / f - 0.5)), dur = n < 55 ? 2.6 : n < 75 ? 2.0 : 1.4, L = Math.floor(sr * dur);
      const buf = ctx.createBuffer(1, L, sr), d = buf.getChannelData(0);
      let last = 0; const pos = 0.18; // pluck near the bridge for a bright attack
      for (let i = 0; i < p; i++) { const r = Math.random() * 2 - 1; last = last * 0.35 + r * 0.65; d[i] = last * (1 - 0.6 * Math.sin(Math.PI * i / p * (1 / pos)) ** 2); }
      const rho = n < 55 ? 0.9985 : 0.9965;
      for (let i = p; i < L; i++) d[i] = rho * 0.5 * (d[i - p] + d[i - p - 1 < 0 ? 0 : i - p - 1]);
      let pk = 0; for (let i = 0; i < L; i++) pk = Math.max(pk, Math.abs(d[i]));
      for (let i = 0; i < L; i++) d[i] *= 0.6 / (pk || 1);
      this.ks[n] = { buf, rate: f / (sr / (p + 0.5)) };
    }
  },
  ambience() {
    const ctx = this.ctx;
    const mk = (f, q, gain) => { const n = ctx.createBufferSource(); n.buffer = this.noise; n.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; const g = ctx.createGain(); g.gain.value = gain; n.connect(bp).connect(g).connect(this.music); n.start(); return { bp, g }; };
    const wind = mk(420, 0.6, 0.022), water = mk(2600, 3, 0.006);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.05; lg.gain.value = 240; lfo.connect(lg).connect(wind.bp.frequency); lfo.start();
    const lfo2 = ctx.createOscillator(), lg2 = ctx.createGain(); lfo2.frequency.value = 2.7; lg2.gain.value = 800; lfo2.connect(lg2).connect(water.bp.frequency); lfo2.start();
  },
  startMusic() { if (!this.ctx || this.timer) return; this.t0 = this.ctx.currentTime + 0.1; this.step = 0; this.nextTime = this.t0; this.timer = setInterval(() => this.schedule(), 25); },
  running() { return !!(this.ctx && this.timer && this.ctx.state === 'running'); },
  clockTime() { return this.ctx.currentTime - this.t0; },
  setOn(v) { this.on = v; if (this.master) this.master.gain.setTargetAtTime(v ? 0.85 : 0, this.ctx.currentTime, 0.05); },
  // D major colours that stay inside the pentatonic feel: Dadd9, Bm7(11), Gmaj9, A6sus2
  CHORDS: [[50, 54, 57, 64, 66], [47, 54, 57, 62, 64], [43, 50, 54, 57, 62], [45, 52, 57, 59, 66]],
  PENTA: [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86],
  schedule() { while (this.nextTime < this.ctx.currentTime + 0.12) { this.playStep(this.step, this.nextTime); this.step++; this.nextTime += SIXTEENTH; } },
  playStep(s, t) {
    const I = this.intensity, bar = Math.floor(s / 16) % 4, st = s % 16, ch = this.CHORDS[bar];
    if (st === 0) this.pad(ch, t, SIXTEENTH * 16, I);
    if (s % 32 === 0) this.buk(t, 0.22 + 0.25 * I);
    if (st === 0 || st === 10) this.pluck(ch[0] - 12, t, 0.13, 0, this.music, true);
    // janggu: calm pulse, then a driving pattern in battle, doubled at the climax
    if (I > 0.3 && I <= 0.55 && (st === 0 || st === 8)) this.kung(t, 0.16);
    if (I > 0.55 || this.climax) {
      const P = 'D..d..K.d.d.K.d.'[st];
      if (P === 'D') this.deong(t, 0.28); else if (P === 'K') this.kung(t, 0.22); else if (P === 'd') this.deok(t, 0.06);
      if (this.climax && st % 2 === 1) this.deok(t, 0.025);
    }
    if (this.countdown && st % 4 === 0) this.woodblock(t, 0.12);
    // gayageum arpeggio: sparse when calm, flowing in battle
    const density = I < 0.3 ? 4 : I < 0.6 ? 2 : 1;
    if (st % density === 0) {
      const pat = [0, 2, 4, 3, 5, 4, 2, 1], deg = (pat[(s / density | 0) % 8] + bar * 2) % this.PENTA.length;
      this.pluck(this.PENTA[deg], t, 0.07 + 0.04 * Math.min(1, I), 0, this.music);
    }
    // territory settled by the sweep line sounds on the grid, two notes per step at most
    for (let k = 0; k < 2 && this.settleQ.length; k++) { const q = this.settleQ.shift(); this.voiceAt(q.team, q.n, t + k * 0.012, 0.075, q.pan); }
    if (this.settleQ.length > 12) this.settleQ.length = 12;
    this.playFx(t, ch);
  },
  // ------------------------------------------------------------------ Lumines-style effects
  // Every effect waits for the next sixteenth and takes its pitch from the chord that is playing,
  // so a battle sounds like a melody being written over the music rather than noise on top of it.
  isFoe(team) { return this.playerTeam < 0 ? team === 1 : team !== this.playerTeam; },
  playFx(t, ch) {
    const q = this.fxQ; if (!q.length) return;
    const tones = []; for (const o of [24, 36]) for (const n of ch) tones.push(n + o); tones.sort((a, b) => a - b);
    let dies = 0, spawns = 0;
    for (let i = 0; i < q.length && (dies < 4 || spawns < 2);) {
      const e = q[i];
      if (e.k === 'die' && dies < 4) {
        // a flurry of falls in one step becomes a quick upward strum across the step
        const tt = t + dies * SIXTEENTH / 4, foe = this.isFoe(e.team);
        const n = tones[(this.dieIdx++) % tones.length] + (foe ? 12 : 0);
        this.blip(n, tt, foe ? 0.12 : 0.075, e.pan, foe);
        dies++; q.splice(i, 1);
      } else if (e.k === 'spawn' && spawns < 2) {
        const P = this.PENTA, n = P[(this.spawnIdx++) % 6 + 3] + (this.isFoe(e.team) ? 0 : 12);
        this.glass(n, t + spawns * 0.03, 0.035, e.pan, 0.45, 1.4); spawns++; q.splice(i, 1);
      } else i++;
    }
    if (q.length > 24) q.splice(0, q.length - 24);
  },
  qTime(div) { const now = this.ctx.currentTime + 0.012; if (!this.timer) return now; const S = SIXTEENTH * (div || 1); return this.t0 + Math.ceil((now - this.t0) / S) * S; },
  // glassy FM bell with an octave shimmer and a slight chorus; dreamy through the delay and hall
  glass(n, t, a, pan, dur, bright) {
    const ctx = this.ctx, f = mtof(n), out = ctx.createGain(); dur = dur || 0.9; bright = bright || 1;
    out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(a, t + 0.004); out.gain.exponentialRampToValueAtTime(0.0003, t + dur);
    for (const det of [-6, 6]) {
      const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain();
      car.frequency.value = f; car.detune.value = det; mod.frequency.value = f * 2;
      mg.gain.setValueAtTime(f * 0.9 * bright, t); mg.gain.exponentialRampToValueAtTime(f * 0.02, t + dur * 0.4);
      mod.connect(mg).connect(car.frequency); car.connect(out); car.start(t); mod.start(t); car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
    }
    const sh = ctx.createOscillator(), sg = ctx.createGain(); sh.type = 'sine'; sh.frequency.value = f * 2;
    sg.gain.setValueAtTime(0.0001, t); sg.gain.linearRampToValueAtTime(0.35, t + 0.01); sg.gain.exponentialRampToValueAtTime(0.0003, t + dur * 0.7);
    sh.connect(sg).connect(out); sh.start(t); sh.stop(t + dur);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) p.pan.value = pan || 0;
    const o = p ? (out.connect(p), p) : out;
    o.connect(this.sfx); const dv = ctx.createGain(); dv.gain.value = 0.9; o.connect(dv).connect(this.delay); const rv = ctx.createGain(); rv.gain.value = 1.3; o.connect(rv).connect(this.verb);
  },
  // a soldier falls: a bubbly pitch drop onto a chord tone, with a glass tail an octave up
  blip(n, t, a, pan, bright) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(), f = mtof(n);
    o.type = 'triangle'; o.frequency.setValueAtTime(f * (bright ? 1.5 : 0.75), t); o.frequency.exponentialRampToValueAtTime(f, t + 0.045);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0003, t + 0.22);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) p.pan.value = pan || 0;
    o.connect(g); const out = p ? (g.connect(p), p) : g; out.connect(this.sfx); out.connect(this.delay);
    o.start(t); o.stop(t + 0.25);
    this.glass(n + 12, t + 0.01, a * (bright ? 0.5 : 0.3), pan, bright ? 1.1 : 0.7, bright ? 1.2 : 0.6);
  },
  pad(ch, t, dur, I) {
    const ctx = this.ctx, lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4;
    lp.frequency.setValueAtTime(500 + I * 1100, t); lp.frequency.linearRampToValueAtTime(800 + I * 1500, t + dur / 2); lp.frequency.linearRampToValueAtTime(500 + I * 1100, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.034, t + 0.9); g.gain.setValueAtTime(0.034, t + dur - 0.4); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
    lp.connect(g); g.connect(this.music); g.connect(this.verb);
    ch.forEach((n) => [-7, 0, 7].forEach((c, i) => { const o = ctx.createOscillator(); o.type = i === 1 ? 'sine' : 'triangle'; o.frequency.value = mtof(n + 12); o.detune.value = c; o.connect(lp); o.start(t); o.stop(t + dur + 0.7); }));
  },
  // gayageum pluck with a little bend at the attack (nonghyeon)
  pluck(n, t, a, pan, dest, long) {
    if (!this.ks) return;
    let k = this.ks[n], shift = 0;
    if (!k) { for (let d = 1; d < 4 && !k; d++) { if (this.ks[n - d]) { k = this.ks[n - d]; shift = d; } else if (this.ks[n + d]) { k = this.ks[n + d]; shift = -d; } } if (!k) return; }
    const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain(), rate = k.rate * Math.pow(2, shift / 12);
    src.buffer = k.buf;
    src.playbackRate.setValueAtTime(rate * 1.012, t); src.playbackRate.linearRampToValueAtTime(rate, t + 0.07);
    if (long) { const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(rate * 0.008, t + 0.5); lfo.connect(lg).connect(src.playbackRate); lfo.start(t); lfo.stop(t + 2.4); }
    g.gain.value = a;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) p.pan.value = pan || 0;
    src.connect(g); const o = p ? (g.connect(p), p) : g;
    o.connect(dest || this.sfx); o.connect(this.verb); if (!long) o.connect(this.delay);
    src.start(t);
  },
  bell(n, t, a, dur, pan, dest) {
    const ctx = this.ctx, car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(), f = mtof(n);
    car.frequency.value = f; mod.frequency.value = f * 3.5;
    mg.gain.setValueAtTime(f * 1.1, t); mg.gain.exponentialRampToValueAtTime(f * 0.03, t + dur * 0.5);
    mod.connect(mg).connect(car.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) p.pan.value = pan || 0;
    car.connect(g); const o = p ? (g.connect(p), p) : g;
    o.connect(dest || this.sfx); o.connect(this.verb); o.connect(this.delay);
    car.start(t); mod.start(t); car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
  },
  drum(t, f0, f1, dec, a, noiseA, nf) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dec * 0.6);
    g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.001, t + dec); o.connect(g); g.connect(this.music); g.connect(this.verb); o.start(t); o.stop(t + dec + 0.02);
    if (noiseA) { const n = ctx.createBufferSource(); n.buffer = this.noise; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = nf; f.Q.value = 0.8; const ng = ctx.createGain(); ng.gain.setValueAtTime(noiseA, t); ng.gain.exponentialRampToValueAtTime(0.0005, t + 0.06); n.connect(f).connect(ng).connect(this.music); n.start(t, Math.random()); n.stop(t + 0.08); }
  },
  deong(t, a) { this.drum(t, 110, 62, 0.42, a, a * 0.5, 900); },
  kung(t, a) { this.drum(t, 80, 48, 0.55, a, 0, 0); },
  deok(t, a) { this.drum(t, 900, 700, 0.04, a * 0.6, a * 1.4, 3200); },
  buk(t, a) { this.drum(t, 64, 36, 0.95, a, a * 0.3, 220); },
  woodblock(t, a) { this.drum(t, 1250, 1180, 0.07, a, a * 0.3, 2500); },
  gong(t, a, f) {
    const ctx = this.ctx; f = f || 98;
    [[1, 1.41, a], [2.76, 1.1, a * 0.35]].forEach(([mul, ratio, amp]) => {
      const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
      car.frequency.value = f * mul; car.frequency.setValueAtTime(f * mul * 1.01, t); car.frequency.linearRampToValueAtTime(f * mul * 0.995, t + 2.5);
      mod.frequency.value = f * mul * ratio; mg.gain.setValueAtTime(f * 0.6, t); mg.gain.linearRampToValueAtTime(f * 1.5, t + 0.4); mg.gain.exponentialRampToValueAtTime(f * 0.1, t + 3);
      mod.connect(mg).connect(car.frequency);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(amp, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0005, t + 3.6);
      car.connect(g); g.connect(this.sfx); g.connect(this.verb); car.start(t); mod.start(t); car.stop(t + 3.7); mod.stop(t + 3.7);
    });
  },
  now() { return this.ctx ? this.ctx.currentTime + 0.005 : 0; },
  ok() { return !!(this.ctx && this.ks); },
  voiceAt(team, n, t, a, pan) { team ? this.bell(n, t, a * 0.55, 1.0, pan, this.sfx) : this.pluck(n, t, a * 1.4, pan, this.sfx); },
  chordNow() { return this.CHORDS[Math.floor(this.step / 16) % 4]; },
  holdNote(count, team, pan) {
    if (!this.ok()) return;
    const ch = this.chordNow(), tones = []; for (const o of [12, 24, 36]) for (const n of ch) tones.push(n + o); tones.sort((a, b) => a - b);
    const n = tones[Math.min(tones.length - 1, (count - 1) >> 1)], t = this.qTime(1);
    this.pluck(n, t, 0.14, pan, this.sfx); this.glass(n + 12, t, 0.05 + Math.min(0.04, count * 0.0015), pan, 0.5, 0.8 + Math.min(1, count / 30));
  },
  stamp(team, big, pan) {
    if (!this.ok()) return;
    const ctx = this.ctx, now = this.now(), t = this.qTime(2), ch = this.chordNow();
    // the brush lifts: a short airy swell that lands on the beat
    const n = ctx.createBufferSource(); n.buffer = this.noise; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(900, now); bp.frequency.exponentialRampToValueAtTime(5200, t);
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, now); ng.gain.exponentialRampToValueAtTime(0.05, t); ng.gain.exponentialRampToValueAtTime(0.0003, t + 0.12);
    n.connect(bp).connect(ng).connect(this.sfx); n.start(now, Math.random()); n.stop(t + 0.15);
    this.woodblock(t, 0.22); this.kung(t, 0.32);
    ch.slice(0, big ? 5 : 4).forEach((m, i) => { this.glass(m + 24, t + i * 0.028, 0.045, pan, 1.6, 1); if (i < 2) this.pluck(m + 12, t + i * 0.028, 0.1, pan, this.sfx); });
    if (big) this.glass(ch[0] + 48, t + 0.15, 0.03, pan, 2.0, 1.5);
  },
  spawn(team, pan) { if (this.ok()) this.fxQ.push({ k: 'spawn', team, pan }); },
  die(team, pan) { if (this.ok()) this.fxQ.push({ k: 'die', team, pan }); },
  swishAt: 0,
  swish(pan) {
    if (!this.ok()) return; const ctx = this.ctx, t = this.now(); if (t - this.swishAt < 0.07) return; this.swishAt = t;
    const n = ctx.createBufferSource(); n.buffer = this.noise; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(1800 + Math.random() * 1500, t); f.Q.value = 1.2;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.03, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.16);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) p.pan.value = pan || 0;
    n.connect(f).connect(g); (p ? (g.connect(p), p) : g).connect(this.sfx); n.start(t, Math.random()); n.stop(t + 0.18);
  },
  pop(team, pan) { if (!this.ok()) return; const ch = this.chordNow(); this.voiceAt(team, ch[(Math.random() * ch.length) | 0] + 24, this.now(), 0.03, pan); },
  clash(team, pan) { if (!this.ok()) return; const t = this.now(); this.drum(t, 520 + Math.random() * 200, 420, 0.05, 0.05, 0.03, 1800); },
  fade(team, pan) { if (!this.ok()) return; const t = this.now(), n = this.PENTA[(Math.random() * 4) | 0] - (team ? 0 : 12); this.voiceAt(team, n, t, 0.04, pan); },
  // a captured group: go stones dropped into the bowl
  capture(count, pan) {
    if (!this.ok()) return;
    const ctx = this.ctx, t0 = this.now(), k = Math.min(7, 2 + Math.floor(count / 3));
    for (let i = 0; i < k; i++) {
      const t = t0 + i * (0.05 + Math.random() * 0.05);
      const n = ctx.createBufferSource(); n.buffer = this.noise; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3600 + Math.random() * 800; f.Q.value = 1.5;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.02);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) p.pan.value = (pan || 0) + (Math.random() - 0.5) * 0.3;
      n.connect(f).connect(g); (p ? (g.connect(p), p) : g).connect(this.sfx); g.connect(this.verb); n.start(t, Math.random()); n.stop(t + 0.03);
      const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.value = 2100 + Math.random() * 400; og.gain.setValueAtTime(0.05, t); og.gain.exponentialRampToValueAtTime(0.0005, t + 0.03); o.connect(og).connect(this.sfx); o.start(t); o.stop(t + 0.04);
    }
    this.gong(t0 + 0.05, 0.05, 147);
    const t = this.qTime(1), ch = this.chordNow(), run = []; for (const o of [24, 36, 48]) for (const n of ch) run.push(n + o); run.sort((a, b) => a - b);
    const m = Math.min(run.length, 6 + Math.floor(count / 4));
    for (let i = 0; i < m; i++) this.glass(run[i], t + i * SIXTEENTH / 2, 0.045, (pan || 0) + Math.sin(i) * 0.4, 1.2, 1.3);
  },
  alarm() { if (!this.ok()) return; const t = this.now(); this.gong(t, 0.09, 110); this.bell(81, t + SIXTEENTH, 0.04, 1.2, 0, this.sfx); this.bell(76, t + SIXTEENTH * 3, 0.035, 1.2, 0, this.sfx); },
  flagUp(team, pan) { if (!this.ok()) return; const t = this.now(); this.gong(t, 0.07, team ? 131 : 98); this.voiceAt(team, 74, t + 0.1, 0.06, pan); this.voiceAt(team, 81, t + 0.2, 0.05, pan); },
  flagDown(team, pan) { if (!this.ok()) return; const t = this.now(); this.voiceAt(team, 69, t, 0.05, pan); this.voiceAt(team, 62, t + 0.12, 0.05, pan); },
  charge(team, pan) { if (!this.ok()) return; const t = this.now(); this.buk(t, 0.35); this.deong(t + SIXTEENTH, 0.3); this.deong(t + SIXTEENTH * 2, 0.3); [62, 66, 69, 74].forEach((n, i) => this.voiceAt(team, n + 12, t + i * 0.05, 0.05, pan)); },
  cmd(team, pan) { if (!this.ok()) return; const t = this.now(); [74, 78, 81].forEach((n, i) => this.voiceAt(team, n, t + i * 0.06, 0.035, pan)); },
  settle(team, y01, pan) { const i = Math.round((1 - y01) * (this.PENTA.length - 1)); this.settleQ.push({ team, n: this.PENTA[i], pan }); },
  sting(win) {
    if (!this.ok()) return;
    const t = this.now() + 0.05, ns = win ? [62, 64, 66, 69, 71, 74, 76, 78, 81, 86] : [81, 78, 74, 71, 69, 66, 62];
    ns.forEach((n, i) => this.pluck(n, t + i * 0.07, 0.12, (i % 2 ? 0.3 : -0.3), this.sfx));
    this.gong(t + ns.length * 0.07, 0.12, win ? 98 : 82);
  }
};
