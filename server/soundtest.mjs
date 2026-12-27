// The sound is one piece of music (Lumines style): every effect the board makes lands on the beat clock and takes its
// notes from the scale and chord that are playing, in every section of the music, under 계면 (danger) and in 선계
// (기신's board). Played here on a stand-in for the Web Audio graph that records each note: its pitch, when it starts,
// and whether it reaches a bus anyone hears (a modulator or a vibrato only bends another note).
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';

const R = await loadGame('?notitle&nosw&norender&noscene&seed=11');
const AU = R.AU;
const SIXTEENTH = 60 / R.CFG.bpm / 4;

let made = [], perc = false;
class P {
  constructor(v) { this.v = v; this.last = v; }
  get value() { return this.v; }
  set value(v) { this.v = v; this.last = v; }
  setValueAtTime(v) { this.last = v; return this; }
  linearRampToValueAtTime(v) { this.last = v; return this; }
  exponentialRampToValueAtTime(v) { if (!(v > 0)) throw new Error('exponential ramp to ' + v); this.last = v; return this; }
  setTargetAtTime(v) { this.last = v; return this; }
  cancelScheduledValues() { return this; }
}
class N {
  constructor(kind) { this.kind = kind; this.out = []; }
  connect(d) { this.out.push(d); return d; }
  disconnect() { this.out = []; }
}
class Osc extends N {
  constructor() { super('osc'); this.frequency = new P(440); this.detune = new P(0); this.perc = perc; }
  start(t) { this.t0 = t; made.push(this); }
  stop(t) { this.t1 = t; }
}
class Src extends N {
  constructor() { super('src'); this.playbackRate = new P(1); this.buffer = null; }
  start(t) { this.t0 = t; made.push(this); }
  stop(t) { this.t1 = t; }
}
const gain = () => Object.assign(new N('gain'), { gain: new P(1) });
const ctx = {
  currentTime: 0, sampleRate: 44100, state: 'running',
  createGain: gain, createOscillator: () => new Osc(), createBufferSource: () => new Src(),
  createBiquadFilter: () => Object.assign(new N('biquad'), { frequency: new P(350), Q: new P(1), gain: new P(0), type: 'lowpass' }),
  createStereoPanner: () => Object.assign(new N('pan'), { pan: new P(0) }),
  createDelay: () => Object.assign(new N('delay'), { delayTime: new P(0) }),
  createChannelMerger: () => new N('merge'), createConvolver: () => new N('conv'),
  createBuffer: (c, l, sr) => ({ duration: l / sr, numberOfChannels: c, sampleRate: sr, getChannelData: () => new Float32Array(l) })
};
const bus = () => Object.assign(gain(), { bus: true });
Object.assign(AU, { ctx, on: true, timer: 1, t0: 0.1, menu: false, mystic: false, tension: 0, climax: false, loopNow: null, playerTeam: 0, lowPower: false });
for (const k of ['bus', 'drumIn', 'music', 'sfx', 'verb', 'delay', 'drumSend']) AU[k] = bus();
AU.pumpG = gain(); AU.muf = ctx.createBiquadFilter(); AU.noise = { noise: true };
const { LAND, LAND_NOW } = await import('../src/landsound.js');
AU.ks = {}; for (let n = 38; n <= 93; n++) if ([2, 4, 6, 9, 11].includes(n % 12)) AU.ks[n] = { buf: { note: n }, rate: 1 };
AU.drums = {}; for (const k of ['buk', 'kung', 'deok', 'deong', 'wood', 'kkwaeng', 'jing']) AU.drums[k] = [{ drum: k }, { drum: k }];
// the drum() sweeps (the knock of 'deny', the click of a clash) are percussion, not notes
const drum = AU.drum; AU.drum = function (...a) { perc = true; try { return drum.apply(this, a); } finally { perc = false; } };

