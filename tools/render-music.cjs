// Renders the game's real sound engine (src/audio.js) to WAV files, faster than real time, so the mix can be measured
// and listened to away from the game: node tools/render-music.cjs <out dir> [scene ...]
// Needs playwright-core and Chrome (CHROMIUM_PATH). Scenes: see SCENES below.
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright-core');
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.json': 'application/json' };
// intensity over time as [second, value] steps; events are a plausible hand of play over it
const SCENES = {
  menu: { sec: 90, menu: true },
  flow: { sec: 84, I: [[0, 0.45]] }, // written songs to 0:38, then the recording
  calm: { sec: 40, I: [[0, 0.2]] },
  battle: { sec: 40, I: [[0, 0.7]] },
  danger: { sec: 30, I: [[0, 0.6]], tension: 1 },
  ...Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((k) => ['season-' + k, { sec: 84, I: [[0, 0.45]], season: k }])),
  ...Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((k) => ['fight-' + k, { sec: 38, I: [[0, 0.7]], season: k }])),
  'battle-turn': { sec: 84, I: [[0, 0.7]] }, // written songs to 0:38, then the battle recording
  mystic: { sec: 40, I: [[0, 0.4]], mystic: true },
  climax: { sec: 32, I: [[0, 0.9]], climax: true },
  'solo-lead': { sec: 40, I: [[0, 0.7]], only: ['daegeum', 'haegeum', 'voiceLead', 'lead'] }, 'solo-rest': { sec: 40, I: [[0, 0.7]], mute: ['lead'] },
  'calm-lead': { sec: 40, I: [[0, 0.2]], only: ['lead'] }, 'calm-rest': { sec: 40, I: [[0, 0.2]], mute: ['lead'] },
  wind: { sec: 12, I: [[0, 0.35]], mute: ['lead', 'pad', 'arpeggio', 'hit', 'pluck', 'groove', 'outdoors'] },
  voice: { sec: 30, I: [[0, 0.7]], voice: [6, 12, 18, 24] },
  ...Object.fromEntries(['flow', 'doong', 'both'].flatMap((k) => [['land-' + k, { sec: 20, I: [[0, 0.35]], land: k }], ['only-' + k, { sec: 20, I: [[0, 0.35]], land: k, solo: true }]])), // each voice of the land (src/landsound.js), over the music and alone
  // the same hand of play split into its parts, to judge the music against the effects and the voice
  'part-music': { sec: 70, I: [[0, 0.2], [20, 0.45], [40, 0.7]] }, 'part-fx': { sec: 70, I: [[0, 0.2], [20, 0.45], [40, 0.7]], events: true, countAt: 999, noMusic: true },
  'part-voice': { sec: 30, I: [[0, 0.7]], voice: [4, 10, 16, 22], noMusic: true }, 'part-ducked': { sec: 30, I: [[0, 0.7]], voice: [4, 10, 16, 22], muteVoice: true },
  play: { sec: 100, I: [[0, 0.18], [20, 0.3], [32, 0.45], [45, 0.65], [62, 0.8], [74, 0.9]], climaxAt: 70, countAt: 90, events: true },
};
(async () => {
  const out = process.argv[2] || 'sound-out', names = process.argv.slice(3); fs.mkdirSync(out, { recursive: true });
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]);
    if (p === '/blank') { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><title>x</title>'); return; }
    const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; r.end(); return; }
    r.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r);
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  try {
    for (const name of names.length ? names : Object.keys(SCENES)) {
      const page = await b.newPage(); page.on('pageerror', (e) => console.error(name, String(e)));
      await page.goto(`http://127.0.0.1:${srv.address().port}/blank`);
      const t0 = Date.now();
      const b64 = await page.evaluate(async ({ S, phone }) => {
        let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; // the same music each time, so two versions compare
        const SR = 48000, off = new OfflineAudioContext(2, SR * S.sec, SR); off.resume0 = off.resume.bind(off);
        window.AudioContext = function () { return off; };
        const { AU } = await import('/src/audio.js'); AU.lowPower = !!phone; AU.menu = !!S.menu; if (S.season) AU.setSeason(S.season);
        AU.init(); AU.setMystic(!!S.mystic); AU.tension = S.tension || 0; AU.climax = !!S.climax; AU.playerTeam = 0;
        for (const k of S.mute || []) AU[k] = () => {}; if (S.only) for (const k of ['pad', 'arpeggio', 'hit', 'outdoors']) AU[k] = () => {};
        if (S.only) { const pl = AU.pluck; AU.pluck = function (n, t, a, pan, dest, long) { if (a > 0.125) pl.call(this, n, t, a, pan, dest, long); }; }
        await new Promise((r) => setTimeout(r, 6000)); // the instruments and the recordings
        if (S.menu) { AU.loopNow = null; AU.setMenu(true); }
        AU.t0 = 0.1; AU.step = 0; AU.from = 0; if (S.season) { AU.shuffleMusic(); AU.from = 0; } AU.nextTime = 0.1; AU.timer = 1;
        const ev = [];
        if (S.events) {
          const R = Math.random;
          for (let t = 3; t < 95; t += 2.6 + R() * 2) { ev.push([t, () => AU.stamp(0, R() < 0.2, R() - 0.5, false)]); for (let k = 0; k < 6; k++) ev.push([t + 0.3 + k * 0.15, () => AU.spawn(0, R() - 0.5)]); }
          for (let t = 6; t < 95; t += 4.1 + R() * 2) ev.push([t, () => AU.stamp(1, false, R() - 0.5, false)]);
          for (let t = 24; t < 98; t += 0.35) if (R() < 0.6) ev.push([t, () => AU.die(R() < 0.5 ? 0 : 1, R() - 0.5)]);
          for (let t = 12; t < 98; t += 0.3) if (R() < 0.5) ev.push([t, () => AU.settle(R() < 0.6 ? 0 : 1, R(), R() - 0.5, 1 + (R() * 12 | 0))]);
          ev.push([48, () => AU.capture(12, 0, false)], [66, () => { AU.capture(24, 0, false); AU.bigCapture(24); }], [55, () => AU.charge(0, 0)]);
          for (let n = 10; n > 0; n--) ev.push([S.countAt - 0.4 + (10 - n), () => AU.count(n)]);
          ev.sort((a, c) => a[0] - c[0]);
        }
        for (const t of S.voice || []) ev.push([t, () => AU.speak(AU.voices['king-danger-ko'] || Object.values(AU.voices)[0], 0.85, 0.15)]);
        if (S.land) {
          AU.land = S.land; if (S.solo) AU.bus.gain.value = 0;
          // four passes of the line over a small, a middling and a wide field
          for (let p = 0; p < 4; p++) for (const [x0, x1, n] of [[8, 14, 5], [26, 44, 6], [55, 84, 9]]) for (let c = x0; c < x1; c++) ev.push([0.1 + p * 4.8 + c / 90 * 4.8, () => AU.settle(0, 0.4 + 0.2 * Math.sin(c), c / 45 - 1, n)]);
        }
        if (S.noMusic) for (const k of ['lead', 'pad', 'arpeggio', 'groove', 'outdoors']) AU[k] = () => {};
        if (S.noMusic) { AU.music.disconnect(); AU.drumIn.disconnect(); AU.bus.disconnect(); const ps = AU.playStep; AU.playStep = function (s, t) { this.playSettle(t, 0.085, this.chordNow()); this.playFx(t, this.chordNow()); }; }
        if (S.muteVoice) { const sv = AU.sfx; AU.sfx = AU.ctx.createGain(); }
        const tick = () => {
          const now = off.currentTime; if (S.I) for (const [t, v] of S.I) if (now >= t) AU.intensity = v;
          if (S.climaxAt && now >= S.climaxAt) AU.climax = true; if (S.countAt && now >= S.countAt) AU.countdown = true;
          while (ev.length && ev[0][0] <= now) ev.shift()[1]();
          AU.schedule();
        };
        for (let t = 0.05; t < S.sec - 0.1; t += 0.05) off.suspend(t).then(() => { tick(); off.resume0(); });
        tick();
        const buf = await off.startRendering(), L = buf.getChannelData(0), Rr = buf.getChannelData(1), pcm = new Int16Array(L.length * 2);
        for (let i = 0; i < L.length; i++) { pcm[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, Rr[i])) * 32767; }
        const u = new Uint8Array(pcm.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s);
      }, { S: SCENES[name], phone: !!process.env.PHONE });
      const pcm = Buffer.from(b64, 'base64'), h = Buffer.alloc(44);
      h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
      fs.writeFileSync(path.join(out, name + '.wav'), Buffer.concat([h, pcm])); console.log(name, ((Date.now() - t0) / 1000).toFixed(1) + 's'); await page.close();
    }
  } finally { await b.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
