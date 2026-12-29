// SUDAM sound: everything is scheduled on one beat clock so play and music stay in time (Lumines style).
// The strings, drums and gongs come from instruments.js, worked out once when the sound starts; the flute, the fiddle, the
// glass bells and the go-stone clicks are played live.
import { SIXTEENTH, clamp } from './map.js';
import { getLang } from './i18n.js';
import { buildDrum, buildString, buildHall } from './instruments.js';
import { SECTIONS, DARK, MYSTIC, SEASON_MUSIC, BATTLE } from './tunes.js';
import { LAND, LAND_NOW } from './landsound.js';
import { pickKey } from './own.js';

const PENTA_PC = [2, 4, 6, 9, 11]; // D major pentatonic
const isPenta = (n) => PENTA_PC.includes(((n % 12) + 12) % 12);
const mtof = (n) => 440 * Math.pow(2, (n - 69) / 12);

export const AU = {
  ctx: null, on: true, musicVol: 1, sfxVol: 1, t0: 0, step: 0, nextTime: 0, timer: null, intensity: 0.15, climax: false, countdown: false, settleQ: [], acc: [null, null], run: [null, null],
  fxQ: [], lowPower: /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.hardwareConcurrency || 8) <= 4, playerTeam: 0, dieIdx: 0, spawnIdx: 0, tension: 0,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // a slightly larger output buffer: effects are quantised to the sixteenth anyway, and phones glitch less
    let ctx; try { ctx = new AC({ latencyHint: 'balanced' }); } catch (e) { ctx = new AC(); } this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = this.on ? 0.85 : 0; this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3;
    // a brick-wall limiter last, so a pile of notes never clips into crackle
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
    comp.connect(lim).connect(this.master);
    // the player's own volume settings sit after the game's music and effects buses, which the game moves itself
    this.musicUser = ctx.createGain(); this.musicUser.gain.value = this.musicVol; this.musicUser.connect(comp);
    this.sfxUser = ctx.createGain(); this.sfxUser.gain.value = this.sfxVol; this.sfxUser.connect(comp);
    // the game's music breathes with the board: a big moment dips it on the beat and lets it swell back (pump), and a
    // menu laid over a game in progress muffles music and effects alike, as if heard through the paper door (muffle)
    this.muf = ctx.createBiquadFilter(); this.muf.type = 'lowpass'; this.muf.frequency.value = Math.min(20000, ctx.sampleRate * 0.45); this.muf.Q.value = 0.5; this.muf.connect(comp);
    this.musicUser.disconnect(); this.musicUser.connect(this.muf); this.sfxUser.disconnect(); this.sfxUser.connect(this.muf);
    this.pumpG = ctx.createGain(); this.pumpG.connect(this.musicUser);
    this.bus = ctx.createGain(); this.bus.gain.value = this.MUSIC; this.bus.connect(this.pumpG); // all music, played and recorded; duck() moves it
    // the played music on its way there: nothing below what a phone can sound, less mud under the strings, and air on top.
    // (the recordings were mastered already and go to the bus directly)
    this.music = ctx.createGain(); this.music.gain.value = this.PLAYED;
    let eq = this.music; for (const [type, f, q, g] of [['highpass', 48, 0.7, 0], ['lowshelf', 130, 0.7, -4], ['peaking', 290, 0.8, -4], ['peaking', 2600, 0.7, 4], ['highshelf', 6000, 0.7, 4]]) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; eq.connect(b); eq = b; }
    eq.connect(this.bus);
    // drums go their own way to the bus: full in the body, with the crack of the stick held back (brightened with the strings it scratched)
    this.drumIn = ctx.createGain(); this.drumIn.gain.value = this.DRUMS; const dr0 = ctx.createBiquadFilter(); dr0.type = 'highshelf'; dr0.frequency.value = 1800; dr0.gain.value = -7; this.drumIn.connect(dr0).connect(this.bus);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 0.8; this.sfx.connect(this.sfxUser);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const nd = this.noise.getChannelData(0); for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
    // a large, soft hall
    this.verb = ctx.createConvolver(); this.verb.buffer = buildHall(ctx);
    this.drumSend = ctx.createGain(); this.drumSend.gain.value = 0.55; this.drumSend.connect(this.verb);
    const vg = ctx.createGain(); vg.gain.value = 0.38; this.verb.connect(vg).connect(this.muf);
    // ping-pong delay at a dotted eighth
    const dl = ctx.createDelay(1), dr = ctx.createDelay(1), fb = ctx.createGain(), mg = ctx.createChannelMerger(2), dlv = ctx.createGain();
    dl.delayTime.value = SIXTEENTH * 3; dr.delayTime.value = SIXTEENTH * 3; fb.gain.value = 0.33; dlv.gain.value = 0.28;
    this.delay = ctx.createGain(); this.delay.connect(dl); dl.connect(dr); dr.connect(fb); fb.connect(dl);
    dl.connect(mg, 0, 0); dr.connect(mg, 0, 1); mg.connect(dlv).connect(this.muf); dlv.connect(this.verb);
    this.buildAll();
    this.ambience();
    this.loadLoops();
    this.loadVoices();
  },
  // recorded loops (assets/music, 100 BPM). Only those in the game's key and tempo are used: calm and evening take turns on
  // the menus, the season's own (flow) takes turns with the written songs in mid-game, battle is for danger and hard fighting, and climax plays under the last 30 seconds
  loops: {}, loopNow: null, menu: false,
  // how loud each part is, set by measuring the mix (tools/render-music.cjs): a game must grow from its calm opening through
  // battle to the last thirty seconds, and never fall back when the recording takes over
  // MUSIC is all of it together: what the hand does (seals, land, captures) has to stand in front of the music, not under it
  MUSIC: 0.36, PLAYED: 1.9, DRUMS: 1.35, LOOP_GAIN: { calm: 0.42, climax: 0.95, evening: 0.94, battle: 1.12 }, LOOP_PHASE: { calm: 0, climax: 0.03, evening: 0, flow: 0, battle: 0 }, LOOP_IN: { calm: 2.2, climax: 0.35, evening: 2.2, flow: 0.25, battle: 0.15 },
  LOOP_SEC: { calm: 19.2, climax: 19.2, evening: 38.4, flow: 38.4, battle: 38.4 }, MENU: { calm: 2, evening: 1 }, // (how many times round before the other takes over)
  // the calm recording is in C minor. Played a semitone down it is in B minor, the relative of the game's D: the menus, the
  // sting that ends a game and the music of the next one are then one family of notes
  LOOP_RATE: { calm: Math.pow(2, -1 / 12), climax: 1, evening: 1, flow: 1, battle: 1 },
  // every recording is asked for in one way (need): once at a time, and again at the next game or menu if it did not come. So a
  // moment without a network costs one game its recording, never the whole visit; meanwhile the written songs simply go on
  ALWAYS: ['calm', 'climax', 'evening', 'battle'], loading: {}, fetchLoop: null, flowFile: null,
  loadLoops() {
    // the long ones are kept at 32 kHz, which loses nothing they hold and spares a phone a third of the memory
    const Off = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext, low = Off ? new Off(2, 1, 32000) : this.ctx;
    this.fetchLoop = (f) => fetch(`./assets/music/music-${f}.mp3`).then((r) => r.ok ? r.arrayBuffer() : Promise.reject(new Error(f)))
      .then((b) => (f === 'calm' || f === 'climax' ? this.ctx : low).decodeAudioData(b)).then((buf) => f === 'calm' ? this.fillBreaths(buf) : buf);
    this.needLoops();
  },
  need(f) {
    if (!this.fetchLoop || this.loading[f]) return; this.loading[f] = true;
    this.fetchLoop(f).then((buf) => {
      if (this.ALWAYS.includes(f)) this.loops[f] = buf;
      if (f === this.flowFile) this.loops.flow = buf;
      if (f === 'calm') { this.calmFailed = false; if (this.menu) this.setMenu(true); }
    }).catch(() => { if (f === 'calm') this.calmFailed = true; }).finally(() => { delete this.loading[f]; });
  },
  // of the seasons' recordings only the one being played is kept in memory; it has the first two songs (38 s) to arrive
  seasonRec() { return SEASON_MUSIC[this.season].rec; },
  needLoops() {
    for (const f of this.ALWAYS) if (!this.loops[f]) this.need(f);
    const f = this.seasonRec().file; if (this.flowFile !== f) { this.flowFile = f; this.loops.flow = this.loops[f] && this.ALWAYS.includes(f) ? this.loops[f] : null; }
    if (!this.loops.flow) this.need(f);
  },
  fillBreaths(buf) {
    const sr = buf.sampleRate, lag = Math.round(1.2 * sr);
    const spots = [[7.85, 8.75], [17.15, 18.47]]; // seconds of each breath, the second ending just before the next downbeat
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c), src = Float32Array.from(d); let lp = 0;
      for (const [a, b] of spots) {
        const i0 = Math.round(a * sr), i1 = Math.round(b * sr), up = 0.25 * sr, down = 0.12 * sr;
        for (let i = i0; i < i1; i++) {
          const w = Math.min(1, (i - i0) / up, (i1 - i) / down) * 0.42;
          lp += 0.18 * (src[i - lag] - lp); // a gentle low-pass so the echo sits behind
          d[i] += w * lp;
        }
      }
    }
    return buf;
  },
  playLoop(k, at, from = 0) { // from: seconds into the recording
    const buf = this.loops[k]; if (!buf || (this.loopNow && this.loopNow.k === k)) return;
    this.stopLoop(1.2);
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain(), ph = this.LOOP_PHASE[k] || 0;
    src.buffer = buf; src.loop = true; src.loopStart = ph; src.loopEnd = ph + this.LOOP_SEC[k]; src.playbackRate.value = this.LOOP_RATE[k];
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(k === 'flow' ? this.seasonRec().gain : this.LOOP_GAIN[k], at + this.LOOP_IN[k]);
    src.connect(g).connect(this.bus); src.start(at, ph + from);
    this.loopNow = { k, src, g, at };
  },
  stopLoop(fade) {
    const L = this.loopNow; if (!L) return; this.loopNow = null;
    const t = this.ctx.currentTime; L.g.gain.cancelScheduledValues(t); L.g.gain.setValueAtTime(L.g.gain.value, t); L.g.gain.linearRampToValueAtTime(0.0001, t + fade); L.src.stop(t + fade + 0.05);
  },
  // menus: the calm loop alone; in a game: the generated music, with the climax loop at the end
  setMenu(on) {
    if (this.menu && !on) this.shuffleMusic();
    this.menu = on; if (!this.ctx) return;
    if (this.amb && !this.mystic) this.amb.wind.g.gain.setTargetAtTime(on ? 0 : 0.022, this.ctx.currentTime, 0.8);
    if (on && !this.loops.calm) this.need('calm');
    if (on && !(this.loopNow && this.MENU[this.loopNow.k])) {
      if (this.loops.calm) this.playLoop('calm', this.ctx.currentTime + 0.05);
      else if (this.loopNow) this.stopLoop(1.0);
    } else if (!on && this.loopNow && this.MENU[this.loopNow.k]) this.stopLoop(1.0);
  },
  // the menu's two recordings hand over to each other where one comes round
  turnMenu() {
    const L = this.loopNow; if (!this.menu || !L || !this.MENU[L.k]) return;
    const end = L.at + this.MENU[L.k] * this.LOOP_SEC[L.k] / this.LOOP_RATE[L.k]; if (this.ctx.currentTime < end - 0.1) return;
    const next = L.k === 'calm' ? 'evening' : 'calm'; if (this.loops[next]) this.playLoop(next, this.ctx.currentTime + 0.05); else L.at = end;
  },
  // short call-outs (assets/voice/<key>-<lang>.wav) in the language of the game; loaded the first time a language is
  // used, and a language without its recording stays silent rather than speaking another language
  voices: {}, voiceLangs: {},
  loadVoices(lang) {
    lang = lang || getLang(); if (this.voiceLangs[lang]) return; this.voiceLangs[lang] = 1;
    for (const k of ['battle-start', 'king-danger', 'victory', 'defeat']) {
      fetch(`./assets/voice/${k}-${lang}.wav`).then((r) => r.ok ? r.arrayBuffer() : Promise.reject(new Error(k))).then((b) => this.ctx.decodeAudioData(b)).then((buf) => { this.voices[k + '-' + lang] = buf; }).catch(() => {});
    }
  },
  // every voice clip is played at the same loudness: Gemini's clips range from -16 to -23 dB RMS
  voiceGain(buf) {
    const d = buf.getChannelData(0); let sq = 0, pk = 0;
    for (let i = 0; i < d.length; i++) { const v = d[i]; sq += v * v; if (v > pk) pk = v; else if (-v > pk) pk = -v; }
    const rms = Math.sqrt(sq / d.length) || 1e-4;
    return Math.min(0.12 / rms, 0.95 / (pk || 1), 2.4); // -18 dB RMS, without clipping
  },
  // the music steps back while someone speaks
  duck(sec, at) {
    if (!this.ctx) return; const now = this.ctx.currentTime, t = Math.max(now, at || now), g = this.bus.gain;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.setTargetAtTime(this.MUSIC * 0.3, t, 0.08); g.setTargetAtTime(this.MUSIC, t + sec + 0.1, 0.35);
  },
  // a big moment on the board: the music dips on the beat and swells back over half a bar (sidechain pumping)
  pump(t, depth) {
    if (!this.pumpG) return; const g = this.pumpG.gain, d = clamp(depth || 0.4, 0, 0.8);
    g.cancelScheduledValues(t); g.setValueAtTime(1, t); g.linearRampToValueAtTime(1 - d, t + 0.012); g.setTargetAtTime(1, t + 0.03, SIXTEENTH * 1.6);
  },
  // a menu over a game in progress: everything as if behind the paper door, opening again when play goes on
  muffled: false,
  muffle(on) {
    if (!this.muf || this.muffled === !!on) return; this.muffled = !!on;
    this.muf.frequency.setTargetAtTime(on ? 900 : Math.min(20000, this.ctx.sampleRate * 0.45), this.ctx.currentTime, on ? 0.08 : 0.15);
  },
  // one voice at a time: a line that comes while another is being spoken waits for it (a short pause between), a
  // call-out (drop: true) is left out instead of talking over someone, and a wait past maxWait seconds drops the line.
  // Returns the seconds until this line starts, or -1 when it was left out.
  vEnd: 0, vSrcs: [],
  voiceWait() { return this.ctx ? Math.max(0, this.vEnd - this.ctx.currentTime) : 0; },
  speak(buf, gain, wet, o) {
    if (!buf || !this.ctx || !this.on) return -1;
    o = o || {}; const now = this.ctx.currentTime, wait = Math.max(0, this.vEnd + 0.25 - now);
    if (this.vEnd > now + 0.05 && (o.drop || wait > (o.maxWait == null ? 6 : o.maxWait))) return -1;
    const t = now + 0.03 + (this.vEnd > now ? wait : 0), s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = buf; g.gain.value = gain * (buf.lv || (buf.lv = this.voiceGain(buf)));
    s.connect(g); g.connect(this.sfx); if (wet) { const v = this.ctx.createGain(); v.gain.value = wet; g.connect(v).connect(this.verb); }
    s.start(t); s.vg = g; this.vEnd = t + buf.duration; this.vSrcs.push(s); s.onended = () => { this.vSrcs = this.vSrcs.filter((x) => x !== s); };
    this.duck(buf.duration, t);
    return t - now;
  },
  // leaving a game: nothing still waiting to be said carries over to the menus. fade: seconds to let a voice fall away
  // instead of cutting it (a lesson's teacher stopping because the player is ahead of him)
  hush(fade) {
    const now = this.ctx ? this.ctx.currentTime : 0;
    for (const s of this.vSrcs) { try { if (fade && s.vg) { s.vg.gain.cancelScheduledValues(now); s.vg.gain.setTargetAtTime(0, now, fade / 4); s.stop(now + fade); } else s.stop(); } catch (_) { /* already over */ } }
    this.vSrcs = []; this.vEnd = 0;
  },
  sayAt: {},
  say(k, gap) {
    if (!this.ctx || this.voice === false) return;
    const lang = getLang(); this.loadVoices(lang); const b = this.voices[k + '-' + lang]; if (!b) return;
    const now = this.ctx.currentTime; if (gap && now - (this.sayAt[k] || -99) < gap) return; this.sayAt[k] = now;
    this.speak(b, 0.85, 0.15, { drop: true });
  },
  // the instruments are worked out a piece at a time between frames, so the first touch never holds the screen: all are
  // ready within the few seconds of the opening. A string not there yet is played on its neighbour, a drum not there yet rests
  buildAll() {
    this.ks = {}; this.drums = {}; const ctx = this.ctx, notes = [], jobs = [];
    for (let n = 38; n <= 93; n++) if (isPenta(n)) notes.push(n);
    notes.sort((a, b) => Math.abs(a - 66) - Math.abs(b - 66)); // the middle of the instrument first
    for (const k of ['wood', 'kung', 'deok', 'buk']) jobs.push(() => { this.drums[k] = buildDrum(ctx, k); });
    for (const n of notes) jobs.push(() => { this.ks[n] = { buf: buildString(ctx, mtof(n), n < 51), rate: 1 }; });
    for (const k of ['deong', 'kkwaeng', 'jing']) jobs.splice(12, 0, () => { this.drums[k] = buildDrum(ctx, k); });
    const run = () => { const t0 = performance.now(); while (jobs.length && performance.now() - t0 < 6) jobs.shift()(); if (jobs.length) setTimeout(run, 8); };
    run();
  },
  // one stroke of a drum or gong. No two are quite alike: the strength, the pitch and the take change a little each time
  hit(k, t, a, o) {
    const L = this.drums && this.drums[k]; if (!L) return; o = o || {};
    const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = L[(this.hitN = (this.hitN || 0) + 1) % L.length];
    src.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * (o.drift === undefined ? 0.02 : o.drift)); g.gain.value = a * (0.92 + Math.random() * 0.16);
    if (o.cut) { g.gain.setValueAtTime(g.gain.value, t + o.cut * 0.4); g.gain.exponentialRampToValueAtTime(0.0004, t + o.cut); }
    src.connect(g); g.connect(o.dest || this.drumIn); g.connect(this.drumSend); src.start(Math.max(0, t)); if (o.cut) src.stop(t + o.cut + 0.02);
  },
  ambience() {
    const ctx = this.ctx;
    // (straight to the bus: noise must not be lifted and brightened with the instruments)
    const mk = (f, q, gain) => { const n = ctx.createBufferSource(); n.buffer = this.noise; n.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; const g = ctx.createGain(); g.gain.value = gain; n.connect(bp).connect(g).connect(this.bus); n.start(); return { bp, g }; };
    // wind under a game only: on the menus the calm loop plays alone (a band of noise swept a few times a second, meant as water,
    // read as a swish over the quiet menu music and was dropped)
    const wind = mk(420, 0.6, this.menu ? 0 : 0.022), air = mk(5200, 0.9, 0); this.amb = { wind, air };
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.05; lg.gain.value = 240; lfo.connect(lg).connect(wind.bp.frequency); lfo.start();
  },
  startMusic() { if (!this.ctx || this.timer) return; this.t0 = this.ctx.currentTime + 0.1; this.step = 0; this.nextTime = this.t0; this.timer = setInterval(() => this.schedule(), 25); },
  running() { return !!(this.ctx && this.timer && this.ctx.state === 'running'); },
  clockTime() { return this.ctx.currentTime - this.t0; },
  setOn(v) { this.on = v; if (this.master) this.master.gain.setTargetAtTime(v ? 0.85 : 0, this.ctx.currentTime, 0.05); },
  setVolumes(m, f) { this.musicVol = m; this.sfxVol = f; if (this.ctx) { this.musicUser.gain.setTargetAtTime(m, this.ctx.currentTime, 0.05); this.sfxUser.gain.setTargetAtTime(f, this.ctx.currentTime, 0.05); } },
  // The music walks through four sections of eight bars, each with its own mode, rhythm and lead instrument.
  // When the player's king or a group is in danger it switches to the darker gyemyeon section.
  SECTIONS, DARK, MYSTIC, // (written out in tunes.js)
  // each game walks three sections in its own order, and each time round the lead passes to another
  // instrument, so a long evening of games does not hear the same piece twice in a row.
  // danger is taken up on a bar line and held for two bars at least, so the mode never flickers with a group's breath
  order: [0, 4, 1], LEADS: ['daegeum', 'gayageum', 'haegeum'],
  // a season plays its own songs in any order, and guests that suit it up to three (tunes.js)
  season: 'spring',
  setSeason(k) { this.season = pickKey(SEASON_MUSIC, k) || 'spring'; this.airAt = 0; this.needLoops(); },
  shuffleMusic() {
    const M = SEASON_MUSIC[this.season], mix = (l) => { const o = l.slice(); for (let i = o.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [o[i], o[j]] = [o[j], o[i]]; } return o; };
    this.order = mix(M.songs).concat(mix(M.guests || [])).slice(0, 3).map((n) => SECTIONS.findIndex((x) => x.name === n));
    this.dark = false; this.darkTill = 0; this.flow = 0; this.pick = null; this.wasDark = false; this.from = Math.ceil(this.step / 128) * 128;
  },
  secIndex(step) { const k = Math.floor(step / 128); return { k, i: this.order[k % this.order.length], round: Math.floor(k / this.order.length) }; },
  mystic: false, dark: false, darkTill: 0,
  mood(s) { if (this.tension > 0.5) { this.dark = true; this.darkTill = s + 32; } else if (s >= this.darkTill) this.dark = false; },
  // flow: how well the hand is going, 0 to 1. Land settled, seals set close together and captures raise it, and it ebbs away
  // over some ten seconds. It opens layers of the music one by one (a soft pulse, bells off the beat, an octave over the
  // tune) and brightens the golden line, so playing well is heard and seen as the piece filling out (as in Lumines)
  flow: 0, excite(x) { this.flow = Math.min(1, this.flow + x * (1.15 - this.flow)); },
  // where the music is within its beat, 0 to 1, for whatever on the board moves with it; null while no music runs
  beatPhase() { if (!this.running()) return null; const b = this.clockTime() / (SIXTEENTH * 4); return b < 0 ? 0 : b - Math.floor(b); },
  chordAt(sec, s) { return sec.chords[Math.floor((sec.chords.length === 16 ? s - this.recFrom : s) / 16) % sec.chords.length]; },
  // mid-game the music goes by turns, two sections (sixteen bars) each: written songs, then a recording, and so on from the
  // start of the game (from). The recording is the season's, or, every other time the board is fighting as its turn comes, the
  // battle one. Danger does not wait for a turn: the first brings the battle recording at once, the next the written song of
  // danger (DARK), and so on by turns, the recording each time a phrase (four bars) further on, for danger comes often and one
  // piece would wear thin. All of it is decided here: what should be playing now, and then the change to it
  from: 0, recFrom: 0, pick: null, dangers: 0, fights: 0, wasDark: false,
  recNow() { const L = this.loopNow; return L && (L.k === 'flow' || L.k === 'battle') ? L.k : null; },
  drive() { return SEASON_MUSIC[this.season].drive || 1; }, // how hard the season plays; danger, the last thirty seconds and the other world are heard as they are in all four
  turn(s, t) {
    const k = s - this.from, now = this.recNow();
    if (this.dark && !this.wasDark) this.dangers++;
    this.wasDark = this.dark;
    if (k % 256 === 0) {
      const mine = k > 0 && (k / 256) % 2 === 1 && !this.dark, fight = mine && this.drive() >= 1 && this.intensity > 0.5 && !!this.loops.battle;
      this.pick = !mine ? null : fight && this.fights++ % 2 === 0 ? 'battle' : 'flow';
    }
    if (this.dark && this.pick === 'flow') this.pick = null; // broken off, it does not come back half way
    let want = this.climax ? null : this.dark ? (this.pick === 'battle' || this.dangers % 2 === 1 ? 'battle' : null) : this.pick; if (want && !this.loops[want]) want = null;
    if (want === now) return;
    if (now) this.stopLoop(0.5);
    if (!want || this.loopNow) return;
    const bars = this.dark ? 4 * ((this.dangers >> 1) % 4) : 0;
    this.recFrom = s - bars * 16; this.playLoop(want, t, bars * 16 * SIXTEENTH);
  },
  setMystic(on) {
    this.mystic = on; if (!this.amb) return; const t = this.ctx.currentTime;
    this.amb.wind.g.gain.setTargetAtTime(on ? 0.05 : this.menu ? 0 : 0.022, t, 1.5); this.amb.wind.bp.Q.setTargetAtTime(on ? 0.9 : 0.6, t, 1.5);
    this.amb.air.g.gain.setTargetAtTime(on ? 0.006 : 0, t, 1.5);
  },
  section(step) { if (this.mystic) return this.MYSTIC; if (this.loopNow && this.loopNow.k === 'climax') return this.SECTIONS[0]; // under the recording everything stays in its key, D
    if (this.recNow()) return this.recNow() === 'battle' ? BATTLE : this.seasonRec();
    return this.dark ? this.DARK : this.SECTIONS[this.secIndex(step === undefined ? this.step : step).i]; },
  get CHORDS() { return this.section().chords; },
  get PENTA() { return this.section().scale; },
  // the effects never name a fixed note: deg() finds the step of the playing scale nearest a note, scn() counts steps from
  // there (past the top or bottom into the next octave), so a cue written in 평조 stays in key under 계면 and 선계 too
  deg(n) { const sc = this.PENTA; let b = 0, bd = 1e9; sc.forEach((m, i) => { const d = Math.abs(m - n); if (d < bd) { bd = d; b = i; } }); return b; },
  scn(i) { const sc = this.PENTA, L = sc.length, o = Math.floor(i / L); return sc[i - o * L] + 12 * o; },
  // a run of the same deed in quick succession (seals, captures) climbs, as a chain does in Lumines: how far up it is now
  runs: {},
  chain(k, t, max) { const R = this.runs[k], n = R && t - R.t < SIXTEENTH * 32 ? Math.min(max, R.n + 1) : 0; this.runs[k] = { n, t }; return n; },
  schedule() { this.turnMenu(); while (this.nextTime < this.ctx.currentTime + 0.12) { this.flow *= 0.984; this.playStep(this.step, this.nextTime); this.step++; this.nextTime += SIXTEENTH; } },
  // the band's loudness: the season's own, and the same in all four for danger, the last thirty seconds and the other world
  bandLevel(t) {
    const v = this.dark || this.climax || this.mystic || this.tension > 0.5 ? 1 : SEASON_MUSIC[this.season].level || 1; if (v === this.levelNow || !this.music) return; this.levelNow = v;
    this.music.gain.setTargetAtTime(this.PLAYED * v, t, 0.25); this.drumIn.gain.setTargetAtTime(this.DRUMS * v, t, 0.25);
  },
  playStep(s, t) {
    if (s % 16 === 0) this.bandLevel(t);
    if (this.menu && (this.loops.calm || !this.calmFailed)) return; // the menus belong to the calm loop (the game's own music only if it could not be loaded)
    if (this.mystic) { if (this.recNow()) this.stopLoop(0.8); this.playMystic(s, t); return; }
    // the last 30 seconds: the recorded climax joins on a bar line and takes over the melody and drums
    if (this.climax && !(this.loopNow && this.loopNow.k === 'climax') && this.loops.climax && s % 16 === 0) this.playLoop('climax', t);
    if (!this.climax && this.loopNow && this.loopNow.k === 'climax') this.stopLoop(1.5);
    if (this.loopNow && this.loopNow.k === 'climax') { this.playRecorded(s, t); return; }
    const st = s % 16; if (st === 0) { this.mood(s); this.turn(s, t); }
    if (this.recNow()) { this.playRecorded(s, t); return; }
    const bar = Math.floor(s / 16) % 8, sec = this.section(s), ch = this.chordAt(sec, s);
    // the piece breathes even when the battle does not: a section opens lightly and fills out, and every third one lets the
    // drums rest, or the ear tires of a full board long before the game is over
    const I = this.climax ? this.intensity : this.intensity * (this.dark ? 1 : this.drive()) * (Math.floor(s / 128) % 3 === 2 ? 0.6 : 1) * (bar < 2 ? 0.8 : 1), late = Math.random() * 0.007; // (a hand is never quite on the grid)
    if (st === 0) { this.pad(ch, t, SIXTEENTH * 16, I); this.lead(sec, bar, t, I, s); }
    // the end of a section: a soft roll on the buk and a sweep up the strings, and the gong opens the next
    if (s % 128 >= 124) this.buk(t, 0.06 + (s % 128 - 124) * 0.04);
    if (s % 128 === 124) for (let k = 0; k < 7; k++) this.pluck(sec.scale[2 + k], t + k * SIXTEENTH / 2, 0.035 + k * 0.006, -0.5 + k * 0.16, this.music);
    if (s % 128 === 0 && s > 0) this.gong(t, 0.05, 73);
    if (s % 32 === 0) this.buk(t, 0.2 + 0.22 * I);
    if (st === 0 || st === 10) this.pluck(ch[0] - (ch[0] >= 50 ? 12 : 0), t, st ? 0.09 : 0.12, 0, this.music, true);
    if (I > 0.5 && st === 6) this.pluck(ch[1] - (ch[1] >= 50 ? 12 : 0), t, 0.07, 0, this.music, true); // the bass walks once the board is awake
    this.outdoors(s, t, I);
    // janggu: calm pulse, then a driving pattern in battle, doubled at the climax. Every fourth bar turns over into the next
    if (I > 0.3 && I <= 0.55 && (st === 0 || st === 8)) this.kung(t, st ? 0.11 : 0.16);
    if (I > 0.55 || this.climax) {
      const P = bar % 4 === 3 && st >= 12 ? 'dKdD'[st - 12] : sec.jang[st], w = st === 0 ? 1 : st % 4 === 0 ? 0.85 : 0.68;
      if (P === 'D') this.deong(t, 0.27 * w); else if (P === 'K') this.kung(t + late, 0.24 * w); else if (P === 'd') this.deok(t + late, 0.06 * w);
      if (this.climax && st % 2 === 1) this.deok(t + late, 0.012);
      if (this.climax && st % 4 === 0) this.kkwaeng(t, st === 0 ? 0.05 : 0.025);
    }
    if (this.countdown && st % 4 === 0) this.woodblock(t, 0.12);
    if (this.countdown && st % 4 === 2) this.kung(t, 0.12); // a heartbeat under the count
    this.arpeggio(sec, ch, s, t + late, I);
    this.groove(ch, s, t);
    // territory settled by the sweep line sounds on the grid, two notes per step at most
    this.playSettle(t, 0.085, ch);
    this.playFx(t, ch);
  },
  // what is heard past the edge of the board while it is calm: a cuckoo in spring, cicadas in summer, a cricket in autumn, a
  // wind bell under the eaves in winter. Rare, soft, and silent once a battle is on
  outdoors(s, t, I) {
    if (s % 16 !== 8 || I > 0.5 || this.climax || t < (this.airAt || 0) || !this.on) return;
    const R = Math.random, pan = (R() - 0.5) * 1.4; this.airAt = t + 7 + R() * 9;
    if (this.season === 'spring') { if (R() < 0.55) [[78, 0], [74, 0.34]].forEach(([n, d]) => { for (let k = 0; k < 2; k++) this.call(mtof(n), mtof(n) * 0.985, t + d + k * 1.2, 0.2, 0.017, pan); }); else for (let k = 0, at = t; k < 5; k++) { const f = 2300 + R() * 900; this.call(f, f * (R() < 0.5 ? 1.3 : 0.8), at, 0.05 + R() * 0.08, 0.008, pan); at += 0.11 + R() * 0.08; } }
    else if (this.season === 'summer') this.insect(t, 3.2, 4700, 9, 0.011, pan);
    else if (this.season === 'autumn') for (let k = 0; k < 4; k++) this.insect(t + k * 0.62, 0.3, 4350, 26, 0.010, pan);
    else { const P = this.PENTA; for (let k = 0, at = t; k < 3 + R() * 3; k++) { this.bell(P[4 + ((R() * 6) | 0)] + 24, at, 0.007, 2.4, pan, this.music); at += 0.12 + R() * 0.5; } }
  },
  call(f0, f1, t, dur, a, pan) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (p.pan) p.pan.value = pan; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a, t + dur * 0.25); g.gain.linearRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(p); p.connect(this.music); p.connect(this.verb); o.start(t); o.stop(t + dur + 0.02); },
  insect(t, dur, f, rate, a, pan) { const c = this.ctx, n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), am = c.createGain(), l = c.createOscillator(), lg = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (p.pan) p.pan.value = pan; n.buffer = this.noise; n.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 14; l.frequency.value = rate; lg.gain.value = 0.5; am.gain.value = 0.5; l.connect(lg).connect(am.gain); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a * 4, t + dur * 0.4); g.gain.linearRampToValueAtTime(0.0001, t + dur); n.connect(b).connect(am).connect(g).connect(p); p.connect(this.bus); p.connect(this.verb); n.start(t, Math.random()); l.start(t); n.stop(t + dur + 0.02); l.stop(t + dur + 0.02); },
  // under a recording only what belongs to the game itself plays: territory notes, the countdown, the effects, and in
  // mid-game the layers that flow opens, all in D
  playRecorded(s, t) {
    const st = s % 16, ch = this.chordAt(this.section(s), s); if (this.recNow()) this.groove(ch, s, t);
    if (this.countdown && st % 4 === 0) this.woodblock(t, 0.12);
    this.playSettle(t, 0.07, ch);
    this.playFx(t, ch);
  },
  // the quiet music of 기신's board: long pads, a temple bell every four bars, a slow flute, scattered high bells, and drums only at the end
  playMystic(s, t) {
    const I = this.intensity, bar = Math.floor(s / 16) % 8, st = s % 16, sec = this.MYSTIC, ch = this.chordAt(sec, s), S = SIXTEENTH;
    if (st === 0) this.pad(ch, t, S * 16, I * 0.4);
    if (s % 64 === 0) { this.bell(38, t, 0.05, 7, 0, this.music); this.gong(t, 0.035, 55); }
    if (st === 0 && Math.floor(s / 128) % 2 === 0) for (const [n, o, d] of sec.tune[bar]) this.daegeum(n, t + o * S, d * S * 0.97, 0.05); // the song, then eight bars of mist without it
    if (st % 4 === 0 && Math.random() < 0.35 + I * 0.3) { const T = this.ladder(ch); this.pluck(T[sec.arp[(s / 4 | 0) % 8] % T.length], t, 0.045, (Math.random() - 0.5) * 0.6, this.music, true); }
    if (Math.random() < 0.012) this.bell(sec.scale[(Math.random() * sec.scale.length) | 0] + 12, t, 0.012, 3.5, (Math.random() - 0.5) * 0.8, this.music);
    if (st === 0 && bar % 2 === 0) this.kung(t, 0.05 + I * 0.06); // a slow heartbeat under the mist
    if (this.climax && st % 4 === 0) this.deong(t, 0.12);
    if (this.countdown && st % 4 === 0) this.woodblock(t, 0.12);
    if (this.countdown && st % 4 === 2) this.kung(t, 0.12);
    this.playSettle(t, 0.055, ch);
    this.playFx(t, ch);
  },
  // ------------------------------------------------------------------ lead instruments
  // the notes of a chord laid out as a ladder over the strings, from the middle of the instrument up
  ladder(ch) { const L = []; for (const o of [0, 12, 24]) for (const n of ch) if (n + o >= 57 && n + o <= 79 && !L.includes(n + o)) L.push(n + o); return L.sort((a, b) => a - b); },
  // gayageum: the chord of the bar broken up and down, eighths while it is quiet and sixteenths in battle, low strings to
  // the left and high ones to the right as they lie before the player
  arpeggio(sec, ch, s, t, I) {
    const every = I < 0.6 ? 2 : 1; if (s % every) return;
    const T = this.ladder(ch), k = s / every | 0, n = T[sec.arp[k % 8] % T.length], st = s % 16;
    this.pluck(n, t, (0.05 + 0.03 * Math.min(1, I)) * (st === 0 ? 1.15 : st % 4 === 0 ? 0.95 : s % 2 ? 0.55 : 0.75), clamp((n - 68) / 16, -0.7, 0.7), this.music);
  },
  // the layers that flow opens over the piece
  groove(ch, s, t) {
    const F = this.flow, st = s % 16; if (F < 0.22) return;
    if (st % 4 === 0) { this.buk(t, 0.07 + 0.09 * F); this.pump(t, 0.10 + 0.12 * F); } // a soft pulse, and the music leaning on it
    if (F > 0.4 && st % 4 === 2) { const T = this.ladder(ch), n = T[(s >> 2) % T.length]; this.bell(n + 12, t, 0.010 + 0.012 * F, 0.9, st % 8 === 2 ? -0.55 : 0.55, this.music); }
    if (F > 0.7 && st % 8 === 3) { const T = this.ladder(ch); this.pluck(T[T.length - 1 - ((s >> 3) % 3)] + 12, t, 0.04, st < 8 ? 0.6 : -0.6, this.music); }
  },
  // the lead sings the section's song (tunes.js), a bar at a time so a change of mood never leaves a phrase of the old one
  // hanging. Each time round the songs pass to another instrument and long notes are ornamented; in battle a second
  // instrument holds a chord tone under the tune
  lead(sec, bar, t, I, s) {
    const S = SIXTEENTH, at = this.secIndex(s), own = sec === this.DARK, inst = own ? sec.lead : this.LEADS[(this.LEADS.indexOf(sec.lead) + at.round) % 3];
    const second = inst === 'daegeum' ? 'haegeum' : 'daegeum', a = 0.075 + 0.045 * Math.min(1, I), notes = sec.tune[bar];
    for (const [n, o, d] of notes) {
      if (this.flow > 0.7 && d >= 4) this.bell(n + 12, t + o * S, 0.012, 1.2, 0.2, this.music);
      if (at.round > 0 && d >= 6) { const up = sec.scale[sec.scale.indexOf(n) + 1]; if (up) { this.voiceLead(inst, up, t + o * S, S * 0.5, a * 0.7); this.voiceLead(inst, n, t + (o + 0.5) * S, (d - 0.5) * S, a); continue; } }
      this.voiceLead(inst, n, t + o * S, d * S, a);
    }
    if (I <= 0.45 || !notes.length) return;
    const top = notes[0][0], under = this.ladder(this.chordAt(sec, s)).filter((n) => top - n >= 3 && top - n <= 12);
    if (under.length) this.voiceLead(second, under[under.length - 1], t, 15 * S, a * 0.42);
  },
  voiceLead(inst, n, t, dur, a) {
    if (inst === 'daegeum') this.daegeum(n, t, dur, a);
    else if (inst === 'haegeum') this.haegeum(n, t, dur, a * 0.8);
    else { this.pluck(n, t, a * 2.1, 0.12, this.music, dur >= 6 * SIXTEENTH); if (dur >= 8 * SIXTEENTH) this.pluck(n - 12, t + 2 * SIXTEENTH, a, -0.1, this.music); }
  },
  // daegeum: breathy bamboo flute, scooping up into each note with a growing vibrato
  daegeum(n, t, dur, a) {
    const ctx = this.ctx, f = mtof(n), o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sine'; o2.type = 'triangle'; lp.type = 'lowpass'; lp.frequency.value = 4800;
    o.frequency.setValueAtTime(f * 0.94, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.09); o2.frequency.setValueAtTime(f * 1.88, t); o2.frequency.exponentialRampToValueAtTime(f * 2, t + 0.09);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.2; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.014, t + Math.min(dur, 0.6)); lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + dur + 0.3);
    const g2 = ctx.createGain(); g2.gain.value = 0.18; o2.connect(g2).connect(lp); o.connect(lp); lp.connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a, t + 0.07); g.gain.setValueAtTime(a, t + Math.max(0.08, dur - 0.1)); g.gain.exponentialRampToValueAtTime(0.0003, t + dur + 0.25);
    const br = ctx.createBufferSource(); br.buffer = this.noise; const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = f * 2.2; bf.Q.value = 1.5; const bg = ctx.createGain(); bg.gain.setValueAtTime(a * 0.9, t); bg.gain.exponentialRampToValueAtTime(a * 0.12, t + 0.15); bg.gain.exponentialRampToValueAtTime(0.0002, t + dur + 0.2);
    br.connect(bf).connect(bg).connect(g);
    // the reed membrane (청): a papery edge that comes in as the note is blown harder
    const c = ctx.createOscillator(), cb = ctx.createBiquadFilter(), cg = ctx.createGain(); c.type = 'sawtooth'; c.frequency.value = f; lg.connect(c.frequency); cb.type = 'bandpass'; cb.frequency.value = 3300; cb.Q.value = 1.4;
    cg.gain.setValueAtTime(0.0001, t); cg.gain.linearRampToValueAtTime(0.10, t + Math.min(dur * 0.7, 0.5)); c.connect(cb).connect(cg).connect(g); c.start(t); c.stop(t + dur + 0.3);
    g.connect(this.music); const v = ctx.createGain(); v.gain.value = 0.9; g.connect(v).connect(this.verb);
    o.start(t); o2.start(t); br.start(t, Math.random()); o.stop(t + dur + 0.3); o2.stop(t + dur + 0.3); br.stop(t + dur + 0.3);
  },
  // haegeum: nasal two-string fiddle that slides into the note
  haegeum(n, t, dur, a) {
    const ctx = this.ctx, f = mtof(n), o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.96, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 6.2; lg.gain.setValueAtTime(f * 0.004, t); lg.gain.linearRampToValueAtTime(f * 0.02, t + dur); lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + dur + 0.2);
    bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 1.8; lp.type = 'lowpass'; lp.frequency.value = 2600;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a, t + 0.09); g.gain.setValueAtTime(a * 0.85, t + Math.max(0.1, dur - 0.08)); g.gain.exponentialRampToValueAtTime(0.0003, t + dur + 0.15);
    const f2 = ctx.createBiquadFilter(), fg = ctx.createGain(); f2.type = 'bandpass'; f2.frequency.value = 2900; f2.Q.value = 3; fg.gain.value = 0.42; o.connect(f2).connect(fg).connect(g); // the small resin-dark body speaks twice
    o.connect(bp).connect(lp).connect(g); g.connect(this.music); const v = ctx.createGain(); v.gain.value = 0.6; g.connect(v).connect(this.verb);
    o.start(t); o.stop(t + dur + 0.2);
  },
  // kkwaenggwari: small bright gong for the climax and the first clash; a soft stroke is damped with the hand behind it
  kkwaeng(t, a) { this.hit('kkwaeng', t, a * 4.2, { cut: a < 0.045 ? 0.22 : 0 }); },
  // ------------------------------------------------------------------ situational cues
  // a soft, dull knock on wood with a falling breath: something is in the way, nothing is broken
  deny() { if (!this.ok()) return; const t = this.now(); this.drum(t, 300, 190, 0.07, 0.1, 0.05, 900); this.drum(t + 0.07, 230, 150, 0.09, 0.06, 0.02, 600); },
  battleOpen() { if (!this.ok()) return; const t = this.qTime(2); [0, 1, 2, 3].forEach((i) => this.buk(t + i * SIXTEENTH, 0.12 + i * 0.05)); this.kkwaeng(t + SIXTEENTH * 4, 0.08); this.gong(t + SIXTEENTH * 4, 0.06, 98); },
  atari(mine, pan) {
    if (!this.ok()) return; const t = this.qTime(1);
    if (mine) { const d = this.deg(81); this.haegeum(this.scn(d), t, SIXTEENTH * 2, 0.06); this.haegeum(this.scn(d - 2), t + SIXTEENTH * 2, SIXTEENTH * 3, 0.06); this.woodblock(t, 0.15); this.woodblock(t + SIXTEENTH, 0.15); }
    else if (this.fxRoom(8, 0.9)) { const ch = this.chordNow(); [0, 1, 2, 3].forEach((i) => this.glass(ch[i % ch.length] + 36, t + i * SIXTEENTH / 2, 0.03, pan, 0.6, 1.4)); }
  },
  kingHitAt: 0,
  kingHit(mine, pan) {
    if (!this.ok()) return; const now = this.now(); if (now - this.kingHitAt < 0.55) return; this.kingHitAt = now; const t = this.qTime(1);
    if (mine) { this.kung(t, 0.2); this.kung(t + SIXTEENTH, 0.14); this.pump(t, 0.3); } else { this.kkwaeng(t, 0.03); this.glass(this.chordNow()[0] + 36, t, 0.03, pan, 0.4, 1.5); }
  },
  leadChange(toMe) {
    if (!this.ok()) return; const t = this.qTime(2), ch = this.chordNow(), seq = toMe ? [0, 1, 2, 3] : [3, 2, 1, 0];
    if (this.fxRoom(8, 1.4)) seq.forEach((k, i) => this.glass(ch[k] + 24, t + i * SIXTEENTH, 0.04, 0, 1.0, toMe ? 1.2 : 0.6));
    if (!toMe) this.haegeum(ch[0] + 12, t, SIXTEENTH * 4, 0.04);
  },
  // 익히기: a step made. On the beat, in the chord that is playing: a knock of wood, three chord tones rising, and a top
  // note that climbs the scale as the day's steps go by (k from 0 to 1), so a lesson is heard going somewhere.
  // big: the key move of a mission, with the gong under it
  stepClear(k, big) {
    if (!this.ok() || !this.on) return; const t = this.qTime(2), ch = this.chordNow(), sc = this.PENTA, top = sc.length - 1, hi = sc[Math.min(top, 3 + Math.round(clamp(k, 0, 1) * (top - 3)))];
    this.woodblock(t, 0.2); this.kung(t, 0.16);
    ch.slice(0, 3).forEach((n, i) => this.glass(n + 24, t + i * SIXTEENTH / 2, 0.032, (i - 1) * 0.3, 1.2, 0.9));
    this.glass(hi + 12, t + SIXTEENTH * 1.5, 0.042, 0, 1.6, 1.1); this.pluck(hi, t + SIXTEENTH * 1.5, 0.12, 0, this.sfx);
    if (big) { this.gong(t, 0.06, 98); this.glass(hi + 24, t + SIXTEENTH * 3, 0.026, 0, 2.0, 1.3); this.pump(t, 0.35); }
  },
  // the seal of a finished day lands: one bright bell on the tonic, an octave over it, and the hall answers
  ding() {
    if (!this.ok() || !this.on) return; const t = this.qTime(1), n = this.scn(this.deg(74));
    this.glass(n + 12, t, 0.06, 0, 2.4, 1.2); this.bell(n + 24, t + SIXTEENTH / 2, 0.035, 2.0, 0, this.sfx); this.pluck(n, t, 0.14, 0, this.sfx);
  },
  kiFull() { if (!this.ok()) return; const t = this.qTime(1), ch = this.chordNow(); this.glass(ch[0] + 36, t, 0.03, 0, 1.4, 0.8); this.glass(ch[2] + 36, t + SIXTEENTH, 0.025, 0, 1.4, 0.8); },
  // the last ten seconds: one drum stroke per second, louder and higher as it runs out, doubled for the last three
  count(n) {
    // (on the sixteenth nearest the clock's second, and the bell climbs the playing scale, a step a second)
    if (!this.ok()) return; const t = this.qTime(1), k = (10 - n) / 9;
    this.buk(t, 0.24 + k * 0.22); this.deong(t, 0.12 + k * 0.14);
    this.bell(this.scn(this.deg(69) + Math.round(k * 5)), t, 0.035 + k * 0.03, 0.5, 0, this.sfx);
    if (n <= 3) { this.kkwaeng(t, 0.05 + (3 - n) * 0.02); this.buk(t + SIXTEENTH * 2, 0.3); this.deok(t + SIXTEENTH * 2, 0.08); }
  },
  countEnd() { if (!this.ok()) return; const t = this.qTime(1); this.gong(t, 0.16, 73); this.gong(t, 0.1, 110); this.buk(t, 0.55); this.kkwaeng(t, 0.09); this.pump(t, 0.5); },
  timeMark(final) { if (!this.ok()) return; const t = this.qTime(4); this.gong(t, final ? 0.12 : 0.08, final ? 82 : 98); if (final) { this.kkwaeng(t, 0.07); this.buk(t, 0.3); } },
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
        if (!this.fxRoom(4, foe ? 1.1 : 0.7, tt)) { q.splice(i, 1); dies++; continue; }
        const n = tones[(this.dieIdx++) % tones.length] + (foe ? 12 : 0);
        this.blip(n, tt, foe ? 0.12 : 0.075, e.pan, foe);
        dies++; q.splice(i, 1);
      } else if (e.k === 'spawn' && spawns < 2) {
        const P = this.PENTA, n = P[(this.spawnIdx++) % 6 + 3] + (this.isFoe(e.team) ? 0 : 12);
        if (this.fxRoom(3, 0.45, t)) this.glass(n, t + spawns * 0.03, 0.035, e.pan, 0.45, 1.4); spawns++; q.splice(i, 1);
      } else i++;
    }
    if (q.length > 24) q.splice(0, q.length - 24);
  },
  qTime(div) { const now = this.ctx.currentTime + 0.012; if (!this.timer) return now; const S = SIXTEENTH * (div || 1); return this.t0 + Math.ceil((now - this.t0) / S) * S; },
  // glassy FM bell with an octave shimmer and a slight chorus; dreamy through the delay and hall
  glass(n, t, a, pan, dur, bright) {
    const ctx = this.ctx, f = mtof(n), out = ctx.createGain(); dur = dur || 0.9; bright = bright || 1;
    out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(a, t + 0.008); out.gain.exponentialRampToValueAtTime(0.0003, t + dur);
    // the chorus pair only when the board is quiet; under load a single carrier sounds the same through the hall
    const pair = this.fxLoad() < (this.lowPower ? 14 : 26);
    for (const det of pair ? [-6, 6] : [0]) {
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
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0003, t + 0.22);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) p.pan.value = pan || 0;
    o.connect(g); const out = p ? (g.connect(p), p) : g; out.connect(this.sfx); out.connect(this.delay);
    o.start(t); o.stop(t + 0.25);
    this.glass(n + 12, t + 0.01, a * (bright ? 0.5 : 0.3), pan, bright ? 1.1 : 0.7, bright ? 1.2 : 0.6);
  },
  pad(ch, t, dur, I) {
    const ctx = this.ctx, lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4;
    lp.frequency.setValueAtTime(500 + I * 1100, t); lp.frequency.linearRampToValueAtTime(800 + I * 1500, t + dur / 2); lp.frequency.linearRampToValueAtTime(500 + I * 1100, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.026, t + 0.9); g.gain.setValueAtTime(0.026, t + dur - 0.4); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
    lp.connect(g); g.connect(this.music); g.connect(this.verb);
    // the two halves of each note stand to the left and right, a hair apart in pitch, so the chord is wide and the middle is
    // left to the tune. A third, centred voice joins only on a strong machine
    const side = [-0.75, 0.75].map((x) => { const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (p.pan) p.pan.value = x; p.connect(lp); return p; });
    ch.forEach((n, k) => (this.lowPower ? [-6, 6] : [-6, 6, 0]).forEach((c, i) => { const o = ctx.createOscillator(); o.type = c ? 'triangle' : 'sine'; o.frequency.value = mtof(n + 12); o.detune.value = c; o.connect(c ? side[(i + k) % 2] : lp); o.start(t); o.stop(t + dur + 0.7); }));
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
  // a go stone set down on a wooden board: a hard click of stone on wood, then the board's short hollow ring.
  // 'firm' is a decisive move (opening a screen), otherwise a lighter touch; pitch varies a little each time
  stone(firm) {
    if (!this.ok()) return; const ctx = this.ctx, t = this.now(), v = 0.94 + Math.random() * 0.12, a = firm ? 1 : 0.65;
    const n = ctx.createBufferSource(); n.buffer = this.noise; const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 3400 * v; hp.Q.value = 1.1;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.32 * a, t); ng.gain.exponentialRampToValueAtTime(0.0005, t + 0.018); n.connect(hp).connect(ng).connect(this.sfx); n.start(t, Math.random()); n.stop(t + 0.03);
    for (const [f, d, g] of [[1180, 0.05, 0.12], [620, 0.09, 0.1], [212, 0.14, 0.14]]) {
      const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f * v * 1.04, t); o.frequency.exponentialRampToValueAtTime(f * v, t + 0.02);
      og.gain.setValueAtTime(g * a, t); og.gain.exponentialRampToValueAtTime(0.0004, t + d * (firm ? 1.3 : 1)); o.connect(og); og.connect(this.sfx); og.connect(this.verb); o.start(t); o.stop(t + d * 1.4 + 0.02);
    }
  },
  deong(t, a) { this.hit('deong', t, a * 1.9); },
  kung(t, a) { this.hit('kung', t, a * 1.5); },
  deok(t, a) { this.hit('deok', t, a * 1.7); },
  buk(t, a) { this.hit('buk', t, a * 1.85); },
  woodblock(t, a) { this.hit('wood', t, a * 1.25); },
  gong(t, a, f) { this.hit('jing', t, a * 1.8, { rate: (f || 98) / 98, dest: this.sfx, drift: 0.004 }); },
  now() { return this.ctx ? this.ctx.currentTime + 0.005 : 0; },
  // effects share a voice budget (in oscillators): when many soldiers rise and fall at once, the extra notes are
  // dropped rather than piled up, which is what made a busy board crackle on phones. Music is never dropped.
  fxLive: [],
  fxLoad() { const now = this.ctx.currentTime; this.fxLive = this.fxLive.filter((v) => v.e > now); let n = 0; for (const v of this.fxLive) n += v.w; return n; },
  fxRoom(w, dur, t) { if (!this.ctx) return false; const cap = this.lowPower ? 34 : 60; if (this.fxLoad() + w > cap) return false; this.fxLive.push({ e: (t || this.ctx.currentTime) + dur, w }); return true; },
  ok() { return !!(this.ctx && this.ks); },
  voiceAt(team, n, t, a, pan) { team ? this.bell(n, t, a * 0.55, 1.0, pan, this.sfx) : this.pluck(n, t, a * 1.4, pan, this.sfx); },
  chordNow() { return this.chordAt(this.section(), this.step); },
  holdNote(count, team, pan) {
    // the rising notes follow the player's own press; the rival's presses stay silent, and a note sounds every
    // second soldier (the old every-sixteenth ratchet with two fingers down was the grinding sound)
    if (!this.ok() || (this.playerTeam >= 0 && this.isFoe(team))) return;
    const tq = this.ctx.currentTime; if (tq - (this.holdAt || -9) < SIXTEENTH * 1.9 || !this.fxRoom(3, 0.6)) return; this.holdAt = tq;
    const ch = this.chordNow(), tones = []; for (const o of [12, 24, 36]) for (const n of ch) tones.push(n + o); tones.sort((a, b) => a - b);
    const n = tones[Math.min(tones.length - 1, (count - 1) >> 1)], t = this.qTime(1);
    this.pluck(n, t, 0.14, pan, this.sfx); if ((this.holdN = (this.holdN || 0) + 1) % 3 === 0) this.glass(n + 12, t, 0.05 + Math.min(0.04, count * 0.0015), pan, 0.5, 0.8 + Math.min(0.6, count / 40));
  },
  stamp(team, big, pan, far) {
    if (!this.ok()) return;
    // the rival's seals and any seal on a crowded board get the short version: the woodblock on the beat and one bell.
    // Every seal ringing four or five long bells at once was the bulk of the grinding on a busy board.
    if ((this.playerTeam >= 0 && this.isFoe(team)) || !this.fxRoom(big ? 16 : 13, 1.6)) {
      if (!this.fxRoom(4, 0.6)) return; const t = this.qTime(2), ch = this.chordNow(), run = this.isFoe(team) ? 0 : this.chain('seal', t, 6);
      this.woodblock(t, this.isFoe(team) ? 0.12 : 0.2); this.glass(this.scn(this.deg(ch[0] + 24) + run), t, 0.03, pan, 0.6, 0.8); return;
    }
    if (far) { const t0 = this.qTime(2); this.haegeum(this.chordNow()[0] + 24, t0 - SIXTEENTH, SIXTEENTH * 3, 0.05); this.buk(t0, 0.3); }
    const ctx = this.ctx, now = this.now(), t = this.qTime(2), ch = this.chordNow();
    this.excite(big ? 0.12 : 0.07);
    // the brush lifts: a short airy swell that lands on the beat
    const n = ctx.createBufferSource(); n.buffer = this.noise; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(900, now); bp.frequency.exponentialRampToValueAtTime(5200, t);
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, now); ng.gain.exponentialRampToValueAtTime(0.05, t); ng.gain.exponentialRampToValueAtTime(0.0003, t + 0.12);
    n.connect(bp).connect(ng).connect(this.sfx); n.start(now, Math.random()); n.stop(t + 0.15);
    this.woodblock(t, 0.22); this.kung(t, 0.32);
    ch.slice(0, big ? 5 : 4).forEach((m, i) => { this.glass(m + 24, t + i * 0.028, 0.045, pan, 1.6, 1); if (i < 2) this.pluck(m + 12, t + i * 0.028, 0.1, pan, this.sfx); });
    if (big) this.glass(ch[0] + 48, t + SIXTEENTH, 0.03, pan, 2.0, 1.5);
    // seals set one after another climb: each answers the last a step higher, up to six (Lumines' chain)
    const run = this.chain('seal', t, 6); if (run) this.glass(this.scn(this.deg(ch[0] + 24) + 2 + run), t + SIXTEENTH, 0.034, pan, 1.4, 1.1);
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
  pop(team, pan) { if (!this.ok() || !this.fxRoom(2, 1)) return; const ch = this.chordNow(); this.voiceAt(team, ch[(Math.random() * ch.length) | 0] + 24, this.qTime(1), 0.03, pan); },
  clash(team, pan) { if (!this.ok() || !this.fxRoom(2, 0.08)) return; const t = this.now(); this.drum(t, 520 + Math.random() * 200, 420, 0.05, 0.05, 0.03, 1800); },
  fade(team, pan) { if (!this.ok() || !this.fxRoom(2, 1)) return; const t = this.qTime(1), n = this.PENTA[(Math.random() * 4) | 0] - (team ? 0 : 12); this.voiceAt(team, n, t, 0.04, pan); },
  // a captured group: go stones dropped into the bowl
  // a big capture is marked by the drum (ten or more) and the gong (twenty or more), on top of the stones' clatter
  bigCapture(count) { if (!this.ok()) return; const t = this.qTime(1); this.buk(t, 0.8); this.buk(t + SIXTEENTH, 0.55); if (count >= 20) this.gong(t + SIXTEENTH * 2, 0.32, 98); this.pump(t, count >= 20 ? 0.55 : 0.4); },
  capture(count, pan, captorIsFoe) {
    if (!this.ok()) return;
    if (!captorIsFoe) this.excite(Math.min(0.5, 0.15 + count * 0.02));
    const ctx = this.ctx, t0 = this.now(), k = Math.min(7, 2 + Math.floor(count / 3));
    for (let i = 0; i < k; i++) {
      const t = t0 + i * (0.05 + Math.random() * 0.05);
      const n = ctx.createBufferSource(); n.buffer = this.noise; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3600 + Math.random() * 800; f.Q.value = 1.5;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.02);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) p.pan.value = (pan || 0) + (Math.random() - 0.5) * 0.3;
      n.connect(f).connect(g); (p ? (g.connect(p), p) : g).connect(this.sfx); g.connect(this.verb); n.start(t, Math.random()); n.stop(t + 0.03);
      const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.value = 2100 + Math.random() * 400; og.gain.setValueAtTime(0.05, t); og.gain.exponentialRampToValueAtTime(0.0005, t + 0.03); o.connect(og).connect(this.sfx); o.start(t); o.stop(t + 0.04);
    }
    // (the stones' clatter above is the hand, at once; what follows is music, on the grid)
    const t = this.qTime(1), ch = this.chordNow(), run = []; for (const o of [24, 36, 48]) for (const n of ch) run.push(n + o); run.sort((a, b) => a - b);
    this.gong(t, 0.05, 147);
    // the side that captured hears the run climb, starting higher with each capture that follows close on the last;
    // the side that lost the group hears it fall
    const up = !captorIsFoe, lift = up ? Math.min(4, this.chain('cap', t, 4)) : 0, m = Math.min(run.length - lift, 6 + Math.floor(count / 4));
    for (let i = 0; i < m; i++) this.glass(up ? run[i + lift] : run[m - 1 - i], t + i * SIXTEENTH / 2, 0.045, (pan || 0) + Math.sin(i) * 0.4, 1.2, up ? 1.3 : 0.7);
  },
  alarm() { if (!this.ok()) return; const t = this.qTime(1), d = this.deg(81); this.gong(t, 0.09, 110); this.bell(this.scn(d), t + SIXTEENTH, 0.04, 1.2, 0, this.sfx); this.bell(this.scn(d - 2), t + SIXTEENTH * 3, 0.035, 1.2, 0, this.sfx); },
  // the seal goes on the finished painting: wood on stone, and the hall answers
  finished() { if (!this.ok()) return; const t = this.qTime(1), ch = this.chordNow(); this.woodblock(t, 0.4); this.kung(t, 0.5); ch.slice(1).forEach((n, i) => this.glass(n + 24, t + 0.12 + i * 0.07, 0.03, (i - 1.5) * 0.3, 2.4, 0.8)); },
  flagUp(team, pan) { if (!this.ok()) return; const t = this.qTime(1), d = this.deg(74); this.gong(t, 0.07, team ? 131 : 98); this.voiceAt(team, this.scn(d), t + SIXTEENTH / 2, 0.06, pan); this.voiceAt(team, this.scn(d + 2), t + SIXTEENTH, 0.05, pan); },
  flagDown(team, pan) { if (!this.ok()) return; const t = this.qTime(1), d = this.deg(69); this.voiceAt(team, this.scn(d), t, 0.05, pan); this.voiceAt(team, this.scn(d - 3), t + SIXTEENTH, 0.05, pan); },
  // a wide house undone: the string that closes a house (둥), let go downward. Lower and longer the more land went; the rival's loss is
  // the same two notes high and light, so the ear knows whose ground it was
  landLost(team, n, pan) {
    if (!this.ok() || !this.fxRoom(5, 1.4)) return; const t = this.qTime(1), ch = this.chordNow(), w = Math.min(1, n / 60), foe = this.isFoe(team), up = foe ? 24 : 0;
    [[ch[1], 0], [ch[0], 1]].forEach(([k, i]) => this.pluck((k < 43 ? k + 12 : k) + up, t + i * SIXTEENTH * 2, (foe ? 0.07 : 0.2) * (0.7 + 0.3 * w), pan * 0.5, this.sfx, !foe));
  },
  // the charge: drums on the beat and the chord struck upward; an order: three steps of the scale, a flam apart
  charge(team, pan) { if (!this.ok()) return; const t = this.qTime(1), ch = this.chordNow(); this.buk(t, 0.35); this.deong(t + SIXTEENTH, 0.3); this.deong(t + SIXTEENTH * 2, 0.3); ch.slice(0, 4).forEach((n, i) => this.voiceAt(team, n + 24, t + i * SIXTEENTH / 3, 0.05, pan)); },
  cmd(team, pan) { if (!this.ok()) return; const t = this.qTime(1), d = this.deg(74); [0, 1, 2].forEach((k) => this.voiceAt(team, this.scn(d + k), t + k * SIXTEENTH / 2.5, 0.035, pan)); },
  // territory settled by the golden line. The columns it settles within one sixteenth are gathered (settle), and a stretch
  // of land taken without a break is one run: it is heard as it is laid (step) and once more where it closes (end), so a
  // house has a beginning and an end. What a run sounds like is a style (LAND, src/landsound.js); ?land= picks one to try.
  // Every style takes its notes from the chord that is playing and its times from the grid
  land: pickKey(LAND, new URLSearchParams(globalThis.location ? location.search : '').get('land'), LAND_NOW),
  settle(team, y01, pan, n) { const A = this.acc[team] || (this.acc[team] = { n: 0, ys: 0, ps: 0 }); const k = n || 1; A.n += k; A.ys += y01 * k; A.ps += pan * k; },
  playSettle(t, base, ch) {
    const sc = [], tones = ch || this.chordNow(); for (const o of [12, 24, 36]) for (const n of tones) if (n + o >= 62 && n + o <= 90 && !sc.includes(n + o)) sc.push(n + o); sc.sort((x, y) => x - y);
    const top = sc.length - 1, L = LAND[this.land], beat = Math.round((t - this.t0) / SIXTEENTH) % 4;
    for (const team of [0, 1]) {
      const A = this.acc[team], prev = this.run[team], foe = this.isFoe(team); this.acc[team] = null;
      if (!A) {
        if (prev && !prev.done && t - prev.t > SIXTEENTH * 1.9) { prev.done = true; if (L.end) L.end(this, { ...prev, t, team, foe, sc, top, ch: tones, beat, w: Math.min(1, prev.total / 60), a: base * (foe ? 0.55 : L.gain || 1) }); }
        continue;
      }
      const R = prev && !prev.done && t - prev.t < SIXTEENTH * 2.6 ? prev : { k: 0, total: 0 }; R.k++; R.total += A.n; R.t = t; R.pan = A.ps / A.n; this.run[team] = R;
      R.i = Math.min(top, Math.round((1 - A.ys / A.n) * top * 0.55) + Math.min(R.k - 1, 6)); const big = Math.min(1, A.n / 14);
      if (!foe) this.excite(0.012 + 0.05 * big);
      L.step(this, { ...R, n: A.n, t, team, foe, sc, top, ch: tones, beat, big, a: (base + 0.06 * big) * (foe ? 0.55 : L.gain || 1) });
    }
  },
  // one pass of the golden line that settled a wide field: a run up the strings (or bells), and a low drum under it
  bloom(team, cells) {
    if (!this.ok() || !this.on) return;
    const t = this.qTime(4), sc = this.PENTA, n = Math.min(8, 3 + Math.floor(cells / 30)), foe = this.isFoe(team), a = foe ? 0.05 : 0.08;
    for (let k = 0; k < n; k++) { const deg = Math.min(sc.length - 1, 2 + k); this.voiceAt(team, sc[deg] + (k >= 5 ? 12 : 0), t + k * SIXTEENTH * 0.5, a * (1 - k * 0.06), (k % 2 ? 0.35 : -0.35)); }
    this.buk(t, foe ? 0.12 : 0.2); if (cells >= 90 && !foe) this.gong(t + SIXTEENTH * 4, 0.05, 98);
  },
  sting(win) {
    if (!this.ok()) return;
    // up the playing scale for a win, down it for a loss, a note every half sixteenth from the next beat, the gong on the last
    const t = this.qTime(2), d = win ? this.deg(62) : this.deg(81), ns = win ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 10] : [0, -1, -3, -4, -5, -6, -8];
    ns.forEach((k, i) => this.pluck(this.scn(d + k), t + i * SIXTEENTH / 2, 0.12, (i % 2 ? 0.3 : -0.3), this.sfx));
    this.gong(t + ns.length * SIXTEENTH / 2, 0.12, win ? 98 : 82); if (!win) return;
    const e = t + ns.length * SIXTEENTH / 2, b = this.deg(69); this.pump(e, 0.4);
    // and the game's own three notes (tunes.js) ring out over the gong: up, up, and home
    [[0, 2, 2], [1, 4, 2], [2, 6, 10], [4, 6, 10], [5, 8, 10]].forEach(([k, o, d], i) => { this.glass(this.scn(b + k), e + o * SIXTEENTH, 0.05, (i % 2 ? 0.25 : -0.25), d * SIXTEENTH + 0.8, 0.9); this.pluck(this.scn(b + k), e + o * SIXTEENTH, 0.12, 0, this.sfx); });
  }
};