const heard = (node, seen = new Set()) => { if (!node || seen.has(node)) return false; seen.add(node); if (node.bus) return true; return (node.out || []).some((d) => heard(d, seen)); };
const midi = (f) => 69 + 12 * Math.log2(f / 440);
// what one call put out: [{ t, m (a MIDI note, or null for a drum or a gong) }]
function play(fn) {
  made = []; AU.fxLive = []; fn();
  const out = [];
  for (const o of made) {
    if (!heard(o)) continue;
    if (o.kind === 'osc') { if (o.perc || (o.t1 !== undefined && o.t1 - o.t0 < 0.06)) continue; out.push({ t: o.t0, m: midi(o.frequency.last) }); } // (a click shorter than 60 ms has no tune to keep)
    else if (o.buffer && o.buffer.note !== undefined) out.push({ t: o.t0, m: o.buffer.note + 12 * Math.log2(o.playbackRate.last) });
    else if (o.buffer && o.buffer.drum) out.push({ t: o.t0, m: null });
  }
  return out;
}
const onGrid = (t) => { const k = (t - AU.t0) / SIXTEENTH; return Math.abs(k - Math.round(k)) < 1e-6; };
const pcs = (list) => new Set(list.map((n) => ((Math.round(n) % 12) + 12) % 12));

// a stretch of land laid over some sixteenths, and the two after it, where the run closes
const layLand = (team, len) => { AU.acc = [null, null]; AU.run = [null, null]; for (let k = 1; k <= len + 3; k++) { if (k <= len) AU.settle(team, 0.4, 0, 8); AU.playSettle(AU.t0 + SIXTEENTH * (AU.step + k), 0.085, AU.chordNow()); AU.fxLive = []; } };
const CUES = {
  atariMine: () => AU.atari(true, 0), atariFoe: () => AU.atari(false, 0),
  kingHitMine: () => { AU.kingHitAt = -9; AU.kingHit(true, 0); }, kingHitFoe: () => { AU.kingHitAt = -9; AU.kingHit(false, 0); },
  leadToMe: () => AU.leadChange(true), leadAway: () => AU.leadChange(false), kiFull: () => AU.kiFull(),
  count10: () => AU.count(10), count5: () => AU.count(5), count2: () => AU.count(2), countEnd: () => AU.countEnd(),
  timeMark: () => AU.timeMark(false), timeFinal: () => AU.timeMark(true),
  seal: () => { AU.runs = {}; AU.stamp(0, false, 0, false); }, sealBigFar: () => { AU.runs = {}; AU.stamp(0, true, 0, true); }, sealFoe: () => AU.stamp(1, false, 0, false),
  hold: () => { AU.holdAt = -9; AU.holdNote(9, 0, 0); }, popMine: () => AU.pop(0, 0), popFoe: () => AU.pop(1, 0), fadeMine: () => AU.fade(0, 0), fadeFoe: () => AU.fade(1, 0),
  captureMine: () => AU.capture(12, 0, false), captureFoe: () => AU.capture(12, 0, true), bigCapture: () => AU.bigCapture(25),
  alarm: () => AU.alarm(), finished: () => AU.finished(),
  flagUpMine: () => AU.flagUp(0, 0), flagUpFoe: () => AU.flagUp(1, 0), flagDownMine: () => AU.flagDown(0, 0), flagDownFoe: () => AU.flagDown(1, 0),
  chargeMine: () => AU.charge(0, 0), chargeFoe: () => AU.charge(1, 0), cmdMine: () => AU.cmd(0, 0), cmdFoe: () => AU.cmd(1, 0),
  bloomMine: () => AU.bloom(0, 100), bloomFoe: () => AU.bloom(1, 40), win: () => AU.sting(true), lose: () => AU.sting(false),
  stepFirst: () => AU.stepClear(0), stepLast: () => AU.stepClear(1, true), ding: () => AU.ding(),
  fx: () => { AU.fxQ = [{ k: 'die', team: 1, pan: 0 }, { k: 'die', team: 0, pan: 0 }, { k: 'spawn', team: 0, pan: 0 }]; const t = AU.t0 + SIXTEENTH * (AU.step + 1); AU.playFx(t, AU.chordNow()); },
...Object.fromEntries(Object.keys(LAND).map((k) => ['land-' + k, () => { AU.land = k; layLand(0, 9); AU.land = LAND_NOW; }])),
  landFoe: () => layLand(1, 5)
};

const places = [];
AU.order = AU.SECTIONS.map((_, i) => i); // every song there is, one after another
for (let i = 0; i < AU.SECTIONS.length; i++) places.push({ name: AU.SECTIONS[i].name, step: i * 128 + 21 });
places.push({ name: AU.DARK.name, step: 37, tension: 1 }, { name: AU.MYSTIC.name, step: 53, mystic: true });
const wrong = [];
for (const pl of places) {
  AU.tension = pl.tension || 0; AU.dark = !!pl.tension; AU.mystic = !!pl.mystic; AU.step = pl.step;
  // the moment of the call falls between two sixteenths, as a tap does
  ctx.currentTime = AU.t0 + SIXTEENTH * pl.step + SIXTEENTH * 0.37;
  const sec = AU.section(), allowed = pcs([...sec.scale, ...sec.chords.flat()]);
  assert.equal(sec.name, pl.name);
  for (const [cue, fn] of Object.entries(CUES)) {
    const out = play(fn);
    if (!out.length) { wrong.push(`${pl.name} ${cue}: silent`); continue; }
    const first = Math.min(...out.map((e) => e.t));
    if (!onGrid(first)) wrong.push(`${pl.name} ${cue}: starts off the beat (${((first - AU.t0) / SIXTEENTH).toFixed(3)} sixteenths)`);
    for (const e of out) if (e.m !== null && (Math.abs(e.m - Math.round(e.m)) > 0.3 || !allowed.has(((Math.round(e.m) % 12) + 12) % 12))) { wrong.push(`${pl.name} ${cue}: note ${e.m.toFixed(2)} is not in the key`); break; }
  }
}
assert.deepEqual(wrong, [], 'effects off the beat or out of key:\n' + wrong.join('\n'));
console.log(`${Object.keys(CUES).length} cues in ${places.length} sections: on the beat and in the key`);

// seals set one after another climb (a chain), and start again from the bottom after a pause
AU.tension = 0; AU.dark = false; AU.mystic = false; AU.step = 21; ctx.currentTime = AU.t0 + SIXTEENTH * 21.37; AU.runs = {};
const top = (out) => Math.max(...out.filter((e) => e.m !== null).map((e) => e.m));
const tops = [];
// (the chain's own note is the one a sixteenth after the seal lands; the first seal of a chain has none)
const answer = (out) => { const t0 = Math.min(...out.map((e) => e.t)), late = out.filter((e) => e.m !== null && Math.abs(e.t - t0 - SIXTEENTH) < 1e-6); return late.length ? top(late) : 0; };
for (let i = 0; i < 5; i++) { tops.push(answer(play(() => AU.stamp(0, false, 0, false)))); ctx.currentTime += SIXTEENTH * 4; }
assert.equal(tops[0], 0, 'the first seal of a chain already answers one before it');
for (let i = 2; i < 5; i++) assert.ok(tops[i] > tops[i - 1], 'a chain of seals does not climb: ' + tops.join(' '));
ctx.currentTime += SIXTEENTH * 40;
assert.equal(answer(play(() => AU.stamp(0, false, 0, false))), 0, 'a seal after a long pause still carries on the chain');
tops.shift();
// a lesson's steps climb as the day goes on
assert.ok(top(play(() => AU.stepClear(1))) > top(play(() => AU.stepClear(0))), 'the last step of a day does not sound higher than the first');
console.log('chains climb: seals ' + tops.map((m) => m.toFixed(0)).join(' > '));

// a voice ducks the music on the audio clock, not by a timer; a big capture pumps the music; a menu muffles everything
const st = globalThis.setTimeout; let timers = 0; globalThis.setTimeout = (...a) => { timers++; return st(...a); };
try { AU.vEnd = 0; AU.speak({ duration: 1.2, lv: 1, getChannelData: () => new Float32Array(8) }, 1, 0); } finally { globalThis.setTimeout = st; }
assert.equal(timers, 0, 'a voice line set a timer to duck the music');
let pumped = 0; const pg = AU.pumpG.gain.linearRampToValueAtTime; AU.pumpG.gain.linearRampToValueAtTime = function (v, t) { if (v < 1) pumped++; return pg.call(this, v, t); };
play(() => AU.bigCapture(25)); assert.ok(pumped > 0, 'a big capture does not move the music');
AU.muffled = false; AU.muffle(true); assert.ok(AU.muf.frequency.last < 2000, 'a menu over the game does not muffle it');
AU.muffle(false); assert.ok(AU.muf.frequency.last > 15000, 'the muffle stays after the menu closes');
// the written songs (src/tunes.js): every bar is full, every note is in its section's scale, and what falls on a strong
// beat sits well on the chord under it (no semitone or tritone against it), so nobody adds a bar that grates
const rub = [];
for (const sec of [...AU.SECTIONS, AU.DARK, AU.MYSTIC]) {
  assert.equal(sec.tune.length, 8, sec.name + ': eight bars'); assert.equal(sec.chords.length, 8, sec.name + ': eight chords');
  sec.tune.forEach((bar, i) => {
    const end = bar.reduce((m, [, o, d]) => Math.max(m, o + d), 0); if (end > 16) rub.push(`${sec.name} bar ${i + 1}: ${end} sixteenths`);
    for (const [n, o, d] of bar) {
      if (!sec.scale.some((m) => (m - n) % 12 === 0)) rub.push(`${sec.name} bar ${i + 1}: ${n} is outside the scale`);
      if (d >= 6 || o === 0) for (const c of sec.chords[i]) { const k = (((n - c) % 12) + 12) % 12; if (k === 1 || k === 6 || (k === 11 && d >= 8)) rub.push(`${sec.name} bar ${i + 1}: ${n} rubs against ${c}`); }
    }
  });
}
assert.deepEqual(rub, []);
console.log((AU.SECTIONS.length + 2) + ' songs: every bar full, in the scale and easy on its chord');

// flow opens layers of the music and ebbs away; danger is held for two bars, not dropped with a single breath
const layer = (f) => { AU.flow = f; return play(() => { for (let k = 0; k < 16; k++) AU.groove(AU.SECTIONS[0].chords[0], k, AU.t0 + k * SIXTEENTH); }).length; };
assert.equal(layer(0), 0); assert.ok(layer(0.3) < layer(0.6) && layer(0.6) < layer(0.9), 'playing well does not fill the music out');
AU.flow = 0; for (let i = 0; i < 40; i++) AU.excite(0.1); assert.ok(AU.flow <= 1);
AU.dark = false; AU.darkTill = 0; AU.tension = 1; AU.mood(160); AU.tension = 0; AU.mood(176); assert.ok(AU.dark, 'the danger mode flickers off after one bar'); AU.mood(192); assert.ok(!AU.dark);
console.log('flow opens three layers; danger is held for two bars');

// mid-game: written songs and the recording by turns, sixteen bars each, from the start of the game; danger breaks it off
{
  AU.loops = { flow: { duration: 38.4 } }; AU.loopNow = null; AU.dark = false; AU.darkTill = 0; AU.tension = 0; AU.climax = false; AU.from = 128;
  const heard = []; for (let s = 128; s < 128 + 1024; s += 16) { AU.mood(s); AU.turn(s, AU.t0); heard.push(AU.loopNow ? 1 : 0); if (AU.loopNow) assert.equal(AU.chordAt(AU.section(s), s), AU.section(s).chords[(s - AU.recFrom) / 16], 'the effects are not on the chord of the recording'); }
  assert.equal(heard.join(''), ('0'.repeat(16) + '1'.repeat(16)).repeat(2));
  AU.loopNow = null; AU.mood(128 + 256); AU.turn(128 + 256, AU.t0); assert.ok(AU.loopNow, 'the recording did not start'); AU.tension = 1; AU.mood(400); AU.turn(400, AU.t0); assert.ok(!AU.loopNow && AU.section(400) === AU.DARK, 'danger is not heard under the recording');
  // the last thirty seconds and the other world do not wait for the recording to come round
  const flowOn = () => { AU.tension = 0; AU.dark = false; AU.darkTill = 0; AU.climax = false; AU.mystic = false; AU.loopNow = null; AU.turn(128 + 256, AU.t0); assert.equal(AU.loopNow.k, 'flow'); };
  AU.loops.climax = { duration: 19.2 }; flowOn(); AU.climax = true; AU.playStep(128 + 256 + 16, AU.t0); assert.equal(AU.loopNow.k, 'climax', 'the climax waited behind the mid-game recording');
  delete AU.loops.climax; flowOn(); AU.climax = true; AU.playStep(128 + 256 + 16, AU.t0); assert.ok(!AU.loopNow, 'the mid-game recording ran on into the climax');
  flowOn(); AU.mystic = true; AU.playStep(128 + 256 + 5, AU.t0); assert.ok(!AU.loopNow, 'the mid-game recording ran on into the other world');
  AU.mystic = false; AU.climax = false;
  // with the battle recording there, danger brings it at once, every other time, a phrase further on; it ends with the danger
  AU.loops.battle = { duration: 38.4 }; AU.intensity = 0.3; AU.dangers = 0; const at = [];
  for (let n = 0; n < 5; n++) {
    if (n) { AU.loopNow = null; AU.dark = true; AU.turn(144, AU.t0); assert.ok(!AU.loopNow && AU.section(144) === AU.DARK, 'every other danger is the written song'); AU.dark = false; AU.turn(160, AU.t0); }
    flowOn(); const s0 = 400 + n * 512; AU.dark = true; AU.darkTill = s0 + 32; AU.turn(s0, AU.t0); assert.equal(AU.loopNow.k, 'battle', 'danger does not bring the battle recording');
    assert.equal(AU.section(s0).name, '전투 녹음'); assert.equal(AU.chordAt(AU.section(s0), s0), AU.section(s0).chords[(n % 4) * 4]); at.push((s0 - AU.recFrom) / 64);
    AU.dark = false; AU.turn(s0 + 32, AU.t0); assert.ok(!AU.loopNow, 'the battle recording ran on after the danger');
  }
  assert.deepEqual(at, [0, 1, 2, 3, 0]);
  // a turn that comes in the thick of a fight takes it too, and danger in the middle of that turn changes nothing
  AU.intensity = 0.7; AU.fights = 0; AU.dark = false; AU.loopNow = null; AU.turn(384, AU.t0); const L = AU.loopNow; assert.equal(L.k, 'battle'); AU.dark = true; AU.turn(400, AU.t0); AU.dark = false; AU.turn(432, AU.t0); assert.equal(AU.loopNow, L, 'danger restarts the recording that is already playing');
  AU.turn(640, AU.t0); assert.ok(!AU.loopNow); AU.turn(128 + 768, AU.t0); assert.equal(AU.loopNow.k, 'flow', 'two fights running have the same piece'); AU.loopNow = null; AU.intensity = 0.15; AU.pick = null;
  AU.tension = 0; AU.dark = false; AU.loops = {}; AU.loopNow = null;
}
// every season has two songs and a recording of its own, and a game plays both songs and one guest
{
  const { SEASON_MUSIC, SECTIONS } = await import('../src/tunes.js'), own = [], files = [];
  for (const [k, m] of Object.entries(SEASON_MUSIC)) {
    AU.setSeason(k); AU.shuffleMusic(); const names = AU.order.map((i) => SECTIONS[i].name); own.push(...m.songs); files.push(m.rec.file);
    assert.equal(new Set(names).size, 3); assert.deepEqual(names.slice(0, m.songs.length).sort(), [...m.songs].sort()); assert.ok(names.every((n) => m.songs.concat(m.guests || []).includes(n))); assert.equal(AU.seasonRec().file, m.rec.file); assert.equal(m.rec.chords.length, 16); assert.ok(m.rec.chords.every(Array.isArray));
    assert.ok((await import('node:fs')).existsSync(new URL('../assets/music/music-' + m.rec.file + '.mp3', import.meta.url)), m.rec.file + ' is missing');
  }
  // winter stays quiet: no lively song is its guest, and a fight does not bring the battle recording to its turn
  AU.setSeason('winter'); for (let i = 0; i < 20; i++) { AU.shuffleMusic(); assert.deepEqual(AU.order.map((i) => SECTIONS[i].name).sort(), ['중모리', '진양', '평조'].sort()); }
  AU.loops = { flow: { duration: 38.4 }, battle: { duration: 38.4 } }; AU.loopNow = null; AU.dark = false; AU.climax = false; AU.intensity = 0.9; AU.fights = 0; AU.from = 0; AU.turn(256, AU.t0); assert.equal(AU.loopNow.k, 'flow', 'winter takes the battle recording');
  AU.loops = {}; AU.loopNow = null; AU.pick = null; AU.intensity = 0.15;
  const levelOf = (k, dark) => { AU.setSeason(k); AU.dark = dark; AU.tension = 0; AU.levelNow = null; AU.bandLevel(AU.t0); AU.dark = false; return AU.levelNow; };
  for (const k of ['spring', 'autumn', 'winter']) assert.ok(levelOf('summer', false) > levelOf(k, false) && levelOf(k, false) >= levelOf('winter', false)); assert.equal(levelOf('winter', true), 1, 'danger is hushed in winter');
  const drives = Object.entries(SEASON_MUSIC).map(([k, m]) => [m.drive || 1, k]).sort((a, b) => b[0] - a[0]); assert.equal(drives[0][1], 'summer', 'summer is the liveliest'); assert.equal(drives[3][1], 'winter', 'winter is the quietest');
  assert.equal(new Set(own).size, SECTIONS.length); assert.equal(new Set(files).size, 4); AU.setSeason('nowhere'); assert.equal(AU.season, 'spring');
}
console.log('songs and recording take turns; danger breaks the recording off');

// returning to the menu stops any in-game loop even when the calm menu loop is unavailable
{
  AU.loops = { battle: { duration: 38.4 } }; AU.loopNow = null; AU.menu = false;
  AU.playLoop('battle', AU.t0); assert.equal(AU.loopNow.k, 'battle');
  AU.setMenu(true); assert.equal(AU.loopNow, null, 'in-game loop kept playing on menu without calm');
  // a recording that did not come is asked for again at the next game, every one of them, and never twice at once
  const calls = [], tick = () => new Promise((r) => setTimeout(r, 5)); let up = false;
  AU.fetchLoop = (f) => { calls.push(f); return up ? Promise.resolve({ duration: 38.4, f }) : Promise.reject(new Error(f)); };
  AU.loops = {}; AU.loading = {}; AU.flowFile = null; AU.setSeason('autumn'); AU.setSeason('autumn');
  assert.deepEqual(calls.slice().sort(), ['battle', 'calm', 'climax', 'evening'], 'asked twice at once'); await tick(); assert.ok(AU.calmFailed && !AU.loops.flow);
  up = true; calls.length = 0; AU.setSeason('autumn'); await tick(); assert.equal(calls.length, 4); assert.ok(!AU.calmFailed);
  for (const f of AU.ALWAYS) assert.equal(AU.loops[f].f, f, f + ' is never asked for again'); assert.equal(AU.loops.flow, AU.loops.evening);
  // only the season's own is fetched after that; one that comes late does not take the place of the next season's
  calls.length = 0; let late; const quick = AU.fetchLoop; AU.fetchLoop = (f) => new Promise((r) => { late = () => r({ f }); }); AU.setSeason('summer'); assert.equal(AU.loops.flow, null);
  AU.fetchLoop = quick; AU.setSeason('winter'); await tick(); late(); await tick(); assert.deepEqual(calls, ['winter']); assert.equal(AU.loops.flow.f, 'winter');
  AU.fetchLoop = null; AU.loops = {}; AU.loopNow = null; AU.flowFile = null; AU.setSeason('spring'); AU.setMenu(false);
}
console.log('voice duck on the audio clock, pump and muffle ok');
process.exit(0);
