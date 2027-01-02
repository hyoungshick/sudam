// SUDAM (수담): real-time Go painted in ink wash. Game rules, drawing, input and the computer opponent.
import * as THREE from 'three';
import { W, H, CELL, GW, GH, N, TC, TW, TH, TN, T, SPEED, CFG, SIXTEENTH, SWEEP_STEPS, mulberry32, clamp, dist, smooth, toX, toZ, riverX, streamAt, fillGrid, cellIndex, tIndex, walkableT, genMap, buildMap, varySpec, playableMapSpec, heightAt, bridgeDeck, pathField, flowDir, stepTo } from './map.js';
import { AU } from './audio.js';
import { SCENARIOS } from './scenarios.js';
import { OPPONENTS, portrait, inkDefs } from './opponents.js';
import { t, tx, getLang, setLang, applyDom, applyText, setPCMode, LANGS } from './i18n.js';
import { initSquads, newSquad, updateSquads, squadSlot, squadLines } from './squads.js';
import { makeAccount, googleButton, PLATFORM, rankOf } from './account.js';
import { openLink, encodeSnap, decodeBoard, packLand, qx, qy, qFlags, NET_VERSION } from './net.js';
import { makeFair } from './fair.js';
import { Scope, ENDED } from './life.js';
import { put, putJSON, stash, drop, read, onStoreFail, probeStore, storeFailed, loadRecord, saveRecord, shareRecord, eraseRecord, onStoreChange } from './store.js';
import { pack, unpack } from './pack.js';
import { makeSync, syncKnown } from './progress.js';
import { own, pickKey } from './own.js';
import { SEASONS, SEASON_KEYS, seasonNow, DEPTH, bakeGround, paperOf, paintTrees, treeKind, treeMaterial, farRange, makeAir, makeGeese, makeMarks, makeImpacts, SOAK, WAVE, BURST } from './scenery.js';
import { initMind, mindStart, mindSample, mindStyle, mindNotice, mindY, mindThink, mindEnd, mindReview } from './mind.js';
const tr = t; // for functions that use t as a local name
const on = (o, f) => tx(`op.${o.id}.${f}`, o[f]); // opponent text
// PC or touch: the last input decides; before any input, a coarse pointer means touch
let lastPointer = null;
addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; document.body.classList.toggle('pc', e.pointerType === 'mouse'); if (!AU.ctx && !Q.has('autoplay') && !$('ident')) { AU.init(); AU.startMusic(); AU.setMenu(!G || !!G.over); } }, true); // the first touch anywhere starts the sound
// choosing on the menus sounds like a go stone set on the board: firm for the big menu choices and confirmations, lighter for the rest
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled || (G && !G.over && curScreen === null)) return;
  AU.init(); AU.stone(b.classList.contains('mbtn') || b.classList.contains('ocard') || (b.classList.contains('btn') && !b.classList.contains('ghost')));
}, true);
const isPC = () => (lastPointer ? lastPointer === 'mouse' : !matchMedia('(pointer: coarse)').matches);
// scenario text, with a PC wording where the step explains a control
const sn = (sc, f) => (isPC() && sc[f + '_pc'] !== undefined ? tx(`sc.${sc.id}.${f}.pc`, sc[f + '_pc']) : tx(`sc.${sc.id}.${f}`, sc[f]));

const Q = new URLSearchParams(location.search);
const NORENDER = Q.has('norender');
const AUTOPLAY = Q.has('autoplay');
const KOMI = Q.has('komi') ? +Q.get('komi') : 0; // 덤 for the side that moves second: measured as not needed (docs 5.7), kept as a test switch
const PILOT = { on: false };
const SWEEP = +Q.get('sweep') || SWEEP_STEPS; // sixteenths per golden-line pass (?sweep= for tuning) // test hook: the computer plays our side too
const SPEEDUP = clamp(Math.round(+Q.get('speed') || 1), 1, 8);
// an ordered band marches and a charge runs (?march= and ?run= are for testing)
if (+Q.get('march')) CFG.march = +Q.get('march'); if (+Q.get('run')) CFG.run = +Q.get('run');
// ki income and the army cap, for tuning (?kiregen= ?kiterr= ?kiflag= ?cap=)
for (const [q, k] of [['reach', 'closeReach'], ['kiregen', 'kiRegen'], ['kiterr', 'kiTerr'], ['kiencl', 'kiEncl'], ['kiflag', 'kiFlag'], ['cap', 'cap']]) if (+Q.get(q)) CFG[k] = +Q.get(q);
const $ = (id) => document.getElementById(id);

// ===================================================================== pigments and teams
const PIGMENTS = [
  { name: '쪽빛', hex: '#2f4b8c' }, { name: '주홍', hex: '#d04a2c' }, { name: '송화', hex: '#d6a72b' }, { name: '청록', hex: '#2a8a78' },
  { name: '자주', hex: '#7b3a7d' }, { name: '대자', hex: '#8f5a33' }
]; // each pigment names its army: 청군, 홍군, 황군, 녹군, 자군, 갈군
function hexToLab(hex) {
  const n = parseInt(hex.slice(1), 16); let r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const lin = (c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; r = lin(r); g = lin(g); b = lin(b);
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, y = r * 0.2126 + g * 0.7152 + b * 0.0722, z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
const tooSimilar = (a, b) => { const p = hexToLab(PIGMENTS[a].hex), q = hexToLab(PIGMENTS[b].hex); return a === b || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 42; };
let pick = [1, 0]; // 홍군 on the left in vermilion, 청군 on the right in indigo
try { const s = JSON.parse(localStorage.getItem('sudam.colors2') || 'null'); if (Array.isArray(s) && s.length === 2 && s.every((v) => v >= 0 && v < PIGMENTS.length) && !tooSimilar(s[0], s[1])) pick = s; } catch (_) { /* storage unavailable */ }

const PAPER = new THREE.Color('#efe7d6'), INK = new THREE.Color('#201f23'), GOLD = new THREE.Color('#c89a3a');
const TEAMS = [{}, {}];
function setTeams() {
  pick.forEach((pi, tm) => {
    const P = PIGMENTS[pi], c = new THREE.Color(P.hex);
    Object.assign(TEAMS[tm], { name: t('tn' + pi), short: t('tn' + pi)[0], css: P.hex, col: c, light: c.clone().lerp(PAPER, 0.55), dark: c.clone().lerp(INK, 0.45) });
  });
  document.documentElement.style.setProperty('--c0', TEAMS[0].css); document.documentElement.style.setProperty('--c1', TEAMS[1].css);
}
setTeams();

// ===================================================================== renderer and scene
const canvas = $('c');
// (run with no screen by server/host.mjs, the picture is skipped altogether)
const HEADLESS = globalThis.__HEADLESS || null;
const renderer = HEADLESS ? HEADLESS.renderer : new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene();
scene.background = PAPER.clone();
const camera = new THREE.PerspectiveCamera(30, 1, 1, 1500);
const camTarget = new THREE.Vector3(0, 0, -2); // a little beyond the middle: the far edge of the board stays clear of the scoreboard
scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d0bd, 1.5));
const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(-60, 90, 50); scene.add(sun);
const LIGHT_DIR = sun.position.clone().normalize();
const TOON = new THREE.DataTexture(new Uint8Array([105, 175, 255]), 3, 1, THREE.RedFormat);
TOON.minFilter = TOON.magFilter = THREE.NearestFilter; TOON.needsUpdate = true;
const toonM = (c) => new THREE.MeshToonMaterial({ color: c, gradientMap: TOON });

const NOISE_GLSL = `
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x), u.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5; } return s; }
vec3 L(vec3 c){ return pow(c, vec3(2.2)); }`;

// the same noise read from a small repeating picture (four independent fields, 32 cells across): what is drawn on every
// frame uses this instead of working the noise out for each pixel, which a phone feels
const NOISE_TEX = (() => {
  const S = 256, C = 32, d = new Uint8Array(S * S * 4), r = mulberry32(404), L = Array.from({ length: 4 }, () => Float32Array.from({ length: C * C }, () => r()));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const fx = x * C / S, fy = y * C / S, i = fx | 0, j = fy | 0, u = smooth(0, 1, fx - i), v = smooth(0, 1, fy - j), i1 = (i + 1) % C, j1 = (j + 1) % C; for (let k = 0; k < 4; k++) { const l = L[k]; d[(y * S + x) * 4 + k] = 255 * ((l[j * C + i] * (1 - u) + l[j * C + i1] * u) * (1 - v) + (l[j1 * C + i] * (1 - u) + l[j1 * C + i1] * u) * v); } }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
})();
const TN_GLSL = 'uniform sampler2D uNoise; vec4 tn(vec2 p){ return texture2D(uNoise, p*0.03125); }';
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const canvasTex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

// paper grain and fibres, laid over everything with multiply
function paperGrain() {
  const [c, x] = mkCanvas(256, 256), img = x.createImageData(256, 256), r = mulberry32(7);
  for (let i = 0; i < 256 * 256; i++) { const v = 235 + r() * 20; img.data[i * 4] = v; img.data[i * 4 + 1] = v - 3; img.data[i * 4 + 2] = v - 8; img.data[i * 4 + 3] = 255; }
  x.putImageData(img, 0, 0);
  x.strokeStyle = 'rgba(120,100,70,0.10)'; x.lineWidth = 0.7;
  for (let i = 0; i < 140; i++) { const px = r() * 256, py = r() * 256, a = r() * 6.28, l = 6 + r() * 22; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a + 0.4) * l * 0.5, py + Math.sin(a + 0.4) * l * 0.5, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
  $('grain').style.backgroundImage = `url(${c.toDataURL()})`;
}

function mistTex() {
  const [c, x] = mkCanvas(256, 96), r = mulberry32(5);
  for (let i = 0; i < 26; i++) { const px = 30 + r() * 196, py = 30 + r() * 36, rr = 18 + r() * 30, g = x.createRadialGradient(px, py, 0, px, py, rr); g.addColorStop(0, 'rgba(250,246,238,0.5)'); g.addColorStop(1, 'rgba(250,246,238,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 96); }
  return canvasTex(c);
}
function blotTex() {
  const [c, x] = mkCanvas(64, 64), r = mulberry32(9);
  for (let i = 0; i < 9; i++) { const px = 32 + (r() - 0.5) * 18, py = 32 + (r() - 0.5) * 18, rr = 6 + r() * 12, g = x.createRadialGradient(px, py, 0, px, py, rr); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.7, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
  return canvasTex(c);
}
// swallowtail banner: pigment cloth, darker border, white disc with the team's first syllable
function bannerTex(tm) {
  const [c, x] = mkCanvas(320, 200), r = mulberry32(13 + tm), T0 = TEAMS[tm];
  x.save(); x.beginPath(); x.moveTo(0, 0); x.lineTo(320, 0); x.lineTo(250, 100); x.lineTo(320, 200); x.lineTo(0, 200); x.closePath(); x.clip();
  x.fillStyle = T0.css; x.fillRect(0, 0, 320, 200);
  for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '255,250,240' : '20,18,22'},${0.03 + r() * 0.05})`; x.fillRect(0, r() * 200, 320, 1 + r() * 4); }
  x.strokeStyle = 'rgba(20,18,22,0.35)'; x.lineWidth = 14; x.beginPath(); x.moveTo(0, 7); x.lineTo(313, 7); x.lineTo(243, 100); x.lineTo(313, 193); x.lineTo(0, 193); x.stroke();
  x.fillStyle = '#f6f0e3'; x.beginPath(); x.arc(118, 100, 56, 0, 6.283); x.fill();
  x.fillStyle = '#201f23'; x.font = '92px "Nanum Brush Script", serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(T0.short, 118, 106);
  x.restore();
  return canvasTex(c);
}
// a red seal (nakgwan) for barracks, rough edges, character cut out
function sealTex(tm) {
  const [c, x] = mkCanvas(128, 128), r = mulberry32(21 + tm);
  x.fillStyle = TEAMS[tm].css; x.beginPath();
  const pts = []; for (let i = 0; i < 40; i++) { const s = i / 40 * 4, side = Math.floor(s), u = s - side, j = () => (r() - 0.5) * 5; const p = [[14 + u * 100, 14], [114, 14 + u * 100], [114 - u * 100, 114], [14, 114 - u * 100]][side]; pts.push([p[0] + j(), p[1] + j()]); }
  pts.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); x.fill();
  x.globalCompositeOperation = 'destination-out';
  x.font = '76px "Sudam Hanja", "Gowun Batang", serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t('seal'), 64, 70); // the seal's mark, 陣, in the brush hanja of 氣 and 王
  x.lineWidth = 5; x.strokeRect(24, 24, 80, 80);
  for (let i = 0; i < 40; i++) { x.beginPath(); x.arc(14 + r() * 100, 14 + r() * 100, r() * 2.5, 0, 6.283); x.fill(); }
  return canvasTex(c);
}

// ===================================================================== shaders
const terrTex = new THREE.DataTexture(new Uint8Array(TN * 4), TW, TH, THREE.RGBAFormat);
terrTex.minFilter = terrTex.magFilter = THREE.LinearFilter; terrTex.needsUpdate = true;
// how wet each cell's ink still is: land just settled by the golden line soaks in dark and spreading, then dries
const freshTex = new THREE.DataTexture(new Uint8Array(TN), TW, TH, THREE.RedFormat);
freshTex.minFilter = freshTex.magFilter = THREE.LinearFilter; freshTex.unpackAlignment = 1; freshTex.needsUpdate = true; // rows of 90 single bytes
const terrainU = { uPaper: { value: PAPER }, uInk: { value: INK }, uC0: { value: TEAMS[0].col.clone() }, uC1: { value: TEAMS[1].col.clone() }, uTerr: { value: terrTex }, uFresh: { value: freshTex }, uSweep: { value: -999 }, uSweepOn: { value: 0 }, uSweepDir: { value: 1 }, uBeat: { value: 0 }, uFlow: { value: 0 }, uMyst: { value: 0 }, uLight: { value: LIGHT_DIR }, uT: { value: 0 } };
// what a pigment does to paper it is laid over: its own hue at full strength, so blue stays blue instead of turning grey
const glaze = (c) => { const m = Math.max(c.r, c.g, c.b, 1e-3); return new THREE.Color(Math.pow(c.r / m, 0.5), Math.pow(c.g / m, 0.5), Math.pow(c.b / m, 0.5)); };
Object.assign(terrainU, { uNoise: { value: NOISE_TEX }, uBase: { value: null }, uG0: { value: glaze(TEAMS[0].col) }, uG1: { value: glaze(TEAMS[1].col) } });
// the golden line: a thread of gold silk drawn over the paper. Two strands twist round each other, thick and thin as a brush
// presses, a sheer veil of dry-brush gold trails behind with dust glinting in it, and all of it swells on the beat (uBeat),
// more as the player's hand flows (uFlow). gold(p, s) gives the colour and, in a, how much of it covers what is below;
// s is the distance ahead of the line (behind it is negative)
const GOLD_GLSL = `uniform float uBeat; uniform float uFlow;
  float gh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)))*45758.5453); }
  vec4 gold(vec2 p, float s, float t){
    float lift = uBeat*(0.45 + 0.55*uFlow), sway = sin(p.y*0.115 + t*0.6)*0.55 + sin(p.y*0.27 - t*0.9)*0.20;
    float x = s + sway, press = tn(vec2(p.y*0.9 + 3.0, t*0.3)).g, tw = p.y*0.30 + t*1.4;
    float w = 0.16 + 0.42*press + 0.20*lift;
    float core = smoothstep(w + 0.20, w*0.45, abs(x));
    float strand = smoothstep(0.26, 0.06, abs(x - sin(tw)*(1.0 + 0.5*lift)))*(0.55 + 0.35*cos(tw));
    float halo = exp(-abs(x)*(0.62 - 0.22*lift))*(0.34 + 0.34*lift);
    float back = max(0.0, -x), veil = exp(-back*0.105)*(1.0 - exp(-back*1.6));
    float hair = smoothstep(0.40, 0.66, tn(vec2(p.x*0.16 + 11.0, p.y*2.6)).b*0.62 + tn(vec2(p.x*0.4, p.y*7.0)).a*0.38);
    vec2 q = p*1.05, c = floor(q); float r = gh(c); vec2 o = fract(q) - 0.5 - (vec2(gh(c + 7.0), gh(c + 13.0)) - 0.5)*0.6;
    float dust = step(0.86 - 0.10*uFlow, r)*smoothstep(0.24, 0.06, length(o))*(0.25 + 0.75*pow(0.5 + 0.5*sin(t*5.0 + r*90.0), 3.0));
    vec3 deep = vec3(0.36, 0.13, 0.008), leaf = vec3(0.72, 0.35, 0.035), pale = vec3(1.0, 0.76, 0.32); // (linear light)
    float a = clamp(halo + veil*(0.12 + 0.36*hair), 0.0, 0.8);
    vec3 col = mix(leaf, pale, lift*0.30 + 0.25*hair*veil);
    col = mix(col, mix(deep, pale, 0.45 + 0.45*cos(tw)), strand); a = max(a, strand*0.85);
    float mote = veil*dust; col = mix(col, vec3(0.88, 0.46, 0.05), mote); a = max(a, mote);
    col = mix(col, mix(leaf, vec3(1.0, 0.90, 0.60), smoothstep(w*0.9, 0.0, abs(x))*(0.70 + 0.30*lift)), core); a = max(a, core*0.98);
    return vec4(col, a);
  }`;
const terrainMat = new THREE.ShaderMaterial({
  uniforms: terrainU,
  vertexShader: `attribute float aMt; varying vec3 vW; varying float vMt;
    void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vMt = aMt; gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `uniform vec3 uPaper; uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uG0; uniform vec3 uG1; uniform sampler2D uBase; uniform sampler2D uTerr; uniform sampler2D uFresh; uniform float uSweep; uniform float uSweepOn; uniform float uSweepDir; uniform float uMyst; uniform float uT;
    varying vec3 vW; varying float vMt;
    ${NOISE_GLSL} ${TN_GLSL} ${GOLD_GLSL}
    void main(){
      float h = vW.y; vec2 p = vW.xz; float sx = (vW.x - uSweep)*uSweepDir;
      // the ground itself was painted once, when the board was made (scenery.js)
      vec3 base = texture2D(uBase, vec2(vW.x/180.0 + 0.5, 0.5 - vW.z/84.0), -0.4).rgb, col = base*base;
      // clouds of mist wrap the feet of the mountains so the peaks float, as in a landscape scroll
      float foot = smoothstep(0.15, 0.6, vMt) * smoothstep(0.8, 2.0, h) * (1.0 - smoothstep(3.2, 5.5, h));
      if (foot > 0.0) col = mix(col, uPaper, foot*smoothstep(0.42, 0.75, tn(p*0.16 + vec2(uT*0.02, 0.0)).r*0.65 + tn(p*0.45 + vec2(uT*0.03, 0.0)).g*0.35)*(0.62 + 0.3*uMyst));
      // 기신's board: pale cool ink and a low fog that drifts across the whole field
      if (uMyst > 0.0) {
        col = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))) * vec3(0.96, 0.99, 1.03), 0.45*uMyst);
        float fog = smoothstep(0.38, 0.78, fbm(p*0.05 + vec2(uT*0.022, uT*0.008))) * (0.55 + 0.45*smoothstep(1.5, -1.0, h));
        col = mix(col, uPaper*vec3(0.98, 0.99, 1.01), fog*0.7*uMyst);
      }
      // territory: pigment soaks into the paper with ragged edges, pale inside and pooled dark where the wash stopped
      vec2 uv0 = vec2(vW.x/180.0 + 0.5, vW.z/84.0 + 0.5);
      float n1 = tn(p*0.7).b, n2 = tn(p*2.1).a, n3 = tn(p*0.16 + 5.0).r;
      vec2 tuv = uv0 + (tn(p*0.45).rg - 0.5)*0.012;
      vec4 tt = texture2D(uTerr, tuv);
      float e = n1*0.5 + n2*0.25;
      // wet ink spreads a little past the land's edge and sits darker, then dries back to its place and its colour
      float wet = texture2D(uFresh, tuv + (tn(p*1.3).gb - 0.5)*0.01).r;
      float lo = 0.30 + e*0.3 - wet*0.16, hi = 0.46 + e*0.3 - wet*0.1;
      float a0 = smoothstep(lo, hi, tt.r), a1 = smoothstep(lo, hi, tt.g);
      float l0 = smoothstep(0.2, 0.9, tt.b)*(1.0-a0), l1 = smoothstep(0.2, 0.9, tt.a)*(1.0-a1);
      col *= mix(vec3(1.0), uG0, 0.17*l0); col *= mix(vec3(1.0), uG1, 0.17*l1);
      float am = max(a0, a1);
      if (am > 0.0) {
        // how deep inside its own land this spot lies, from four looks around it
        vec2 dx = vec2(0.0185, 0.0), dy = vec2(0.0, 0.040);
        vec2 ar = (texture2D(uTerr, tuv + dx).rg + texture2D(uTerr, tuv - dx).rg + texture2D(uTerr, tuv + dy).rg + texture2D(uTerr, tuv - dy).rg)*0.25;
        float own = a0 > a1 ? ar.r : ar.g, inside = smoothstep(0.30, 0.66, own);
        vec3 gz = a0 > a1 ? uG0 : uG1, dp = a0 > a1 ? uC0 : uC1;
        float body = 0.44 + 0.13*n3 + 0.05*(n2 - 0.5) - 0.09*inside;                 // the wash, uneven as a wide brush leaves it
        float pool = (1.0 - inside)*0.34*(0.6 + 0.6*n1);                              // pigment carried to the edge
        float rim = am*(1.0 - am)*4.0;                                               // and the hard line where it dried
        // the season's own colour is lifted from under it first, or indigo over autumn ochre dries grey
        vec3 under = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15)))*vec3(1.05, 1.03, 0.99), 0.62);
        vec3 lay = under*mix(vec3(1.0), gz, clamp(body + pool, 0.0, 0.92));
        lay = mix(lay, lay*mix(vec3(1.0), dp*1.6, 0.55), rim*0.62);
        lay *= 1.0 - 0.10*smoothstep(0.62, 0.86, n2)*(0.5 + 0.5*inside);              // grains caught in the paper
        float bloom = wet*wet*(0.55 + 0.45*n2);
        lay *= mix(vec3(1.0), mix(gz, dp*1.3, 0.4), 0.62*bloom);
        // where the line has just set new land the ink opens in gold leaf before it soaks in
        float flare = smoothstep(0.80, 1.0, wet);
        lay = mix(lay, vec3(0.80, 0.42, 0.05), flare*(0.34 + 0.40*n2));
        lay += L(vec3(0.92,0.70,0.28))*wet*wet*wet*smoothstep(0.86, 0.97, hash(floor(p*5.5)))*0.9;
        // and the edge of all standing land catches its light as it goes by, like gold run into a seam
        if (uSweepOn > 0.0 && sx < 1.0) lay = mix(lay, vec3(0.76, 0.38, 0.04), min(1.0, rim*1.2)*exp(min(sx, 0.0)*0.09)*(0.70 + 0.25*uBeat));
        col = mix(col, lay, am);
      }
      if (uSweepOn > 0.0 && sx > -34.0 && sx < 9.0) { vec4 g = gold(p, sx, uT); col = mix(col, g.rgb, g.a*uSweepOn*smoothstep(-34.0, -26.0, sx)); }
      // the board edge melts into the paper
      float ed = min(min(vW.x + 90.0, 90.0 - vW.x), min(vW.z + 42.0, 42.0 - vW.z));
      col = mix(uPaper, col, smoothstep(0.0, 9.0, ed + (n1 - 0.5)*5.0));
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`
});
const waterU = { uNoise: terrainU.uNoise, uT: { value: 0 }, uPaper: { value: PAPER }, uInk: { value: INK }, uWater: { value: new THREE.Color(0.32, 0.47, 0.52) }, uBase: terrainU.uBase, uSweep: terrainU.uSweep, uSweepOn: terrainU.uSweepOn, uSweepDir: terrainU.uSweepDir, uBeat: terrainU.uBeat, uFlow: terrainU.uFlow };
const waterMat = new THREE.ShaderMaterial({
  uniforms: waterU, transparent: true, depthWrite: false,
  vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
  fragmentShader: `uniform float uT; uniform vec3 uPaper; uniform vec3 uInk; uniform vec3 uWater; uniform sampler2D uBase; uniform float uSweep; uniform float uSweepOn; uniform float uSweepDir; varying vec3 vW;
    ${TN_GLSL} ${GOLD_GLSL} ${DEPTH}
    void main(){ vec2 p = vW.xz;
      float d = clamp((-0.62 - unpackH(texture2D(uBase, vec2(vW.x/180.0 + 0.5, 0.5 - vW.z/84.0)).a))/0.75, 0.0, 1.0);
      float warp = tn(vec2(p.x*0.4, p.y*0.12 - uT*0.2)).r*3.0;
      // long threads of current down the middle, and lines that follow the bank and drift away from it, as water is drawn in the old scrolls
      float f = sin(p.x*2.3 + warp + sin(p.y*0.3 + uT*0.35)*1.3);
      float cur = smoothstep(0.90, 0.99, f)*smoothstep(0.38, 0.7, tn(vec2(p.x*0.5, p.y*0.35 - uT*0.8)).g)*smoothstep(0.35, 0.7, d);
      float br = smoothstep(0.35, 0.7, tn(vec2(p.x*0.35 + 9.0, p.y*0.22 - uT*0.16)).b);
      float bank = smoothstep(0.82, 0.98, sin(d*17.0 - uT*0.55 + tn(p*0.5).a*1.7))*(1.0 - smoothstep(0.35, 0.75, d))*br;
      vec3 col = mix(uPaper, uWater, 0.34 + 0.46*smoothstep(0.05, 0.9, d) + 0.08*tn(p*vec2(0.5, 0.14) + vec2(0.0, -uT*0.25)).r);
      col = mix(col, uInk, cur*0.42 + bank*0.30);
      float glint = smoothstep(0.93, 0.985, tn(vec2(p.x*1.6, p.y*3.4 - uT*0.9)).g)*smoothstep(0.3, 0.6, d); col = mix(col, vec3(0.93), glint*0.55);
      float sx = (vW.x - uSweep)*uSweepDir;
      if (uSweepOn > 0.0 && sx > -34.0 && sx < 9.0) { vec4 g = gold(p, sx + sin(p.y*1.7 + uT*2.4)*0.16, uT); col = mix(col, g.rgb, g.a*uSweepOn*0.92*smoothstep(-34.0, -26.0, sx)); } // it ripples on the water
      float ed = 42.0 - abs(vW.z);
      gl_FragColor = vec4(col, 0.96*smoothstep(0.0, 9.0, ed + (tn(p*0.7).b - 0.5)*5.0)*smoothstep(0.0, 0.06, d + 0.02));
      #include <colorspace_fragment>
    }`
});
// a brush circle (enso): command range, king ring, atari ring. mask lights 8 arcs (king), prog draws part of the circle
function ensoMesh(col, thick) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { col: { value: new THREE.Color(col) }, col2: { value: new THREE.Color(col) }, prog: { value: 0.93 }, alpha: { value: 1 }, seed: { value: Math.random() }, thick: { value: thick || 0.06 }, mask: { value: -1 }, pulse: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform vec3 col; uniform vec3 col2; uniform float prog; uniform float alpha; uniform float seed; uniform float thick; uniform float mask; uniform float pulse; varying vec2 vUv;
      ${NOISE_GLSL}
      void main(){ vec2 p = vUv*2.0 - 1.0; float r = length(p); float u = fract(atan(p.y, p.x)/6.28318 - seed + 1.0);
        float w = thick*(0.45 + 0.55*sin(clamp(u/max(prog,0.01), 0.0, 1.0)*3.14159));
        float band = 1.0 - smoothstep(w*0.6, w, abs(r - 0.88));
        float dry = 0.55 + 0.45*smoothstep(0.25, 0.6, vnoise(vec2(u*60.0, r*14.0)));
        float A = band*step(u, prog)*dry;
        vec3 c = col;
        if (mask >= 0.0) { float seg = floor(fract(atan(p.y, p.x)/6.28318 + 1.0)*8.0); float on = mod(floor(mask/pow(2.0, seg)), 2.0);
          float gap = smoothstep(0.0, 0.04, fract(fract(atan(p.y, p.x)/6.28318 + 1.0)*8.0)) * smoothstep(1.0, 0.96, fract(fract(atan(p.y, p.x)/6.28318 + 1.0)*8.0));
          c = mix(col, col2, on); A = band*dry*gap*(0.3 + 0.7*on)*(1.0 + pulse*on); }
        A *= alpha; if (A < 0.01) discard; gl_FragColor = vec4(c, min(A, 1.0));
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = 3;
  return mesh;
}
function sealMesh(tm) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { map: { value: SEALS[tm] }, col: { value: TEAMS[tm].col.clone() }, total: { value: 1 }, filled: { value: 0 }, alpha: { value: 1 }, t: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D map; uniform vec3 col; uniform float total; uniform float filled; uniform float alpha; uniform float t; varying vec2 vUv;
      void main(){ vec2 p = vUv - 0.5; float r = length(p);
        vec2 su = p*1.55 + 0.5; vec4 tx = (su.x > 0.0 && su.x < 1.0 && su.y > 0.0 && su.y < 1.0) ? texture2D(map, su) : vec4(0.0);
        float a = atan(p.x, p.y)/6.28318 + 0.5; float seg = fract(a*max(total, 1.0));
        float dotm = (1.0 - smoothstep(0.012, 0.022, abs(r - 0.45))) * step(0.3, seg) * step(seg, 0.7);
        float on = step(a, filled/max(total, 1.0));
        vec3 c = mix(tx.rgb, col*0.75, dotm);
        float A = max(tx.a*0.92, dotm*(0.25 + 0.75*on));
        A *= alpha; if (A < 0.01) discard; gl_FragColor = vec4(c, A);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = 4;
  return mesh;
}
// brush stroke along a drawn formation line
const strokeMat = (tm) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  uniforms: { col: { value: TEAMS[tm].dark.clone() }, alpha: { value: 0.85 }, cover: { value: 1e6 } },
  vertexShader: 'attribute vec2 aUV; varying vec2 vS; void main(){ vS = aUV; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform vec3 col; uniform float alpha; uniform float cover; varying vec2 vS; ${NOISE_GLSL}
    void main(){ float edge = 1.0 - smoothstep(0.55, 1.0, abs(vS.y));
      float dry = smoothstep(0.2, 0.55, vnoise(vec2(vS.x*0.12, vS.y*7.0)));
      float A = edge*(0.35 + 0.65*dry)*alpha*mix(1.0, 0.28, smoothstep(cover - 0.4, cover + 0.4, vS.x)); if (A < 0.01) discard; gl_FragColor = vec4(col, A);
      #include <colorspace_fragment>
    }`
});

// ===================================================================== textures built once (after fonts load)
let TREES = null, SEALS = [null, null], BANNERS = [null, null], BLOT = null, MIST = null, FAR = null;
function buildTeamTextures() {
  for (const tm of [0, 1]) { if (SEALS[tm]) SEALS[tm].dispose(); if (BANNERS[tm]) BANNERS[tm].dispose(); SEALS[tm] = sealTex(tm); BANNERS[tm] = bannerTex(tm); }
  terrainU.uC0.value.copy(TEAMS[0].col); terrainU.uC1.value.copy(TEAMS[1].col); terrainU.uG0.value.copy(glaze(TEAMS[0].col)); terrainU.uG1.value.copy(glaze(TEAMS[1].col));
}

// ===================================================================== world (per map)
let MAP = null, world = null;
const disposeGroup = (g) => g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((mm) => { if (mm !== terrainMat && mm !== waterMat) mm.dispose(); }); } });
const groundY = (x, y) => { const b = bridgeDeck(MAP, x, y); const h = heightAt(MAP, x, y); return b !== null ? Math.max(b, h) : h; };
const gridT = (x, y) => MAP.grid[cellIndex(x, y)];
const walkable = (x, y) => x >= 0 && y >= 0 && x < W && y < H && walkableT(gridT(x, y));
const sideOf = (x, y) => x < riverX(MAP, y) ? 0 : 1;
// As in Go, a seal may go on any empty ground, except ground the opponent already holds:
// their territory, ground their soldiers dominate, right next to their soldiers, or near their king.
// Two players on one device each keep to their own half of the screen.
function enemyBlock(team, x, y) {
  if (!G) return sideOf(x, y) === team ? '' : t('deny.side');
  if (G.mode === '2p' && sideOf(x, y) !== team) return t('deny.side');
  const c = tIndex(x, y), foe = 1 - team;
  if (G.settled[c] === foe) return t('deny.foeLand');
  // your own territory and the ground around your own king are always yours to play on, as in Go
  const home = G.settled[c] === team || dist(x, y, G.sides[team].king.x, G.sides[team].king.y) < (G.scen && G.scen.homeR || 200);
  if (!home && G.infl[foe][c] > 0.6) return t('deny.foeInfl');
  const k = G.sides[foe].king; if (dist(x, y, k.x, k.y) < CFG.kingNoSeal) return t('deny.king');
  const gap = home ? 25 : 55;
  let near = false; forNear(x, y, gap, (s) => { if (!near && s.team === foe && (s.x - x) ** 2 + (s.y - y) ** 2 < gap * gap) near = true; });
  return near ? t('deny.near') : '';
}
// the nearest spot a short step from (x, y) where team may place a seal, on the side nearer its king (null if none)
function nearFree(team, x, y, reach) {
  for (let r = 8; r <= reach; r += 8) {
    let best = null, bd = 1e9; const k = G.sides[team].king;
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (!canPlace(team, px, py)) continue; const d = dist(px, py, k.x, k.y); if (d < bd) { bd = d; best = { x: px, y: py }; } }
    if (best) return best; // the nearest ring that has room, and on it the side nearer our king
  }
  return null;
}
function placeWhy(team, x, y) {
  if (x < 40 || y < 40 || x > W - 40 || y > H - 40) return tr('deny.here');
  const t = gridT(x, y);
  if (t !== T.GRASS && t !== T.FOREST) return t === T.MOUNT ? tr('deny.mount') : t === T.STONE ? tr('deny.stone') : t === T.EDGE ? tr('deny.here') : tr('deny.water');
  if (Math.abs(x - riverX(MAP, y)) < CFG.riverHalf + 16) return tr('deny.water');
  if (MAP.slope[cellIndex(x, y)] > 0.9) return tr('deny.here');
  return enemyBlock(team, x, y);
}
const canPlace = (team, x, y) => placeWhy(team, x, y) === '';
// ground a line may run over: as for seals, not on mountains or stony ground, and not on water, fords or bridges
const lineGround = (x, y) => { const t = gridT(x, y); return walkable(x, y) && t !== T.FORD && t !== T.BRIDGE && t !== T.MOUNT && t !== T.STONE && Math.abs(x - riverX(MAP, y)) > CFG.riverHalf + 8; };
const lineOK = (team, x, y) => x > 30 && y > 30 && x < W - 30 && y < H - 30 && lineGround(x, y) && enemyBlock(team, x, y) === '';
// sending soldiers onto the far bank costs more ki
const kiMult = (team, x, y) => sideOf(x, y) === team ? 1 : 1.5;

// the season of the board is drawn by lot for every game and lesson. An online board has the
// one its seed gives, so both sides see the same; a turning point played again is still the same game and keeps its season;
// the setup shows the one the next game will have. The title wears the season outside the window.
const SETSEASON = pickKey(SEASONS, Q.get('season')); // (?season=winter, for looking at one)
let SEASON = SETSEASON || seasonNow(), NEXTSEASON = null;
const drawnSeason = () => SETSEASON || (NEXTSEASON ??= SEASON_KEYS[Math.floor(Math.random() * 4)]);
function seasonFor(o) {
  if (o.replay) return SEASON;
  if (o.net) return SETSEASON || SEASON_KEYS[(o.seed >>> 0) % 4];
  const k = drawnSeason(); NEXTSEASON = null; return k;
}
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches; // no falling petals, no swaying of the picture
const AIR = makeAir(), GEESE = makeGeese(), MARKS = makeMarks(), IMPACTS = makeImpacts();
AIR.visible = !CALM; scene.add(AIR, GEESE, MARKS, IMPACTS);
// a big moment on the paper (SOAK, WAVE, BURST); with reduced motion only the ink that soaks in
const impact = (kind, x, y, size, col) => { if (!HEADLESS && !(CALM && kind !== SOAK)) IMPACTS.userData.add(kind, toX(x), groundY(x, y) + 0.3, toZ(y), size, col, IMPACTS.material.uniforms.uT.value); };
const inkMark = (kind, x, y, size, ang, col) => { if (!HEADLESS) MARKS.userData.add(kind, toX(x), groundY(x, y) + (kind ? 1.3 : 0.12), toZ(y), size, ang, col, MARKS.material.uniforms.uT.value); };
// paint the board in the present season: at once for a new board, or over the old one when only the season has changed
function dressWorld() {
  if (HEADLESS || !world) return;
  if (TREES.userData.season !== SEASON) { paintTrees(SEASON, TREES); farRange(SEASON, FAR); TREES.userData.season = SEASON; AIR.userData.season(SEASON, AU.lowPower); waterU.uWater.value.setRGB(...SEASONS[SEASON].water, THREE.SRGBColorSpace); }
  terrainU.uBase.value = bakeGround(renderer, world.terrain.geometry, SEASON, { noise: NOISE_GLSL, paper: PAPER, ink: INK, light: LIGHT_DIR, small: AU.lowPower });
  const paper = paperOf(SEASON, PAPER); terrainU.uPaper.value = waterU.uPaper.value = paper; scene.background = paper;
  world.season = SEASON;
}
canvas.addEventListener('webglcontextrestored', () => { if (world) { fitCamera(); dressWorld(); } }); // a painted texture is lost with the context
function buildWorld() {
  if (world) { scene.remove(world.group); disposeGroup(world.group); }
  const group = new THREE.Group(); scene.add(group);
  const SX = 240, SZ = 112, geo = new THREE.PlaneGeometry(W / 10, H / 10, SX, SZ); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, aF = new Float32Array(pos.count), aS = new Float32Array(pos.count), aWt = new Float32Array(pos.count), aM = new Float32Array(pos.count);
  const mparts = MAP.mountains.flat();
  const near = (x, y, t) => { let k = 0; for (const [dx, dy] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]]) if (gridT(clamp(x + dx, 0, W - 1), clamp(y + dy, 0, H - 1)) === t) k++; return k / 5; };
  for (let i = 0; i < pos.count; i++) {
    const X = pos.getX(i), Z = pos.getZ(i), x = (X + W / 20) * 10, y = (Z + H / 20) * 10;
    pos.setY(i, heightAt(MAP, x, y));
    aF[i] = near(x, y, T.FOREST); aS[i] = near(x, y, T.STONE);
    aWt[i] = smooth(CFG.riverHalf + 24, CFG.riverHalf + 4, Math.abs(x - riverX(MAP, y)));
    if (MAP.streams && MAP.streams.length) aWt[i] = Math.max(aWt[i], smooth(20, 2, streamAt(MAP, x, y).d));
    let mm = 0; for (const p of mparts) mm = Math.max(mm, 1 - dist(x, y, p.x, p.y) / (p.r * 2.1)); aM[i] = clamp(mm, 0, 1);
  }
  geo.setAttribute('aForest', new THREE.BufferAttribute(aF, 1)); geo.setAttribute('aStone', new THREE.BufferAttribute(aS, 1)); geo.setAttribute('aWet', new THREE.BufferAttribute(aWt, 1)); geo.setAttribute('aMt', new THREE.BufferAttribute(aM, 1));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, terrainMat); group.add(terrain);
  // water only under the river corridor, inset from the board ends so it never shows beneath the edge
  const rw = (MAP.ra + MAP.rb + CFG.riverHalf + 40) * 2 / 10;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(rw, H / 10 - 3, 1, 1), waterMat);
  water.rotation.x = -Math.PI / 2; water.position.set(0, -0.62, 0); group.add(water);
  // streams and moats: a ribbon of water along each polyline
  for (const st of MAP.streams || []) {
    const P = st.pts, hw = st.w + 14, vs = [], idx = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l;
      for (const sgn of [-1, 1]) vs.push(toX(P[i][0] + nx * hw * sgn), -0.62, toZ(P[i][1] + ny * hw * sgn));
      if (i) { const k = (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    for (const [cx, cy] of [P[0], P[P.length - 1]]) { const c = vs.length / 3; vs.push(toX(cx), -0.62, toZ(cy)); for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI * 2; vs.push(toX(cx + Math.cos(a) * hw), -0.62, toZ(cy + Math.sin(a) * hw)); if (k) idx.push(c, c + k, c + k + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3)); g.setIndex(idx);
    const wm = new THREE.Mesh(g, waterMat); wm.material.side = THREE.DoubleSide; group.add(wm);
  }

  // bridges: dark wooden arches drawn with an ink outline
  const woodM = toonM(0x6b5644), railM = toonM(0x3b3129);
  for (const by of MAP.bridges) {
    const rx = riverX(MAP, by), len = (CFG.riverHalf + 14) * 2 / 10;
    const b = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 0.3, 4.2, 16, 1, 1), woodM);
    const dp = deck.geometry.attributes.position;
    for (let i = 0; i < dp.count; i++) { const u = dp.getX(i) / (len / 2); dp.setY(i, dp.getY(i) + 0.35 + 0.55 * (1 - u * u)); }
    deck.geometry.computeVertexNormals(); b.add(deck);
    for (const s of [-1, 1]) for (let k = 0; k <= 6; k++) {
      const u = -1 + k / 3, post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.9, 6), railM);
      post.position.set(u * len / 2, 0.35 + 0.55 * (1 - u * u) + 0.6, s * 2.0); b.add(post);
    }
    b.position.set(toX(rx), 0, toZ(by)); group.add(b);
  }
  // stepping stones across the ford
  // stepping stones across the whole width of the ford, a few rows deep, so the crossing reads at a glance
  const fr = mulberry32(31);
  const fordM = toonM(0xa29d92);
  for (let row = -1; row <= 1; row++) for (let k = 0; k < 5; k++) {
    const y = MAP.ford + row * 14 + (fr() - 0.5) * 5, x = riverX(MAP, y) - CFG.riverHalf + 1 + k * 13 + (fr() - 0.5) * 5, s = 0.5 + fr() * 0.35;
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.9 * s, 1.1 * s, 0.4, 7), fordM); st.position.set(toX(x), -0.42, toZ(y)); st.rotation.y = fr() * 6; group.add(st);
  }

  // ink trees: dense in forests, scattered on mountain flanks and along the rim
  const rnd = mulberry32(MAP.seed + 99), spots = [];
  for (const bl of MAP.forests) for (const p of bl) for (let i = 0; i < p.r * 0.42; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * p.r; spots.push([p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 0.9 + rnd() * 0.5, 'wood']); }
  for (const bl of MAP.mountains) for (const p of bl) for (let i = 0; i < 4; i++) { const a = rnd() * 6.28, r = p.r * (0.6 + rnd() * 0.9); spots.push([p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 0.75 + rnd() * 0.5, 'rock']); }
  // along the rim they stand in small groves, not one by one at even steps
  for (let i = 0; i < 17; i++) { const e = rnd() < 0.42, gx = e ? (rnd() < 0.5 ? 34 : W - 34) : 60 + rnd() * (W - 120), gy = e ? 60 + rnd() * (H - 120) : (rnd() < 0.5 ? 30 : H - 34), n = 1 + (rnd() * 4.4 | 0); for (let k = 0; k < n; k++) spots.push([gx + (rnd() - 0.5) * (e ? 34 : 88), gy + (rnd() - 0.5) * (e ? 88 : 26), 1 + rnd() * 0.55, 'rim']); }
  for (let i = 0; i < 9; i++) { const y = 60 + rnd() * (H - 120); spots.push([riverX(MAP, y) + (rnd() < 0.5 ? -1 : 1) * (CFG.riverHalf + 24 + rnd() * 12), y, 1 + rnd() * 0.3, 'bank']); }
  const okTree = (x, y) => { const t = gridT(x, y); if (x < 12 || y < 12 || x > W - 12 || y > H - 12 || t === T.RIVER || t === T.BRIDGE || t === T.FORD) return false; for (const k of MAP.home) if (dist(x, y, k.x, k.y) < 80) return false; for (const by of MAP.bridges) if (Math.abs(y - by) < 46 && Math.abs(x - riverX(MAP, y)) < CFG.riverHalf + 60) return false; return Math.abs(x - riverX(MAP, y)) > CFG.riverHalf + 18; };
  const tspots = spots.filter(([x, y]) => okTree(x, y)).sort((a, b) => a[1] - b[1]);
  const tg = new THREE.PlaneGeometry(1, 1); tg.translate(0, 0.5, 0);
  const vars = new Float32Array(tspots.length), thin = new THREE.InstancedBufferAttribute(new Float32Array(tspots.length), 1); tg.setAttribute('aVar', new THREE.InstancedBufferAttribute(vars, 1)); tg.setAttribute('aThin', thin);
  const treeMat = treeMaterial(TREES);
  const trees = new THREE.InstancedMesh(tg, treeMat, Math.max(1, tspots.length));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p3 = new THREE.Vector3();
  tspots.forEach(([x, y, s, where], i) => { m4.compose(p3.set(toX(x), groundY(x, y) - 0.2, toZ(y)), q.identity(), sc.set(5.0 * s, 5.0 * s, 1)); trees.setMatrixAt(i, m4); vars[i] = treeKind(rnd, where); });
  trees.count = tspots.length; trees.frustumCulled = false; trees.renderOrder = 2; group.add(trees);

  // far ranges and drifting mist
  const far = new THREE.Mesh(new THREE.PlaneGeometry(420, 105), new THREE.MeshBasicMaterial({ map: FAR, transparent: true, depthWrite: false }));
  far.scale.set(0.62, 0.38, 1); far.position.set(0, 5, -H / 20 - 14); far.renderOrder = -1; group.add(far);
  // drifting banks of mist float beyond the far edge of the board, in front of the distant ranges. None drift over the field:
  // there they washed out the soldiers and the land under them. The mist that wraps the feet of the mountains is painted on the ground.
  const mists = [];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: MIST, transparent: true, depthWrite: false, opacity: 0.35 + rnd() * 0.25 }));
    s.position.set((rnd() - 0.5) * 200, 3 + rnd() * 4, -H / 20 - 6 - rnd() * 12);
    s.scale.set(30 + rnd() * 25, 9 + rnd() * 5, 1); s.userData.v = (rnd() - 0.5) * 0.6; mists.push(s); group.add(s);
  }
  world = { group, terrain, water, mists, trees, thin, tspots, thinT: 0 };
  dressWorld();
}

// ===================================================================== units
const MAXS = CFG.cap * 2 + 80, US = CFG.unitScale;
const bodyG = new THREE.SphereGeometry(0.62, 12, 9); bodyG.translate(0, 0.62, 0); bodyG.scale(1.3, 1.3, 1.3);
const hatG = new THREE.ConeGeometry(0.82, 0.5, 12); hatG.translate(0, 0.25, 0);
const eyeG = new THREE.SphereGeometry(0.13, 6, 4), footG = new THREE.SphereGeometry(0.25, 6, 4), shadowG = new THREE.CircleGeometry(0.95, 12); shadowG.rotateX(-Math.PI / 2);
const bodies = new THREE.InstancedMesh(bodyG, toonM(0xffffff), MAXS);
const outlines = new THREE.InstancedMesh(bodyG, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }), MAXS);
const hats = new THREE.InstancedMesh(hatG, toonM(0xffffff), MAXS);
const eyes = new THREE.InstancedMesh(eyeG, new THREE.MeshBasicMaterial({ color: INK }), MAXS * 2);
const feet = new THREE.InstancedMesh(footG, new THREE.MeshBasicMaterial({ color: 0x2a2826 }), MAXS * 2);
const shadows = new THREE.InstancedMesh(shadowG, new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.13, depthWrite: false }), MAXS);
[bodies, outlines, hats, eyes, feet, shadows].forEach((m) => { m.count = 0; m.frustumCulled = false; scene.add(m); });
// soldiers on a line are a wall and cannot be moved: each holds a spear upright, and a stroke of ink runs under them from one
// to the next, so a line reads as a fence and a seal's band does not
const spearG = new THREE.CylinderGeometry(0.075, 0.095, 3.1, 5); spearG.translate(0, 1.55, 0);
const tipG = new THREE.ConeGeometry(0.2, 0.62, 5); tipG.translate(0, 3.35, 0);
const linkG = new THREE.PlaneGeometry(1, 1); linkG.rotateX(-Math.PI / 2);
const spears = new THREE.InstancedMesh(spearG, new THREE.MeshBasicMaterial({ color: INK }), MAXS);
const tips = new THREE.InstancedMesh(tipG, toonM(0xffffff), MAXS);
const links = new THREE.InstancedMesh(linkG, new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.62, depthWrite: false }), MAXS * 2);
[spears, tips, links].forEach((m) => { m.count = 0; m.frustumCulled = false; scene.add(m); }); tips.setColorAt(0, new THREE.Color(0xffffff));
const onLine = (s) => s.mode === 'wall' || !!s.line;
// each line soldier with its nearest two neighbours on a line of the same side, found again a few times a second
let linkPairs = [], linkAt = -1, linkOf = null; const LINK_R = 24;
function findLinks(now) {
  if (linkOf === G && now - linkAt < 0.2 && now >= linkAt) return;
  linkOf = G; linkAt = now; linkPairs = [];
  const L = G.soldiers.filter(onLine).sort((a, b) => a.x - b.x), seen = new Set();
  L.forEach((s, i) => {
    let a = null, b = null, da = LINK_R * LINK_R, db = da;
    for (const step of [-1, 1]) for (let j = i + step; j >= 0 && j < L.length && Math.abs(L[j].x - s.x) < LINK_R; j += step) {
      const o = L[j]; if (o.team !== s.team) continue; const d = (o.x - s.x) ** 2 + (o.y - s.y) ** 2;
      if (d < da) { b = a; db = da; a = o; da = d; } else if (d < db) { b = o; db = d; }
    }
    // the second neighbour counts only on the other side of the soldier, so a line stays one stroke
    if (a && b && (a.x - s.x) * (b.x - s.x) + (a.y - s.y) * (b.y - s.y) > 0) b = null;
    for (const o of [a, b]) if (o) { const k = s.id < o.id ? s.id + ':' + o.id : o.id + ':' + s.id; if (!seen.has(k)) { seen.add(k); linkPairs.push([s, o]); } }
  });
}
bodies.setColorAt(0, new THREE.Color(0xffffff)); hats.setColorAt(0, new THREE.Color(0xffffff));

function makeBanner(tm, poleH) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, poleH, 6), toonM(0x2a2522)); pole.position.y = poleH / 2;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), toonM(0xc89a3a)); knob.position.y = poleH + 0.15;
  const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.7, 8), toonM(TEAMS[tm].dark)); tassel.position.set(0, poleH - 0.35, 0); tassel.rotation.x = Math.PI;
  const clothG = new THREE.PlaneGeometry(4, 2.5, 16, 6); clothG.translate(2, 0, 0);
  const cloth = new THREE.Mesh(clothG, new THREE.MeshLambertMaterial({ map: BANNERS[tm], side: THREE.DoubleSide, alphaTest: 0.5 }));
  cloth.position.y = poleH - 1.5; cloth.userData.base = clothG.attributes.position.array.slice(); cloth.userData.ph = Math.random() * 6;
  g.add(pole, knob, tassel, cloth); g.userData.cloth = cloth;
  return g;
}
function waveCloth(cloth, t, strength) {
  const cp = cloth.geometry.attributes.position, base = cloth.userData.base, ph = cloth.userData.ph;
  for (let v = 0; v < cp.count; v++) {
    const bx = base[v * 3], by = base[v * 3 + 1], u = bx / 4;
    cp.setZ(v, (Math.sin(t * 4.2 - u * 5 + ph) * 0.45 + Math.sin(t * 7.3 - u * 9 + by) * 0.12) * u * strength);
    cp.setY(v, by + Math.sin(t * 3 - u * 4 + ph) * 0.1 * u - u * u * 0.25 * (1 - strength * 0.5));
  }
  cp.needsUpdate = true; cloth.geometry.computeVertexNormals();
}
function makeKing(tm) {
  const g = new THREE.Group(), inner = new THREE.Group(), T0 = TEAMS[tm];
  const bodyGeo = new THREE.SphereGeometry(1.15, 18, 14);
  const body = new THREE.Mesh(bodyGeo, toonM(T0.col)); body.position.y = 1.15; body.scale.y = 1.08;
  const out = new THREE.Mesh(bodyGeo, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide })); out.position.copy(body.position); out.scale.set(1.08, 1.16, 1.08);
  const robe = new THREE.Mesh(new THREE.ConeGeometry(1.4, 1.5, 18, 1, true), toonM(T0.dark)); robe.position.y = 0.75; robe.material.side = THREE.DoubleSide;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.06, 28), new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.55 })); brim.position.y = 2.3;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.6, 0.85, 18), toonM(0x26242a)); crown.position.y = 2.75;
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), toonM(0xc89a3a)); bead.position.set(0, 2.45, 0.62);
  const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: INK })), e2 = e1.clone(); e1.position.set(-0.36, 1.4, 1.02); e2.position.set(0.36, 1.4, 1.02);
  const banner = makeBanner(tm, 8); banner.position.set(0, 0.6, -1.1);
  inner.add(body, out, robe, brim, crown, bead, e1, e2, banner);
  const sh = new THREE.Mesh(new THREE.CircleGeometry(1.4, 20), new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.16, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.05;
  g.add(inner, sh); g.userData.inner = inner; g.userData.body = body; g.userData.cloth = banner.userData.cloth; g.scale.setScalar(1.35);
  return g;
}

// ink drops: knock-outs, stamping, settling
const PMAX = 1400, pPos = new Float32Array(PMAX * 3), pCol = new Float32Array(PMAX * 3), pA = new Float32Array(PMAX), pS = new Float32Array(PMAX), pV = new Float32Array(PMAX * 3), parts = [];
for (let i = 0; i < PMAX; i++) parts.push({ life: 0 });
let pHead = 0;
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('aColor', new THREE.BufferAttribute(pCol, 3)); pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(pA, 1)); pGeo.setAttribute('aSize', new THREE.BufferAttribute(pS, 1)); pGeo.setAttribute('aVel', new THREE.BufferAttribute(pV, 3));
const pMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { map: { value: null }, uScale: { value: 400 } },
  // a drop in flight is drawn out along the way it flies, a slow one is round
  vertexShader: 'attribute vec3 aColor; attribute vec3 aVel; attribute float aAlpha; attribute float aSize; uniform float uScale; varying vec3 vC; varying float vA; varying vec3 vF; void main(){ vC = aColor; vA = aAlpha; vec4 mv = modelViewMatrix*vec4(position,1.0); vec2 v = (modelViewMatrix*vec4(aVel, 0.0)).xy; float l = length(v), k = 1.0 + min(l*0.22, 1.6); vF = vec3(l > 0.01 ? v/l : vec2(1.0, 0.0), k); gl_PointSize = aSize*k*uScale/-mv.z; gl_Position = projectionMatrix*mv; }',
  fragmentShader: 'uniform sampler2D map; varying vec3 vC; varying float vA; varying vec3 vF; void main(){ vec2 q = gl_PointCoord - 0.5; q.y = -q.y; q = vec2(dot(q, vF.xy), dot(q, vec2(-vF.y, vF.x))*vF.z*sqrt(vF.z)); if (abs(q.y) > 0.5) discard; float a = texture2D(map, q + 0.5).a*vA; if (a < 0.02) discard; gl_FragColor = vec4(vC, a); \n#include <colorspace_fragment>\n }'
});
const pPts = new THREE.Points(pGeo, pMat); pPts.frustumCulled = false; pPts.renderOrder = 5; scene.add(pPts);
function emit(x, y, z, vx, vy, vz, life, color, size, grav) { const p = parts[pHead]; pHead = (pHead + 1) % PMAX; Object.assign(p, { x, y, z, vx, vy, vz, life, max: life, c: color, s: size || 1, g: grav === undefined ? 6 : grav }); }
function splash(x, y, color, n, spread, size) { if (NET.rec && NET.ev.length < 80) NET.ev.push(['splash', Math.round(x), Math.round(y), color && color.getHex ? color.getHex() : 0, Math.round(n), spread || 0, size || 0]); if (n >= 10 && size >= 1) impact(SOAK, x, y, 7 + Math.min(20, n) * 0.35, color); /* a seal, a banner, a charge: here, so that the other device sees it too */ const gy = groundY(x, y); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = (0.5 + Math.random()) * (spread || 3); emit(toX(x), gy + 0.5, toZ(y), Math.cos(a) * s, 2 + Math.random() * 3, Math.sin(a) * s, 0.5 + Math.random() * 0.6, color, (size || 1) * (0.6 + Math.random() * 0.8)); } }

// ===================================================================== game state
let G = null;
// 둘이서: which side this device plays (the 판주, who runs the game, is 0; the other device is 1) and the link between them
let ME = 0;
const NET = { role: null, link: null, resignPending: false, acc: 0, n: 0, bN: 0, bSent: new Map(), fSent: new Map(), bm: new Map(), fm: new Map(), byId: new Map(), overSent: false, ev: [], lead: [], last: [] };
const netSend = (o) => {
  if (!NET.link) return;
  if (o && o.id !== undefined && /^h[bpec]$/.test(o.t)) o = { ...o, id: o.id + '~' + (NET.epoch || 0) };
  // every input of the hand carries its match, its link and its place in order, for the 판주's gate (netFresh)
  if (o && typeof o.t === 'string' && NET.role === 'guest') o = { ...o, g: NET.match, e: NET.epoch || 0, q: NET.q = (NET.q || 0) + 1 };
  NET.link.send(o);
};
// One gate for everything the other device's hand sends: a message of another match at this table (a late input after
// a rematch), of a link that device has since replaced, or one already handled is dropped here, before any rule sees it.
// (A device of an older version sends none of these marks; its messages pass as before.)
function netFresh(m) {
  if (!m || typeof m.t !== 'string') return true;
  if (m.g !== undefined && m.g !== NET.match) return false;
  if (m.e !== undefined) { if (m.e < (NET.peerE || 0)) return false; NET.peerE = m.e; }
  if (m.q !== undefined) { if (m.q <= (NET.peerQ || 0)) return false; NET.peerQ = m.q; }
  return true;
}
// A guest's resignation is a match-level intent, not a disposable input event.
// Retry after either participant reconnects; the host still settles the result.
function netRetryResign() {
  if (NET.role === 'guest' && NET.resignPending && G && !G.over && NET.state === 'playing' && NET.link?.open) netSend({ t: 'rs' });
}
// A recovery request stays pending until a complete board is accepted.
// Use the existing guest frame watchdog rather than an independent timer;
// rejoining sends immediately, and a lost response can be requested again.
const FULL_RETRY_MS = 2000;
function netRequestFull(force = false) {
  if (NET.full && !force) return;
  NET.full = true; NET.fullAt = performance.now();
  netSend({ t: 'full' });
}
// this device came back (rejoined), or the other one went away or came back
function netPeer(m) {
  // A recovered terminal seat is a new rematch visit, even if replacing
  // the old socket never produced a peer-gone event on this device.
  if ((m.s === 'rejoined' || m.s === 'back') && (m.terminal || (m.s === 'back' && NET.peerGone))) {
    NET.peerGone = false; NET.again = null;
    if (G?.over) resultOnline();
  }
  if (m.s === 'rejoined') { NET.epoch = (NET.epoch || 0) + 1; if (G && !G.over) netDropHolds(1); NET.state = 'playing'; NET.gotAt = performance.now(); toast(t('net.back')); if (NET.role === 'host') NET.full = true; else { netRequestFull(true); netRetryResign(); } keepSeat(); }
  else if (m.s === 'away') { if (G && !G.over) { toast(t('net.away')); netDropHolds(1); } }
  else if (m.s === 'back') {
    if (G && !G.over) { toast(t('net.peerBack')); netDropHolds(1); }
    if (NET.role === 'host') NET.full = true; else netRetryResign();
  }
}
// a lost link leaves strokes half made: the other device drops its own (they would never be finished), and the 판주 takes
// back the other side's with their ki returned (netDropHolds), when the other device goes away, comes back, or the 판주's
// own link comes back (messages may have been lost on the way)
function netDropHolds(tm) {
  if (!G) return;
  for (const [id, h] of [...G.holds]) if (h.team === tm) cancelHold(id);
  if (NET.role === 'host') { endCmd(tm, true); NET.lead = []; NET.last = []; }
  else if (NET.role === 'guest') { endCmd(tm, true); clearSel(); resetPointers(); }
}
const sid = () => (G.sidN = ((G.sidN || 0) + 1) & 0xffff);
let mapSeed = +Q.get('seed') || (Date.now() & 0xffff) + 1;
// which board to play on: null means a random map from mapSeed; a spec (from maps/ or the editor) means that exact map.
// A future map picker only has to set mapChoice.
let mapChoice = null;
// a chosen hand-made map is varied a little every game (mapVar); ?seed= keeps tests reproducible
let mapForce = null; // a rival with its own board (기신) plays there whatever map was chosen
let mapVar = Q.has('seed') ? +Q.get('seed') : (Math.random() * 1e9) | 0;
const rerollMap = () => { if (!Q.has('seed')) mapVar = (Math.random() * 1e9) | 0; };
const mapKey = () => { const c = mapForce || mapChoice; return c ? 'spec:' + (c.id || c.name || '') + ':' + JSON.stringify(c).length + (c.id ? ':' + mapVar : '') : 'seed:' + mapSeed; };
function makeMap() { const c = mapForce || mapChoice; const m = c ? buildMap(c.id ? varySpec(c, mapVar) : c) : genMap(mapSeed); m.key = mapKey(); return m; }
// Maps are optional startup resources. The shared boot scope limits both
// response headers and body reads, even when the connection never completes.
async function fetchMapJSON(url, scope) {
  if (!scope.alive) return null;
  try {
    const r = await scope.wait(fetch(url, { signal: scope.signal() }));
    return r.ok ? await scope.wait(r.json()) : null;
  } catch (_) { return null; }
}
async function loadMapChoice(id, scope) {
  try {
    let spec;
    if (id === 'draft') spec = JSON.parse(localStorage.getItem('sudam.mapdraft') || 'null');
    else spec = await fetchMapJSON(`./maps/${encodeURIComponent(id)}.json`, scope);
    return playableMapSpec(spec) ? spec : null;
  } catch (_) { return null; }
}
const objMeshes = [];
const KERN = []; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const d = Math.hypot(dx, dy); if (d <= 3.2) KERN.push([dx, dy, 1 - d / 3.4]); }
// the same kernel as flat arrays for the hot path, and the four neighbours of a cell (no arrays made per cell)
const KN = KERN.length, KDX = Int8Array.from(KERN, (k) => k[0]), KDY = Int8Array.from(KERN, (k) => k[1]), KW = Float32Array.from(KERN, (k) => k[2]);
const NB4X = [1, -1, 0, 0], NB4Y = [0, 0, 1, -1];

function newGame(mode, keepMap, opts) {
  opts = opts || {};
  const sc = opts.scenario || null;
  if (!opts.replay) { SNAPS = []; TURN = null; }
  if (!opts.net && NET.role) netLeave(); // any other game ends a net game
  SEASON = seasonFor(opts); AU.setSeason(SEASON);
  if (sc && sc.map && MAPSPEC[sc.map]) { const key = 'scenmap:' + sc.map; if (!MAP || MAP.key !== key) { MAP = buildMap(Object.assign({ id: sc.map }, MAPSPEC[sc.map])); MAP.key = key; buildWorld(); } }
  else if (sc) { if (!MAP || MAP.key !== 'scen:' + sc.seed) { MAP = genMap(sc.seed); MAP.key = 'scen:' + sc.seed; buildWorld(); } }
  // The relay's board belongs to this match only. Keep the local map
  // selection intact for the next offline game, including across rematches.
  else if (opts.net) { MAP = genMap(opts.seed); MAP.key = 'seed:' + opts.seed; buildWorld(); }
  // 'Same terrain' and turning-point replays belong to the finished board,
  // even when a different map was selected in the next rival's setup.
  else if (!keepMap || !MAP || (!opts.sameTerrain && !opts.replay && MAP.key !== mapKey())) { MAP = makeMap(); buildWorld(); }
  if (world.season !== SEASON) dressWorld();
  clearGame();
  setTeams(); buildTeamTextures();
  const sides = [0, 1].map((tm) => {
    const ko = MAP.home[tm], kingMesh = makeKing(tm), ring = ensoMesh(TEAMS[tm].dark, 0.05);
    ring.scale.setScalar(CFG.kingR / 10 * 2.15); ring.material.uniforms.col2.value.copy(TEAMS[1 - tm].col); ring.material.uniforms.mask.value = 0;
    [kingMesh, ring].forEach((o) => { scene.add(o); objMeshes.push(o); });
    return { team: tm, ki: CFG.kiStart, cool: 0, pending: 0, flagsN: 0,
      king: { x: ko.x, y: ko.y, hx: ko.x, hy: ko.y, tx: ko.x, ty: ko.y, vx: 0, vy: 0, hp: CFG.kingHP, ph: Math.random() * 6, alarmAt: -9, plan: 0, mesh: kingMesh, ring, sectors: 0, mask: 0, yaw: tm ? -Math.PI / 2 : Math.PI / 2, hitT: 0, dps: 0 } };
  });
  const settled = new Int8Array(TN); settled.fill(-1);
  G = {
    life: new Scope('game'), // what this match schedules ends with it (clearGame)
    tap: { t: 0 }, // the last lifted tap of a finger here, for a double tap (fingers)
    mode, sides, soldiers: [], barracks: [], holds: new Map(), cmds: [null, null], over: null, time: 0, timeLeft: CFG.matchTime, clock: 0, lastStep: -1,
    fields: [new Float32Array(N), new Float32Array(N)], dens: [new Float32Array(N), new Float32Array(N)], fieldJob: 0, fieldT: 0, threat: [new Float32Array(N), new Float32Array(N)], threatT: 0,
    infl: [new Float32Array(TN), new Float32Array(TN)], live: new Int8Array(TN), encl: new Uint8Array(TN), settled, str: new Uint8Array(TN), fresh: new Float32Array(TN), score: [0, 0], terr: [0, 0], prisoners: [0, 0], terrT: 0, sweepCol: -1, passNew: [0, 0], house: [null, null], undone: [null, null],
    flags: [], groupT: 0, stats: { dark: 0, pale: 0, line: 0, cmd: 0, dtap: 0, atk: 0 }, squads: [], squadById: new Map(), fieldCache: new Map(), fieldBudget: 2, ataris: [], fightRate: 0, captured: 0, budget: { clash: 2, pop: 2, fade: 2 }, warned30: false,
    ai: [0, 1].map(() => ({ t: 0, next: 1.0 + Math.random() * 0.5, cmdT: 10 + Math.random() * 2 }))
  };
  // nigiri: the golden line starts on the 선수 side and settles that side first; 후수 receives 덤
  // as in Go: against a rival the challenger takes 선 without 덤 (정선); two players pick stones for the first game, then the loser of a game moves first in the next
  if (Q.has('sente')) G.senteWhy = 'test', G.sente = +Q.get('sente');
  else if (sc || (mode === 'ai' && !AUTOPLAY)) G.senteWhy = 'solo', G.sente = 0;
  else if (mode === '2p' && nextSente >= 0) G.senteWhy = 'lost', G.sente = nextSente;
  else G.senteWhy = 'nigiri', G.sente = Math.random() < 0.5 ? 0 : 1;
  G.komi = [0, 0]; if (G.senteWhy !== 'solo') G.komi[1 - G.sente] = KOMI;
  const keys = Object.keys(STYLES);
  // a lesson may name its rival (the first game is played against 동이 as he really plays)
  const opp = sc && sc.opp ? OPPONENTS.find((o) => o.id === sc.opp) || null : !sc && mode === 'ai' ? opts.opp || null : null;
  const wantStyle = opp ? opp.style : opts.style;
  G.ai.forEach((a, tm) => {
    const q = Q.get('ai' + tm) || (tm === 1 ? wantStyle : null);
    a.sty = (own(STYLES, q) && STYLES[q]) || (tm === 1 && mode === 'ai' && !AUTOPLAY ? STYLES[keys[(Math.random() * keys.length) | 0]] : STYLES.balanced);
    a.lvN = clamp(+Q.get('lv' + tm) || (tm === 1 ? (opp ? opp.level : opts.level) : 0) || 3, 1, 5); a.lv = LEVELS[a.lvN];
    // an opponent is a level, a thinking time and a temperament on top of a base style
    const o = Q.get('opp' + tm) ? OPPONENTS.find((x) => x.id === Q.get('opp' + tm)) : tm === 1 && !Q.get('ai1') ? opp : null;
    if (o) { a.sty = Object.assign({}, STYLES[o.style], o.sty, { name: o.name }); a.lvN = o.level; a.lv = Object.assign({}, LEVELS[o.level], { think: o.think }, o.lvx || {}, o.deep ? { sample: o.deep } : {}, o.reads ? { reads: o.reads } : {}, o.reply ? { reply: o.reply } : {}); }
    if (Q.has('nosq' + tm)) a.lv = Object.assign({}, a.lv, { squads: false });
    if (Q.has('nospread' + tm)) a.lv = Object.assign({}, a.lv, { spread: null, readP: 0 }); // (test switch: the rival as it played before it read small seals)
    // (test switch: lvx1=tactics:0,spread.pool:200 changes what a side's level allows, styx1=... its style)
    for (const [flag, key] of [['lvx', 'lv'], ['styx', 'sty']]) { const x = Q.get(flag + tm); if (!x) continue; a[key] = Object.assign({}, a[key]); for (const kv of x.split(',')) { const [k, v] = kv.split(':'), [k1, k2] = k.split('.'); if (k2) a[key][k1] = Object.assign({}, a[key][k1], { [k2]: +v }); else a[key][k1] = +v; } }
    a.who = o ? o.id : null; a.mind = o && o.mind && !Q.has('nomind' + tm) ? o.mind : null; a.focusY = null; a.seenAt = null;
  });
  G.opp = opp; document.body.classList.toggle('freeplay', !!(sc && sc.free));
  setRealm(!!(opp && opp.realm && !sc));
  // noAI: a mission whose rival has sent everything out and has nobody thinking at home
  G.aiOn = mode === 'ai' && !opts.net && (!sc || (!!sc.opp && !sc.noAI)); G.slow = 1; tutorHide(true); document.body.classList.remove('slowmo', 'fastfwd', 'nudge'); document.body.classList.toggle('tutoring', !!(sc && (sc.coach || sc.mission || sc.drill))); hudMark([]);
  G.frozen = !!(sc && (sc.mission || sc.study)); G.aiCalm = 0; document.body.classList.toggle('studying', G.frozen); document.body.classList.toggle('puzzle', !!(sc && sc.mission)); G.hinted = false;
  G.scen = sc; G.scState = {};
  if (sc) { G.timeLeft = sc.time; G.markDone = sc.time; if (sc.ki) sc.ki.forEach((k, tm) => { G.sides[tm].ki = k; }); sc.setup(scenarioAPI()); computeTerritory();
    // (the board waits, so his opening words stay in view until the first touch)
    if (sc.mission || sc.study) {
      G.life.later(() => { if (!G.over) tutorSay(sc.intro || 'pz.' + sc.pz + '.intro', { sticky: true, intro: true, show: true }); }, 900);
    }
    if (sc.mission && (FAILS[sc.id] || 0) >= 2 && !(SCEN[sc.id] > 0)) G.hinted = true; // the marks are on the board from the start
    $('studyNote').textContent = t(sc.study || (sc.mission ? 'study.pz' : 'study.ls')); }
  if (!opts.replay) { // both counts open at the nine the kings stand on, in every game (a replay opens on its own board)
    if (!sc) computeTerritory();
    settleKings(); G.terr = [0, 0]; for (let c = 0; c < TN; c++) { const v = G.settled[c]; if (v >= 0) G.terr[v]++; } G.score = scoreNow();
  }
  mindStart();
  // (opening cues wait for a board with no menu over it)
  const stillPlaying = () => !G.over && !uiOpen();
  { const e = opts.net || sc ? null : mapForce || mapChoice; G.place = e && e.name ? mapName(e) : ''; }
  if (opp && !AUTOPLAY && !sc && !opts.replay) { // where and with whom: the season, the place, the rival's name, written across the board and gone
    const el = $('learnIntro'); $('liNo').textContent = [t('season.' + SEASON), G.place].filter(Boolean).join(' · '); $('liTitle').textContent = on(opp, 'name'); $('liTitle').style.color = ''; $('liGoal').textContent = on(opp, 'role'); $('liGoal').style.display = ''; $('liGoal').style.color = 'var(--ink2)';
    el.classList.remove('go', 'long'); void el.offsetWidth; el.classList.add('go');
  }
  if (opp && !AUTOPLAY) { loadOppVoice(opp); if (!sc && !opts.replay) G.life.later(() => { if (stillPlaying()) oppSays('hello'); }, 900); }
  if (!sc) G.life.later(() => { if (stillPlaying()) AU.say('battle-start'); }, 300); // a lesson opens with 박 훈장's own words instead
  if (!sc && !AUTOPLAY && G.senteWhy !== 'solo') G.life.later(() => { if (stillPlaying()) toast(t('sente.' + G.senteWhy, { team: TEAMS[G.sente].name, other: TEAMS[1 - G.sente].name }) + (KOMI && G.senteWhy !== 'solo' ? ' ' + t('sente.komi', { other: TEAMS[1 - G.sente].name, komi: KOMI }) : '')); }, 700);
  AU.playerTeam = mode === 'ai' && !AUTOPLAY ? 0 : -1; AU.fxQ.length = 0;
  for (let i = 0; i < 2; i++) refreshField(i);
  showScreen(null);
  AU.climax = false; AU.countdown = false;
  // building a new board can hold the screen for a moment (the first game on a map not seen before): taps made meanwhile
  // on the button that started it must not land on the board as a press (a press on the river showed its red no-seal
  // wash as a thick bar beside the bridge)
  G.readyAt = performance.now();
}
// 기신's realm: thick drifting mist over the board and quiet, open music
function setRealm(on) {
  terrainU.uMyst.value = on ? 1 : 0; AU.setMystic(on);
  if (!world) return;
  if (world.realm) { for (const m of world.realm) { world.group.remove(m); m.material.dispose(); } world.realm = null; }
  if (!on) return;
  const rnd = mulberry32(99); world.realm = [];
  // thick banks beyond the far edge and at the two ends of the board, and only a thin low veil over the field itself, so the
  // soldiers stay clear. The fog that makes the realm is the one painted on the ground, under the soldiers.
  for (let i = 0; i < 22; i++) {
    const veil = i >= 10, end = !veil && i % 3 === 2;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: MIST, transparent: true, depthWrite: false, opacity: veil ? 0.07 + rnd() * 0.06 : 0.3 + rnd() * 0.22, color: 0xf4f2ec }));
    if (veil) s.position.set((rnd() - 0.5) * 190, 1 + rnd() * 1.2, (rnd() - 0.5) * 80);
    else if (end) s.position.set((i % 2 ? 1 : -1) * (W / 20 + 6 + rnd() * 10), 1.6 + rnd() * 3, (rnd() - 0.5) * 80);
    else s.position.set((rnd() - 0.5) * 200, 2 + rnd() * 4, -H / 20 - 5 - rnd() * 12);
    s.scale.set(34 + rnd() * 30, 7 + rnd() * 5, 1); s.userData.v = (rnd() - 0.5) * 0.9; s.userData.end = end;
    world.realm.push(s); world.group.add(s);
  }
}
// the red edges of the last ten seconds belong to a running game: whichever way it ends or is left, on either device, they
// go with it (an online guest is told of the end and never counts it, and kept the red board into the next game)
function countdownOff() { if (G) G.cdLast = 0; $('vign').classList.remove('beat'); $('timer').classList.remove('cdn'); }
function clearGame() {
  resetPointers(); countdownOff();
  document.body.classList.remove('studying'); // no paused-board note outside a game
  if (terrainU.uMyst.value) setRealm(false);
  objMeshes.forEach((o) => { scene.remove(o); disposeGroup(o); }); objMeshes.length = 0;
  if (!G) return;
  for (const b of G.barracks) { scene.remove(b.mesh); if (b.stroke) scene.remove(b.stroke); }
  for (const h of G.holds.values()) { scene.remove(h.mesh); if (h.stroke) scene.remove(h.stroke); }
  for (const f of G.flags) scene.remove(f.mesh);
  for (const c of G.cmds) if (c) scene.remove(c.ring);
  atariPool.forEach((r) => { r.visible = false; });
  for (const R of capRings.splice(0)) { scene.remove(R.m); disposeGroup(R.m); } MARKS.userData.clear(); IMPACTS.userData.clear(); jolt = 0; $('finSeal').classList.remove('go');
  clearPickFx(); clearSel();
  tutorHide(true);
  G.life.end(); // its delayed voices, hints and scenes go with it
  G = null;
}
// ki the side earns each second: the base, its settled land, its banners (the same sum the clock adds)
// walled-in open ground (a house in the Go sense) pays more, up to one ki a second: a closed square of 64 soldiers used to earn
// less than four loose lines (without the cap, a rival walling a big field against the rim ran away with the first game)
// (on the other device of a net game, the 판주's own figure: the land enclosed and the flags are not all known here)
const kiRate = (sd) => NET.role === 'guest' && G.kiR ? G.kiR[sd.team] : CFG.kiRegen + (G.terr ? G.terr[sd.team] : 0) / CFG.kiTerr + Math.min(CFG.kiEnclMax, (G.enc ? G.enc[sd.team] : 0) / CFG.kiEncl) + sd.flagsN * CFG.kiFlag;
// 교대 (relief): when the army is full, a new seal is manned by soldiers who stand idle far behind the front, where our
// ground is held several times over. G.resv lists them in an order of leaving that never costs land (see buildReserve).
const RELIEF = Q.get('relief') !== '0';
const reliefN = (tm) => RELIEF && G.resv ? G.resv[tm].length : 0;
const capOf = (tm) => CFG.cap + reliefN(tm);
const used = (tm) => { let n = 0; for (const s of G.soldiers) if (s.team === tm) n++; for (const h of G.holds.values()) if (h.team === tm) n += h.count; return n + G.sides[tm].pending; };
const panOf = (x) => clamp((x / W) * 2 - 1, -0.9, 0.9);

// fields[team]: how team's soldiers reach the enemy king, avoiding enemy crowds
function refreshField(team) { const k = G.sides[1 - team].king; pathField(MAP, k.x, k.y, G.dens[1 - team], G.fields[team]); }
const denseRaw = new Float32Array(N), threatQ = new Int32Array(N); // scratch grids reused every pass
function rebuildDensity() {
  for (const tm of [0, 1]) {
    const raw = denseRaw, d = G.dens[tm]; raw.fill(0); d.fill(0);
    for (const s of G.soldiers) if (s.team === tm) raw[cellIndex(s.x, s.y)] += 1;
    for (let gy = 1; gy < GH - 1; gy++) for (let gx = 1; gx < GW - 1; gx++) { let a = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) a += raw[(gy + dy) * GW + gx + dx]; d[gy * GW + gx] = Math.min(6, a * 0.6); }
  }
}
function rebuildThreat() {
  for (const tm of [0, 1]) {
    const d = G.threat[tm]; d.fill(1e9); const q = threatQ; let h = 0, t = 0;
    for (const s of G.soldiers) if (s.team === tm) { const c = cellIndex(s.x, s.y); if (d[c] > 0) { d[c] = 0; q[t++] = c; } }
    while (h < t) { const c = q[h++], cx = c % GW, cy = (c / GW) | 0; for (let k4 = 0; k4 < 4; k4++) { const dx = NB4X[k4], dy = NB4Y[k4]; const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue; const n = ny * GW + nx; if (d[n] <= d[c] + 1) continue; d[n] = d[c] + 1; q[t++] = n; } }
  }
}

// ===================================================================== placement: seals, lines, finger command
let whySaid = { w: '', t: 0 };
// (in a lesson 박 훈장 may have just said why himself: then the toast would only repeat him over his words)
// (nor when the step asked for this very gesture to show that it is refused: his next words explain it)
function sayWhy(w) { const now = performance.now(); if (G && (now - (G.whySpoke || -1e9) < 300 || now - (G.askedDeny || -1e9) < 6000 || (G.scen && G.scen.refused && G.scen.refused(G.scState)))) return; if (w === whySaid.w && now - whySaid.t < 5000) return; whySaid = { w, t: now }; toast(w); }
function beginHold(id, team, x, y) {
  // If a new down replaces a lost up, close its old wire ID before reuse.
  if (NET.role === 'guest' && G.holds.get(id)?.team === team) cancelHold(id);
  const sd = G.sides[team];
  // a press during the short pause after a seal is kept: the new seal starts filling once the pause is over
  const why = placeWhy(team, x, y);
  const mine = team === ME || G.mode === '2p';
  if (why) { if (mine) { showDeny(team, x, y, 'place'); AU.deny(); sayWhy(why); } return; }
  if (capOf(team) - used(team) <= 0) { if (mine) { showDeny(team, x, y, 'cap'); toast(t('cap')); AU.deny(); } return; }
  const mult = kiMult(team, x, y);
  if (sd.ki < CFG.kiCost * mult) { if (mine) { showDeny(team, x, y, 'ki'); toast(t('noki')); AU.deny(); } return; }
  const mesh = sealMesh(team); mesh.position.set(toX(x), groundY(x, y) + 0.15, toZ(y)); scene.add(mesh);
  // screen pixels per world unit here: gestures are judged by how far the finger moved on the glass, whatever the zoom
  const s0 = scr(x, y);
  G.holds.set(id, { team, x, y, count: 0, mesh, path: [[x, y]], line: false, len: 0, stroke: null, t: 0, mult, sealStart: G.time + sd.cool, at0: performance.now(), sx: s0[0], sy: s0[1] });
  if (mult > 1 && mine) G.holds.get(id).farNote = true; // said once the press is a seal in the making, not the first tap of two
  if (NET.role === 'guest' && team === ME) {
    // Pointer IDs can be reused before the previous press's snapshots arrive.
    // Keep the local pointer key, but identify each press separately on the wire.
    const wire = NET.pressSeq = (NET.pressSeq || 0) + 1;
    G.holds.get(id).wire = wire;
    netSend({ t: 'hb', id: wire, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
  }
}
// drawing a line. The stroke always follows the hand (up to the longest line there is); soldiers stand only on the part
// the current count reaches, and the rest of the stroke is drawn faint until more soldiers arrive. A lazy brush that
// trails the finger by a few units steadies the jitter, and the stroke is laid down in small even steps so fast curves
// stay curves instead of long straight chords.
const BRUSH_LAG = 5, BRUSH_STEP = 8, LINE_MAX = 460;
const LINE_START_PX = 24, LINE_MIN_PX = 40, FLICK_MAX_PX = 110, FLICK_MAX_MS = 260;
function moveHold(id, x, y) {
  const h = G.holds.get(id); if (!h) return;
  // a resting finger drifts a little: only a clear move (about 4 mm on the glass) turns a seal into a stroke
  const sp = scr(x, y), px = Math.hypot(sp[0] - h.sx, sp[1] - h.sy); h.far = Math.max(h.far || 0, px);
  if (!h.moveAt && px > 6) h.moveAt = performance.now(); // when the finger really started to move (a drift starts early)
  if (!h.line && px > LINE_START_PX) { h.line = true; h.lineAt = performance.now(); h.brush = [h.x, h.y]; buzz(h.team, 8); }
  if (!h.line || h.cut) return;
  h.fx = x; h.fy = y; // where the finger is now, so the line can end right under it when lifted
  const [bx, by] = h.brush, d = dist(x, y, bx, by); if (d <= BRUSH_LAG) return;
  const nx = x - (x - bx) / d * BRUSH_LAG, ny = y - (y - by) / d * BRUSH_LAG; h.brush = [nx, ny];
  let last = h.path[h.path.length - 1], grew = false;
  while (h.len < LINE_MAX) {
    const L = dist(nx, ny, last[0], last[1]); if (L < BRUSH_STEP) break;
    const px = last[0] + (nx - last[0]) / L * BRUSH_STEP, py = last[1] + (ny - last[1]) / L * BRUSH_STEP;
    // a line ends where it first meets ground it cannot stand on (a river, a mountain, the enemy's land): it never jumps across
    // one bad sample (a speck of rock at the edge of a stroke) is stepped over; ground that stays blocked for two steps ends the line
    if (!lineOK(h.team, (last[0] + px) / 2, (last[1] + py) / 2) || !lineOK(h.team, px, py)) {
      if ((h.bad = (h.bad || 0) + 1) >= 2) { h.cut = true; showDeny(h.team, x, y, 'place'); AU.deny(); buzz(h.team, [10, 40, 10]); break; }
      last = [px, py]; h.skip = last; continue;
    }
    h.bad = 0; h.path.push([px, py]); h.len += BRUSH_STEP; last = [px, py]; grew = true;
  }
  if (!grew) return;
  fillLine(h); restroke(h);
  AU.swish(panOf(x));
  // on the other device of a net game the stroke goes to the 판주 as it is drawn, so the line there takes soldiers at the same
  // pace as one drawn on the 판주's own device (and as the count shown here)
  if (NET.role === 'guest' && h.team === ME) {
    const sent = h.sent || 1, slots = Math.ceil(h.len / CFG.lineGap);
    // A new slot must reach the host before the next beat. Batching it together
    // with later points can cost a soldier even on a link with zero latency.
    if (slots > (h.sentSlots || 0) || h.path.length - sent >= 3 || performance.now() - (h.sentAt || 0) > 90) {
      netSend({ t: 'hp', id: h.wire, p: h.path.slice(sent).map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]) });
      h.sent = h.path.length; h.sentAt = performance.now(); h.sentSlots = slots;
    }
  }
}
// a line being drawn takes soldiers as fast as the brush moves, so the ink stays solid under the finger: what limits a
// line is ki, the army cap and the short pause after a seal, not how quickly the hand moves
// why a seal or line stops growing (the army is full, or ki ran out): shown beside its count, with the bar that limits it
// flashing once, so a line that covers only its first stretch is understood rather than taken for a fault
function holdLimit(h, short) {
  const sd = G.sides[h.team], lim = !short ? '' : used(h.team) + ([...G.holds.values()].includes(h) ? 0 : h.count) >= capOf(h.team) ? 'cap' : sd.ki < CFG.kiCost * (h.mult || 1) ? 'ki' : '';
  if (lim && lim !== h.lim && (h.team === 0 || G.mode === '2p')) { const sx = h.team ? 'R' : 'L', el = lim === 'ki' ? $('ki' + sx).parentElement : $('meta' + sx); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  h.lim = lim;
}
function fillLine(h) {
  const sd = G.sides[h.team]; if (sd.cool > 0) return;
  const cost = CFG.kiCost * (h.mult || 1), need = Math.min(CFG.maxBatch, Math.ceil(h.len / CFG.lineGap) + 1); let got = 0;
  // the army counts this hold's soldiers too, also on the release, when it has already left G.holds
  const mine = () => used(h.team) + ([...G.holds.values()].includes(h) ? 0 : h.count);
  while (h.count < need && mine() < capOf(h.team) && sd.ki >= cost) { h.count++; sd.ki -= cost; got++; }
  if (got) AU.holdNote(h.count, h.team, panOf(h.x));
  holdLimit(h, h.count < need);
}
// the stroke of a line being drawn, with its reach (how far the soldiers held so far will go) shown on it
function restroke(h) {
  if (!h.smat) h.smat = strokeMat(h.team);
  if (h.stroke) { scene.remove(h.stroke); h.stroke.geometry.dispose(); }
  h.stroke = strokeMesh(h.team, h.path, 1.6, h.smat); scene.add(h.stroke);
  coverStroke(h);
}
function coverStroke(h) { if (h.smat) h.smat.uniforms.cover.value = Math.max(30, h.count * CFG.lineGap) / 10; }
// a light tap of the phone's motor at the moments a hand should feel: a line begins, it is set down, it hits a wall
function buzz(team, pattern) { if (!OPTS.vib) return; if (team !== 0 && G.mode !== '2p') return; if (lastPointer !== 'touch' || !navigator.vibrate) return; try { navigator.vibrate(pattern); } catch (_) { /* ignore */ } }
function returnKi(sides, h) {
  const sd = sides[h.team];
  sd.ki = Math.min(CFG.kiMax, sd.ki + h.count * CFG.kiCost * (h.mult || 1));
}
function refundHold(h) {
  returnKi(G.sides, h);
  h.count = 0;
}
function cancelHold(id) {
  const h = G.holds.get(id);
  if (!h || h.ghost) return;
  refundHold(h);
  endHold(id, false, true);
}
// Music beats drive the preview, but two equal online presses can straddle
// different beats. Settle the last partial beat by duration on the host.
// Never make up ticks missed for lack of ki or space, or trust a client clock
// beyond the simulated time (plus one frame at 20 Hz).
function settleSeal(h, heldMs) {
  const sd = G.sides[h.team];
  if (sd.cool > 0 || h.interrupted) return;
  const elapsed = Math.max(0, G.time - h.sealStart);
  const seconds = Math.min(heldMs / 1000, elapsed + 0.05);
  const ticks = Math.min(h.t + 1, Math.round(seconds / SIXTEENTH));
  const troops = n => n + Math.max(0, n - 8);
  const cost = CFG.kiCost * (h.mult || 1);
  const excess = h.count - troops(ticks);
  if (excess > 0) {
    h.count -= excess;
    sd.ki = Math.min(CFG.kiMax, sd.ki + excess * cost);
  } else if (ticks > h.t) {
    // The hold is still in G.holds, so used() already counts it.
    const extra = Math.min(troops(ticks) - troops(h.t), CFG.maxBatch - h.count,
      capOf(h.team) - used(h.team), Math.floor(sd.ki / cost));
    if (extra > 0) { h.count += extra; sd.ki -= extra * cost; }
  }
}
function endHold(id, light, quiet, duration) {
  const h = G.holds.get(id); if (!h) return;
  const guest = NET.role === 'guest' && h.team === ME;
  // Use the finger's elapsed time on both devices, independent of frame stalls and transport delay.
  const heldMs = Math.max(0, Math.floor(Number.isFinite(duration) ? duration : performance.now() - h.at0));
  if (!quiet && NET.role === 'host' && !h.line && heldMs >= TAP_MS) settleSeal(h, heldMs);
  G.holds.delete(id);
  if (G.mode !== '2p' && !h.line && heldMs < TAP_MS && (h.count <= 3 || NET.role === 'host')) refundHold(h);
  // The guest's last snapshot may still show a cooldown or a full army.
  // Finish the path even with an empty preview. Only the host settles its cost.
  if (h.count <= 0 && !(guest && h.line && !quiet)) {
    if (guest) netSend(quiet ? { t: 'hc', id: h.wire } : { t: 'he', id: h.wire, ms: heldMs });
    scene.remove(h.mesh); h.mesh.material.dispose(); if (h.stroke) scene.remove(h.stroke);
    // a quick tap that gathered nobody: say once or twice that a seal needs the finger to stay down
    if (h.team === ME && G.mode !== '2p' && performance.now() - h.at0 < 350 && !h.line && !quiet) { const seq = tapSeq; G.life.later(() => { if (tapSeq === seq) { const w = t(isPC() ? 'hint.tap.pc' : 'hint.tap'); if (G.scen && G.scen.drill) sayWhy(w); else hintOnce('tap', w, 2); learn('press', 0); } // (in a drill every time: nothing else tells a newcomer why his tap did nothing)
    }, 420); }
    return;
  }
  // what the hand did, read on the glass: how far the finger went from where it pressed, and how quickly
  const far = h.far || 0, moveMs = h.line ? performance.now() - (h.moveAt || h.lineAt) : 0;
  // a flick (pale seal): the finger shot off a short way at once. Fast enough, short enough, soon enough; a long fast
  // swipe is a line, a slow drift is not a flick, and with a mouse the right button decides (h.pale)
  const flick = h.line && far <= FLICK_MAX_PX && moveMs <= FLICK_MAX_MS && (light || far / Math.max(1, moveMs) >= 0.2);
  // the pale seal is no longer a player's: a flick (or the right button) makes the same seal as a still lift, so a finger
  // slipping as it lifts never turns a seal into a squad. Its place in the hand is taken by the attack-move of a picked
  // band (two taps on the spot it should go to). Rivals still send squads of their own (placePoint with 'free')
  const flickLine = (lastPointer === 'touch' ? flick : !!h.pale) && h.line && far <= FLICK_MAX_PX;
  light = false;
  // a stroke too short to be a line (the finger only slid a little) is the seal the hand was making
  if (h.line && !flickLine && far < LINE_MIN_PX) h.line = false;
  // the brush trails the finger a little while drawing; on lifting, the line is carried on to where the finger was
  if (h.line && !h.cut && !flickLine && h.fx != null) {
    let last = h.path[h.path.length - 1], n = 0;
    for (let L = dist(h.fx, h.fy, last[0], last[1]); L > 3 && h.len < LINE_MAX && n < 6; L = dist(h.fx, h.fy, last[0], last[1]), n++) {
      const st = Math.min(BRUSH_STEP, L), px = last[0] + (h.fx - last[0]) / L * st, py = last[1] + (h.fy - last[1]) / L * st;
      if (!lineOK(h.team, px, py)) break;
      h.path.push([px, py]); h.len += st; last = [px, py];
    }
    if (n) { fillLine(h); restroke(h); }
  }
  if (guest) {
    const line = h.line && h.path.length >= 3 && !flickLine, F = h.path[0], E = h.path[h.path.length - 1];
    if (line && h.len > 90 && dist(F[0], F[1], E[0], E[1]) < 36) h.path.push([F[0], F[1]]);
    netSend(line ? { t: 'he', id: h.wire, ms: heldMs, line: 1, path: h.path.map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]) } : { t: 'he', id: h.wire, ms: heldMs });
    scene.remove(h.mesh); h.mesh.material.dispose(); if (h.stroke) scene.remove(h.stroke); return;
  }
  { const over = used(h.team) + h.count - capOf(h.team); if (over > 0) { h.count -= over; G.sides[h.team].ki = Math.min(CFG.kiMax, G.sides[h.team].ki + over * CFG.kiCost * (h.mult || 1)); } }
  if (h.count <= 0) { scene.remove(h.mesh); h.mesh.material.dispose(); if (h.stroke) scene.remove(h.stroke); return; }
  if (h.team === ME && h.lim) lessonWhy(h.lim === 'cap' ? 'cap' : h.line ? 'lineki' : 'short');
  if (h.line && h.path.length >= 3 && !flickLine) {
    // a circle drawn by hand rarely meets itself exactly: a long stroke that ends near its start is closed for the player
    const F = h.path[0], E = h.path[h.path.length - 1];
    if (h.len > 90 && dist(F[0], F[1], E[0], E[1]) < 36 && lineOK(h.team, (F[0] + E[0]) / 2, (F[1] + E[1]) / 2)) { h.path.push([F[0], F[1]]); restroke(h); }
    scene.remove(h.mesh); h.mesh.material.dispose(); const L = h.path[h.path.length - 1]; if (h.smat) h.smat.uniforms.cover.value = 1e6; placeLine(h.team, smoothPath(h.path), h.count, false, h.stroke); buzz(h.team, 15); if (h.team === ME) { G.stats.line++; learn('path'); praiseAt('line', L[0], L[1]); } return; }
  if (h.stroke) scene.remove(h.stroke);
  const U = h.mesh.material.uniforms;
  if (light) { U.alpha.value = 0.42; U.col.value.lerp(new THREE.Color(0xf4efe4), 0.35); AU.swish(panOf(h.x)); }
  else U.col.value.multiplyScalar(0.8);
  placePoint(h.team, h.x, h.y, h.count, false, h.mesh, light ? 'free' : 'hold');
  if (h.team === ME) { G.stats[light ? 'pale' : 'dark']++; learn(light ? 'flick' : 'press'); praiseAt(light ? 'pale' : 'dark', h.x, h.y); }
  if (h.team === ME || G.mode === '2p') {
    if (light) hintOnce('pale', t(isPC() ? 'hint.pale.pc' : 'hint.pale'));
    else hintOnce('dark', t(isPC() ? 'hint.dark.pc' : 'hint.dark'), 2);
  }
}
// one pass of corner cutting (Chaikin): a hand-drawn polyline becomes a brush curve, ends kept where they were
function smoothPath(p) {
  if (p.length < 3) return p.slice();
  const o = [p[0]];
  for (let i = 0; i < p.length - 1; i++) { const [ax, ay] = p[i], [bx, by] = p[i + 1]; if (i > 0) o.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25]); if (i < p.length - 2) o.push([ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]); }
  o.push(p[p.length - 1]); return o;
}
function strokeMesh(tm, path, width, mat) {
  path = smoothPath(path);
  const pts = path.map(([x, y]) => new THREE.Vector3(toX(x), groundY(x, y) + 0.18, toZ(y)));
  const n = pts.length, P = new Float32Array(n * 2 * 3), UV = new Float32Array(n * 2 * 2), idx = [];
  let along = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
    if (i) along += pts[i].distanceTo(pts[i - 1]);
    const w = width * (0.55 + 0.45 * Math.sin(Math.PI * i / Math.max(1, n - 1)));
    P.set([pts[i].x + nx * w, pts[i].y, pts[i].z + nz * w, pts[i].x - nx * w, pts[i].y, pts[i].z - nz * w], i * 6);
    UV.set([along, 1, along, -1], i * 4);
    if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aUV', new THREE.BufferAttribute(UV, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, mat || strokeMat(tm)); m.renderOrder = 3; return m;
}
function spend(tm, count, paid, mult) { if (paid) return true; const c = count * CFG.kiCost * (mult || 1); if (G.sides[tm].ki < c) return false; G.sides[tm].ki -= c; return true; }
function placePoint(team, x, y, count, aiPays, mesh, how) {
  const sd = G.sides[team];
  // the army cap holds for every hand: a computer's order is trimmed to the room that is left (a player's hold never grows past it)
  if (aiPays) { count = Math.min(count, capOf(team) - used(team)); if (count <= 0 || !spend(team, count, false, kiMult(team, x, y))) return false; }
  if (!mesh) { mesh = sealMesh(team); mesh.position.set(toX(x), groundY(x, y) + 0.15, toZ(y)); scene.add(mesh); }
  // a player's seal: dark (released still) holds the spot, pale (flicked off) lets the soldiers judge for themselves
  const mode = how || (dist(x, y, sd.king.x, sd.king.y) < 200 ? 'guard' : 'charge');
  const sq = mode === 'free' ? newSquad(team, x, y) : null; if (sq) sq.pending = count;
  G.barracks.push({ team, x, y, queue: count, total: count, t: 0, mode, fade: 0, mesh, sq: sq ? sq.id : 0 });
  sd.pending += count; sd.cool = CFG.cooldown;
  AU.stamp(team, count >= 20, panOf(x), sideOf(x, y) !== team);
  splash(x, y, TEAMS[team].col, 10 + count / 2, 3, 1);
  return true;
}
// where the soldiers of a drawn line will stand: evenly along the stroke, at most lineGap apart (a long stroke with
// few soldiers is cut short), in two rows when crowded. The preview while drawing uses the same plan.
function lineAnchors(path, count) {
  let segs = []; let L = 0; for (let i = 1; i < path.length; i++) { const l = dist(path[i][0], path[i][1], path[i - 1][0], path[i - 1][1]); segs.push(l); L += l; }
  const maxL = Math.max(30, count * CFG.lineGap); let cut = false;
  if (L > maxL) {
    const np = [path[0]]; let acc = 0;
    for (let i = 1; i < path.length; i++) { const l = segs[i - 1]; if (acc + l >= maxL) { const u = (maxL - acc) / l; np.push([path[i - 1][0] + (path[i][0] - path[i - 1][0]) * u, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * u]); break; } acc += l; np.push(path[i]); }
    path = np; cut = true; segs = []; L = 0; for (let i = 1; i < path.length; i++) { const l = dist(path[i][0], path[i][1], path[i - 1][0], path[i - 1][1]); segs.push(l); L += l; }
  }
  // Only the corners of a stroke are checked when it is made, and a computer's corners can be far apart, so what lies between
  // them may be water, a mountain or stony ground. The soldiers stand along the open stretches only: a place along the line is
  // measured over those, and when all of it is open this changes nothing.
  const along = (s) => { let i = 0; while (i < segs.length - 1 && s > segs[i]) { s -= segs[i]; i++; } const u = clamp(s / (segs[i] || 1), 0, 1), a = path[i], b = path[i + 1] || path[i]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; };
  const open = []; let Lo = 0;
  { const n = Math.max(1, Math.ceil(L / 4)), st = L / n; for (let i = 0; i < n; i++) if (lineGround(...along((i + 0.5) * st))) { const q = open[open.length - 1]; if (q && Math.abs(q[1] - i * st) < 1e-6) q[1] = (i + 1) * st; else open.push([i * st, (i + 1) * st]); Lo += st; } }
  const whole = open.length === 1 && Lo > L - 1e-6, onOpen = (s) => { for (const [f, t] of open) { if (s <= t - f) return f + s; s -= t - f; } return open[open.length - 1][1]; };
  if (whole || !open.length) Lo = L;
  const rows = Math.max(1, Math.ceil(count * 9.5 / Math.max(Lo, 1))), perRow = Math.ceil(count / rows), anchors = [];
  const at = (s) => { if (!whole && open.length) s = onOpen(s); let i = 0; while (i < segs.length - 1 && s > segs[i]) { s -= segs[i]; i++; } const u = clamp(s / (segs[i] || 1), 0, 1), a = path[i], b = path[i + 1] || path[i]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [a[0] + dx * u, a[1] + dy * u, -dy / l, dx / l]; };
  for (let r = 0; r < rows && anchors.length < count; r++) for (let k = 0; k < perRow && anchors.length < count; k++) {
    const [x, y, nx, ny] = at((k + 0.5) / perRow * Lo), off = (r - (rows - 1) / 2) * 10;
    const ax = x + nx * off, ay = y + ny * off; anchors.push(lineGround(ax, ay) ? [ax, ay] : lineGround(x, y) ? [x, y] : nearWalk(x, y, path[0][0], path[0][1]) || path[0]);
  }
  return { anchors, path, cut };
}
function placeLine(team, path, count, aiPays, stroke) {
  const sd = G.sides[team];
  if (aiPays) { count = Math.min(count, capOf(team) - used(team)); if (count <= 0 || !spend(team, count, false, kiMult(team, path[0][0], path[0][1]))) return false; }
  const plan = lineAnchors(path, count), anchors = plan.anchors;
  if (plan.cut) { path = plan.path; if (stroke) { scene.remove(stroke); stroke.geometry.dispose(); stroke = null; } }
  if (!stroke) { stroke = strokeMesh(team, path, 1.6); scene.add(stroke); }
  const mid = path[path.length >> 1], mesh = new THREE.Group();
  G.barracks.push({ team, x: mid[0], y: mid[1], queue: anchors.length, total: anchors.length, t: 0, mode: 'hold', fade: 0, mesh, stroke, anchors, path });
  sd.pending += anchors.length; sd.cool = CFG.cooldown;
  AU.stamp(team, anchors.length >= 20, panOf(mid[0]), sideOf(mid[0], mid[1]) !== team);
  return true;
}
function beginCmd(team, x, y, ai, full, reach) {
  if (G.cmds[team]) endCmd(team);
  const r = reach || (ai ? CFG.cmdR : CMD_R_HAND), ring = ensoMesh(TEAMS[team].dark, 0.03); ring.scale.setScalar(r / 10 * 2.2 * (ai ? 1 : 0.25)); scene.add(ring);
  // the small mark at the finger: a child of the ring, so its scale is set against the ring's (it used to inherit it and grew huge)
  const dot = ensoMesh(TEAMS[team].col, 0.12); dot.scale.setScalar(2.8 / ring.scale.x); ring.add(dot); dot.rotation.x = 0; dot.position.z = 0.001;
  G.cmds[team] = { x, y, x0: x, y0: y, ring, dot, r, grow: ai ? 1 : 0.25, ai: !!ai, full: !!full, life: ai ? 2.8 : 1e9, recruitT: 0, n: 0 };
  if (ai) { ring.scale.multiplyScalar(0.6); dot.scale.setScalar(2.8 / ring.scale.x); }
  AU.cmd(team, panOf(x));
}
// the nearest dry ground to a spot (a moved band asked to stand in the river stands on its bank)
// the nearest ground a soldier can stand on; given a reference point (the band's centre), only ground on the same side
// of the river as it, so a place that fell in the water is not moved to the far bank
function nearWalk(x, y, rx, ry) {
  const side = rx === undefined || !walkable(rx, ry) ? -1 : sideOf(rx, ry), ok = (px, py) => walkable(px, py) && (side < 0 || sideOf(px, py) === side);
  if (ok(x, y)) return [x, y];
  for (let r = 10; r <= 90; r += 10) for (let a = 0; a < 16; a++) { const px = x + Math.cos(a / 16 * 6.283) * r, py = y + Math.sin(a / 16 * 6.283) * r; if (ok(px, py)) return [px, py]; }
  return side >= 0 ? nearWalk(x, y) : null;
}
// a path field to where a band was sent (round by a bridge or the ford, round mountains), shared by its soldiers; the last
// few are kept so bands sent to the same place do not build it again
function moveField(x, y) {
  const C = G.moveFields || (G.moveFields = []);
  for (const f of C) if (dist(f.x, f.y, x, y) < 30) return f;
  if (C.length >= 4) C.shift();
  const f = { x, y, field: pathField(MAP, x, y, null, new Float32Array(N)) };
  C.push(f); return f;
}
// a soldier walking to (tx, ty) as part of a band sent to the field's spot: straight when the way is open and on the same
// side of the river, otherwise along the field (and the old feel-the-way step when there is no field)
function marchDir(s, tx, ty, mf) {
  const d = dist(s.x, s.y, tx, ty);
  if (d < 1e-3) return [0, 0];
  const same = sideOf(s.x, s.y) === sideOf(tx, ty);
  if (same && (d < 40 || walkable(s.x + (tx - s.x) / d * 18, s.y + (ty - s.y) / d * 18))) return null; // straight: the caller walks there
  if (mf && dist(s.x, s.y, mf.x, mf.y) > 24) return flowDir(mf.field, s.x, s.y);
  return flowDirTo(s, tx, ty);
}
function endCmd(team, stop = false) {
  const c = G.cmds[team]; if (!c) return;
  const mf = c.move && !stop ? moveField(c.x, c.y) : null;
  for (const s of G.soldiers) if (s.team === team && s.mode === 'cmd') { s.mode = 'hold'; if (stop) { s.ax = s.x; s.ay = s.y; s.march = false; s.mf = null; continue; } const ax = c.x + s.cox, ay = c.y + s.coy; [s.ax, s.ay] = nearWalk(ax, ay, c.x, c.y) || [s.x, s.y]; s.mf = mf; }
  clearCmd(team);
}
// All command exits retire their input owner, including replacements and
// charges. A normal lift has already captured its own press before endCmd.
function clearCmd(team) {
  const c = G.cmds[team];
  if (c) { scene.remove(c.ring); disposeGroup(c.ring); G.cmds[team] = null; }
  for (const f of fingers.values()) if (f.cmd === team) {
    f.cmd = undefined; f.press = null; f.trail = [];
  }
}

// the computer's charge: its soldiers near the spot become one squad sworn to the king, closing in from several sides
function chargeOrder(team, x, y, reach) {
  let n = 0, sx = 0, sy = 0; const pick = [];
  for (const s of G.soldiers) if (s.team === team && s.mode !== 'guard' && s.mode !== 'charge' && dist(s.x, s.y, x, y) < (reach || CFG.cmdR)) { pick.push(s); sx += s.x; sy += s.y; n++; }
  if (n) {
    const sq = newSquad(team, sx / n, sy / n); sq.force = 'king';
    for (const s of pick) { s.mode = 'free'; s.sq = sq.id; s.k = sq.k++; s.flash = 0.35; }
  }
  clearCmd(team);
  if (n) { AU.charge(team, panOf(x)); splash(x, y, TEAMS[team].col, 16, 4, 1.2); if (team === 0 || G.mode === '2p') { toast(t('charge', { n })); G.chargeFx = { team, x: sx / n, y: sy / n, t0: performance.now() }; } }
  return n;
}

// ===================================================================== computer opponent
// three playing styles so that different plans meet: territory first, raids on the king, or a mix
const STYLES = {
  balanced: { name: '균형형', line: 1.1, charge: 0.5, chargeMin: 45, cmd: 1, dtapMin: 120, guard: 16, invade: 0.25, deep: 0.3, home: 0.8, reserve: 18, adapt: true },
  builder: { name: '집 위주', line: 1.5, charge: 0.12, chargeMin: 90, cmd: 0.8, dtapMin: 220, guard: 18, invade: 0.15, deep: 0, home: 1, reserve: 12 },
  // 익히기 practice opponent: builds slowly on its own back ground, never attacks, invades, commands or rushes to defend
  tutor: { name: '연습 상대', line: 1.3, charge: 0, chargeMin: 999, cmd: 99, dtapMin: 999, guard: 0, invade: 0, deep: 0, home: 0, reserve: 0, passive: true, backline: true },
  raider: { name: '공격 위주', line: 0.65, charge: 0.9, chargeMin: 30, cmd: 1.4, dtapMin: 50, guard: 8, invade: 0.3, deep: 0.7, home: 0 }
};
// five levels: how fast the computer thinks, how widely it looks, how surely it defends, which tactics it uses
const LEVELS = [null,
  // 입문: slow, never double-taps, barely defends; keeps every guard it ever sets and lets its squads hang about the king
  // (초급 and up: release / stale, see aiThink and the squads' king plan)
  { name: '입문', think: [3.0, 5.0], sample: 0.4, react: 0.45, watch: 220, keep: 0, dtap: false, cmd: false, invade: 0, deep: 0, charge: 0.35, guard: 0.7, tactics: false, batch: 0.5 },
  // 초급: eager to attack but careless at home
  { name: '초급', release: true, stale: true, think: [1.8, 3.0], sample: 0.5, react: 0.65, watch: 260, keep: 6, dtap: true, cmd: true, invade: 0.8, deep: 0.8, charge: 0.9, guard: 0.85, tactics: false, batch: 0.7 },
  // 중급 and up: measured attacks, ki kept back for the king, quicker reading
  { name: '중급', release: true, stale: true, squads: true, think: [1.0, 1.8], sample: 1, react: 0.9, watch: 320, keep: 14, dtap: true, cmd: true, invade: 0.5, deep: 0.3, charge: 0.7, guard: 1, tactics: false, batch: 1 },
  { name: '상급', release: true, stale: true, squads: true, think: [0.5, 1.1], sample: 1.6, react: 1, watch: 350, keep: 18, dtap: true, cmd: true, invade: 0.55, deep: 0.35, charge: 0.75, guard: 1.1, tactics: true, batch: 1, eager: true },
  { name: '고수', release: true, stale: true, squads: true, think: [0.3, 0.65], sample: 2.2, react: 1, watch: 380, keep: 20, dtap: true, cmd: true, invade: 0.6, deep: 0.4, charge: 0.8, guard: 1.15, tactics: true, batch: 1, eager: true, adapt: true }
];
// a small knot of soldiers that holds a spot and fights whatever comes near (a short closed stroke)
function placeKnot(tm, x, y, n) { const pts = []; for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI * 2; pts.push([x + Math.cos(a) * 14, y + Math.sin(a) * 14]); } return placeLine(tm, pts, n, true); }
function findSpot(tm, x, y, spread, test) { for (let i = 0; i < 60; i++) { const k = 1 + i / 10, px = x + (Math.random() - 0.5) * spread * k, py = y + (Math.random() - 0.5) * spread * k; if ((test || canPlace)(tm, px, py)) return { x: px, y: py }; } return null; }
function aiThink(tm, dt) {
  const sd = G.sides[tm], st = G.ai[tm], c = G.cmds[tm];
  st.t += dt; st.cmdT -= dt;
  if (c && c.ai) { c.life -= dt; if (c.life <= 0) endCmd(tm); }
  if (st.t < st.next) return;
  const lv = st.lv || LEVELS[3];
  const did = (k) => { st.acts = st.acts || {}; st.acts[k] = (st.acts[k] || 0) + 1; return true; };
  st.t = 0; st.next = lv.think[0] + Math.random() * (lv.think[1] - lv.think[0]);
  if (G.aiCalm && tm === 1) st.next *= G.aiCalm >= 2 ? 4 : 1.5; // the first lesson: a slow, quiet rival in the opening, then a slower one
  // a band put down for a piece of the rival's land (bandCand) is sent at it once its soldiers are all out: one order
  if (st.bands && !c) for (const r of st.bands) {
    if (r.sent || G.time < r.at + r.n * 0.16 + 0.4) continue;
    r.sent = true; const reach = 10 * Math.sqrt(r.n + 0.5) + 8, band = G.soldiers.filter((s) => s.team === tm && s.id > r.last && s.mode === 'hold' && !s.line && dist(s.ax, s.ay, r.x, r.y) < reach);
    if (!band.length) continue;
    let cx = 0, cy = 0; for (const s of band) { cx += s.x; cy += s.y; } cx /= band.length; cy /= band.length;
    beginCmd(tm, r.tx, r.ty, false, false, MOVE_R); const o = G.cmds[tm]; o.move = true; o.ring.visible = false;
    for (const s of band) { s.mode = 'cmd'; s.cox = s.x - cx; s.coy = s.y - cy; }
    endCmd(tm); for (const s of band) { s.atk = true; s.march = true; }
    did('band-go'); return;
  }
  if (st.bands && st.bands.length > 12) st.bands.splice(0, st.bands.length - 12);
  if (sd.cool > 0) return;
  const tries = (n) => Math.max(4, Math.round(n * lv.sample));
  const left = capOf(tm) - used(tm), canN = Math.min(Math.floor(sd.ki / CFG.kiCost), left, CFG.maxBatch);
  const K = sd.king, foes = [], mine = [];
  for (const s of G.soldiers) (s.team === tm ? mine : foes).push(s);
  // 1. the king comes first
  const near = foes.filter((s) => dist(s.x, s.y, K.x, K.y) < lv.watch);
  // a careful player keeps some ki back while enemies are on the way to the king
  const threat = lv.keep && foes.some((s) => s.mode === 'charge' && dist(s.x, s.y, K.x, K.y) < lv.watch * (lv.flex ? 1 : 1.8));
  const guards = mine.filter((s) => s.mode === 'guard').length + G.barracks.filter((b) => b.team === tm && b.mode === 'guard').reduce((a, b) => a + b.queue, 0);
  // a guard is kept only while the king needs it: after a quiet spell (fewer than three enemies near the king for 8 s) the guards
  // beyond the standing few go back to ordinary soldiers holding where they stand, farthest first, so they can be relieved when
  // the army is full or gathered for a move. Before this a guard stayed for the rest of the game, and a squad hanging about
  // the king could tie up nearly half the army.
  if (near.length >= 3) st.threatAt = G.time;
  if (lv.release && G.time - (st.threatAt || 0) > 8) {
    const gs = mine.filter((s) => s.mode === 'guard'), base = Math.round((st.sty.guard || 0) * (lv.guard || 1));
    if (gs.length > base) {
      gs.sort((p, q) => dist(q.x, q.y, K.x, K.y) - dist(p.x, p.y, K.x, K.y));
      for (let i = 0; i < Math.min(12, gs.length - base); i++) { const s = gs[i]; s.mode = 'hold'; s.ax = s.x; s.ay = s.y; s.march = false; s.autoGuard = false; }
      did('release');
    }
  }
  const seen = mindNotice(tm, near); // a rival that looks at one area at a time sees a threat elsewhere late
  // a flexible player (국수) weighs the danger instead of counting heads: those at the king's side count in full, those still
  // on the way for a third, and every soldier of his own already there, guard or not, is taken off. Only what is missing is sent,
  // so the rest of his ki goes on the board
  if (lv.flex) {
    let at = 0, own = 0; for (const s of near) if (dist(s.x, s.y, K.x, K.y) < 230) at++; for (const s of mine) if (dist(s.x, s.y, K.x, K.y) < 210) own++;
    for (const b of G.barracks) if (b.team === tm && b.mode === 'guard') own += b.queue;
    let need = Math.ceil(at * 1.25 + (near.length - at) * 0.35 - own), few = 4;
    // a player who spreads thin has nobody standing by, so once three or more come close he meets them with what it takes
    // to win (1.4 to 1 and three over, those still on the way a third), and does so from three soldiers' worth of ki. Only
    // then: with no attack on, nothing is kept at the king beyond the standing few
    if (lv.spread && lv.spread.guard) {
      let close = 0, by = 0; for (const s of near) if (dist(s.x, s.y, K.x, K.y) < 260) close++; for (const s of mine) if (dist(s.x, s.y, K.x, K.y) < 200) by++;
      for (const b of G.barracks) if (b.team === tm && dist(b.x, b.y, K.x, K.y) < 200) by += b.queue;
      if (close >= 3) { need = Math.max(need, Math.ceil(close * 1.4 + (near.length - close) * 0.35) + 3 - by); few = 3; }
    }
    if (need >= few && canN >= (few === 3 ? 3 : 6)) {
      const cx = near.reduce((a, s) => a + s.x, 0) / near.length, cy = near.reduce((a, s) => a + s.y, 0) / near.length, p = findSpot(tm, K.x + (cx - K.x) * 0.45, K.y + (cy - K.y) * 0.45, 70);
      if (p && dist(p.x, p.y, K.x, K.y) < 195) { placePoint(tm, p.x, p.y, Math.min(canN, need + 4), true); did('defend'); return; }
    }
  } else if (!st.sty.passive && seen.length >= 3 && guards < near.length * 1.3 + 6 && canN >= 6 && Math.random() < lv.react) {
    const cx = near.reduce((a, s) => a + s.x, 0) / near.length, cy = near.reduce((a, s) => a + s.y, 0) / near.length;
    const p = findSpot(tm, K.x + (cx - K.x) * 0.45, K.y + (cy - K.y) * 0.45, 70);
    if (p && dist(p.x, p.y, K.x, K.y) < 195) { placePoint(tm, p.x, p.y, Math.min(canN, Math.round(near.length * 1.4 + 6)), true); did('defend'); return; }
  }
  // reading the position: a balanced player behind on points late in the game goes for the king, ahead it holds
  let sty = st.sty;
  sty = Object.assign({}, sty, { invade: sty.invade * lv.invade, deep: sty.deep * lv.deep, charge: Math.min(0.95, sty.charge * lv.charge), guard: Math.round(sty.guard * lv.guard), cmd: lv.cmd ? sty.cmd : 99 });
  if (G.aiCalm >= 2 && tm === 1) sty = Object.assign({}, sty, { invade: 0, deep: 0, charge: 0, chargeMin: 9999, dtapMin: 9999, cmd: 99 });
  // a calmed rival (a lesson's quiet one) stays calm: falling behind does not turn him into an attacker
  // a calmed rival in 익히기 (calm 1 or 2) never turns all-out aggressive when behind
  if ((sty.adapt || lv.adapt) && G.timeLeft < 100 && !(G.aiCalm && tm === 1)) {
    const lead = G.score[tm] - G.score[1 - tm];
    if (lead < -25) sty = Object.assign({}, sty, { charge: 0.85, deep: 0.65, dtapMin: 60, chargeMin: 30, reserve: 8, line: 0.7 });
    else if (lead > 40 && !sty.relentless && !lv.flex) sty = Object.assign({}, sty, { charge: 0.2, deep: 0.1, line: 1.4, guard: 20, reserve: 24 }); // 기신 never sits on a lead
  }
  sty = mindStyle(tm, sty); // the rival's plan of the moment (see mind.js)
  const spare = Math.min(Math.floor(Math.max(0, sd.ki - Math.max(sty.reserve || 0, threat ? lv.keep : 0)) / CFG.kiCost), left, CFG.maxBatch);
  if (mindThink(tm, { spare, canN, foes, mine, did })) return;
  // stronger players never sit on a full purse of ki
  const flush = lv.eager && sd.ki > CFG.kiMax * 0.8;
  if (guards < sty.guard && canN >= 12) { const p = findSpot(tm, K.x + (tm ? -60 : 60), K.y, 90); if (p && dist(p.x, p.y, K.x, K.y) < 190) { placePoint(tm, p.x, p.y, Math.min(canN, 14), true); did('guard'); return; } }
  // tactics (상급 and up): rescue our own group in atari, or finish closing the net on an enemy group
  if (lv.tactics && spare >= 8) {
    const mineAt = G.ataris.find((a) => a.team === tm);
    if (mineAt) {
      let best = null, bn = 0;
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, x = mineAt.x + Math.cos(a) * (mineAt.r + 55), y = mineAt.y + Math.sin(a) * (mineAt.r + 55); if (!canPlace(tm, x, y)) continue; let n = 0; for (const f of foes) if ((f.x - x) ** 2 + (f.y - y) ** 2 < 80 * 80) n++; if (n > bn) { bn = n; best = { x, y }; } }
      if (best && placeKnot(tm, best.x, best.y, Math.min(spare, 16)) && did('rescue')) return;
    }
    const prey = (G.groups || []).filter((g) => g.team !== tm && g.n >= 4 && g.n <= 60 && bits(g.blocked) >= 5 && bits(g.blocked) < 8).sort((a, b) => b.n - a.n)[0];
    if (prey) {
      for (let k = 0; k < 8; k++) {
        if (prey.blocked & (1 << k)) continue;
        const a = -Math.PI + (k + 0.5) * Math.PI / 4, x = prey.x + Math.cos(a) * (prey.r + 60), y = prey.y + Math.sin(a) * (prey.r + 60);
        if (canPlace(tm, x, y) && placeKnot(tm, x, y, Math.min(spare, 12)) && did('prey')) return;
      }
    }
  }
  // a reader plays its best read move first when it has the ki: walls, seals on its bank, or squads dropped on the far bank
  // (off by default: tried first, the reading crowded out the attacks the board reading cannot value, and lost to the old play)
  if (lv.spread && lv.spread.bands && spare >= 3) {
    const b = bandCand(tm, spare);
    if (b && b.v > readTop(tm, spare)) {
      let last = 0; for (const s of G.soldiers) if (s.id > last) last = s.id;
      if (placePoint(tm, b.x, b.y, b.n, true, null, 'hold')) { (st.bands || (st.bands = [])).push({ x: b.x, y: b.y, tx: b.tx, ty: b.ty, n: b.n, at: G.time, last }); did('band'); return; }
    }
  }
  // (a rival that reads small seals too plays from three soldiers up: what the board reading could not value before, it now can)
  if (lv.reads && spare >= (lv.spread ? 3 : 10) && Math.random() < (lv.readP || 0)) { const k = playRead(tm, spare); if (k) { did('read-' + k); return; } }
  // 2. push soldiers on the near bank across to claim ground on the far side
  // at full strength, send the most advanced soldiers at the king
  st.chargeT = (st.chargeT === undefined ? 20 : st.chargeT) - (G.time - (st.lt || G.time)); st.lt = G.time;
  if (!c && lv.dtap && st.chargeT <= 0 && (left < 30 || sd.ki > CFG.kiMax * 0.7 || sty.charge > 0.9) && mine.length > sty.dtapMin) {
    st.chargeT = 10 + Math.random() * 8;
    let best = null, bn = 0;
    for (const s of mine) { if (s.mode === 'guard' || sideOf(s.x, s.y) === tm || Math.random() < 0.7) continue; let n = 0; for (const o of mine) if (o.mode !== 'guard' && o.mode !== 'charge' && dist(o.x, o.y, s.x, s.y) < CFG.cmdR) n++; if (n > bn) { bn = n; best = s; } }
    if (best && bn >= 15 && chargeOrder(tm, best.x, best.y) && did('dtap')) return;
  }
  if (!sty.passive && !c && st.cmdT <= 0 && mine.length > 40) {
    // pick a spot on the far side that many of our soldiers can reach and few enemies hold; late in the game, lean toward the enemy king
    const full = left < 20 || sd.ki > CFG.kiMax * 0.8;
    st.cmdT = (full ? 3 + Math.random() * 3 : 6 + Math.random() * 5) * sty.cmd;
    const ek = G.sides[1 - tm].king; let best = null, bs = -1e9;
    for (let i = 0; i < tries(24); i++) {
      const by = mindY(tm, 60, H - 60), rx = riverX(MAP, by), tx = tm ? rx - 60 - Math.random() * (rx - 120) : rx + 60 + Math.random() * (W - rx - 120);
      if (!walkable(tx, by) || sideOf(tx, by) === tm) continue;
      let ready = 0, foe = 0; for (const s of mine) if (s.mode !== 'guard' && dist(s.x, s.y, tx, by) < CFG.cmdR) ready++; for (const s of foes) if (dist(s.x, s.y, tx, by) < 120) foe++;
      if (ready < 12) continue;
      const sc = ready - foe * 1.6 - (full ? dist(tx, by, ek.x, ek.y) * 0.08 : 0) - G.infl[tm][tIndex(tx, by)] * 6 + Math.random() * 6;
      if (sc > bs) { bs = sc; best = { x: tx, y: by }; }
      if (lv.reads) (st.cmdC || (st.cmdC = [])).push({ x: tx, y: by, sc });
    }
    if (lv.reads && st.cmdC) { // 기신 reads the four most promising targets before choosing
      const base = [landNow(tm), landNow(1 - tm)]; let bv = -1e9;
      for (const q of st.cmdC.sort((a, b) => b.sc - a.sc).slice(0, 4)) { const v = readCmd(tm, q.x, q.y, base); if (v > bv) { bv = v; best = q; } }
      st.cmdC = null; if (lv.spread && bv <= 0) best = null; // soldiers holding land are not called off it for a loss
    }
    if (best) { beginCmd(tm, best.x, best.y, true, !!lv.reads); did(lv.reads ? 'read-cmd' : 'cmd'); return; }
  }
  // 3. invade: drop a small ring of soldiers into empty ground inside the opponent's framework
  if (spare >= 12 && mine.length > 30 && Math.random() < sty.invade) {
    let best = null, bs = -1e9;
    for (let i = 0; i < tries(30); i++) {
      const y = mindY(tm, 70, H - 70), rx = riverX(MAP, y), x = tm ? 90 + Math.random() * (rx - 150) : rx + 60 + Math.random() * (W - rx - 150);
      if (!canPlace(tm, x, y)) continue;
      const tx = (x / TC) | 0, ty = (y / TC) | 0; let foeLand = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const X = tx + dx, Y = ty + dy; if (X >= 0 && Y >= 0 && X < TW && Y < TH && G.settled[Y * TW + X] === 1 - tm) foeLand++; }
      const sc = foeLand * 1.5 - G.infl[1 - tm][tIndex(x, y)] * 30 + Math.random() * 10;
      if (sc > bs) { bs = sc; best = { x, y }; }
    }
    if (best && bs > 8) {
      const raw = []; for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI * 1.6; raw.push([best.x + Math.cos(a) * 45, best.y + Math.sin(a) * 45]); }
      const ring = longestRun(tm, raw);
      if (ring && placeLine(tm, ring, Math.min(spare, Math.round((14 + ((Math.random() * 8) | 0)) * lv.batch)), true) && did('invade')) return;
    }
  }
  // 4. lines that wall off ground, leaning on the river and the rim like stones on the edge of the board
  const lineChance = flush ? 0.95 : Math.min(0.95, (mine.length < 90 ? 0.75 : 0.4) * sty.line);
  if (lv.reads && spare >= 10 && Math.random() < lineChance) { const k = playRead(tm, spare); if (k) { did('read-' + k); return; } }
  if (spare >= 10 && Math.random() < lineChance) { const L = aiLine(tm, tries(36)); if (L) { placeLine(tm, L, Math.min(spare, Math.round((12 + ((Math.random() * 12) | 0)) * lv.batch)), true); did('line'); return; } }
  // 5. a charge at the king: stamped deep on the far bank, or from the crossing with the fewest defenders
  if (mine.length >= sty.chargeMin && spare >= 16 && Math.random() < sty.charge) {
    const ek = G.sides[1 - tm].king;
    if (Math.random() < sty.deep) {
      let p = null, pd = 1e9;
      for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, r = 240 + Math.random() * 220, x = ek.x + Math.cos(a) * r, y = ek.y + Math.sin(a) * r; if (canPlace(tm, x, y) && G.infl[1 - tm][tIndex(x, y)] < 0.3) { const d = dist(x, y, ek.x, ek.y); if (d < pd) { pd = d; p = { x, y }; } } }
      if (p && placePoint(tm, p.x, p.y, Math.min(Math.floor(spare / 1.5), 18 + ((Math.random() * 14) | 0)), true, null, lv.squads ? 'free' : undefined) && did('deep')) return;
    }
    let best = null, bs = 1e9;
    for (const by of MAP.bridges.concat([MAP.ford])) { const sc = foes.filter((s) => dist(s.x, s.y, riverX(MAP, by), by) < 280).length + Math.random() * 4; if (sc < bs) { bs = sc; best = by; } }
    const p = findSpot(tm, riverX(MAP, best) + (tm ? 1 : -1) * (90 + Math.random() * 120), best + (Math.random() - 0.5) * 140, 100);
    if (p && placePoint(tm, p.x, p.y, Math.min(spare, 16 + ((Math.random() * 16) | 0)), true, null, lv.squads ? 'free' : undefined)) did('charge');
  }
}
// 기신 reads the board before it draws: of many walls that could really be drawn, the one that encloses the most land per soldier
const arcPts = (cx, cy, r, a0, a1, n) => { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return o; };
// 기신's reading: a pool of candidate moves is kept and scored a few at a time every frame, so it reads the board
// continuously without stalling the game. A move's value is how much it changes (my land - the rival's land), per soldier.
// one candidate move for team tm, not yet judged: a wall, a dark seal on our own bank, or a drop on the far bank
// (a squad there when the level has squads: it walks on, takes what is empty and is hard to catch, which is what
// made the all-out attack strong in the strategy tests; a seal there costs half as much ki again)
// the enemies of team tm standing within r of a spot
function foesNear(tm, x, y, r) { let f = 0; forNear(x, y, r, (o) => { if (o.team !== tm && (o.x - x) ** 2 + (o.y - y) ** 2 < r * r) f++; }); return f; }
// a small seal: as few soldiers as the place asks for. Three hold open ground where no enemy is near (they take 21 cells
// between them); every enemy within 180 asks for about one more, so the seal is not simply run over
const fewFor = (tm, x, y, sp) => sp.fit ? Math.min(16, (sp.n || 3) + Math.ceil(foesNear(tm, x, y, 180) * 0.8)) : sp.n || 3;
function readCand(tm, lv) {
  const rnd = (a, b) => a + Math.random() * (b - a), rx = (y) => riverX(MAP, y), k = Math.random();
  // a rival that reads the whole board (lv.spread) also looks at small seals on any open ground, on either bank
  if (lv.spread && Math.random() < lv.spread.share) { const x = rnd(50, W - 50), y = rnd(50, H - 50), n = fewFor(tm, x, y, lv.spread); return { kind: 'seal', few: true, x, y, n, cost: n * kiMult(tm, x, y) }; }
  if (k < 0.5) { const R = wallCand(tm); return R ? { kind: 'wall', path: R, n: R.need, cost: R.need } : null; }
  const y = rnd(70, H - 70), n = 14 + ((Math.random() * 10) | 0);
  if (k < 0.75) return { kind: 'seal', x: tm ? rnd(rx(y) + 50, W - 70) : rnd(70, rx(y) - 50), y, n, cost: n };
  return { kind: 'drop', x: tm ? rnd(90, rx(y) - 60) : rnd(rx(y) + 60, W - 90), y, n, cost: n * 1.5, squad: !!lv.squads && lv.dropSquad !== false };
}
const candPts = (c, tm) => c.kind === 'wall' ? wallPts(c.path) : sealPts(c.x, c.y, c.n, tm);
function candOK(tm, c) { return c.kind === 'wall' ? c.path.length >= 5 && c.path.every(([x, y]) => lineOK(tm, x, y)) && canPlace(tm, c.path[0][0], c.path[0][1]) : canPlace(tm, c.x, c.y); }
// land for both sides if these extra soldiers stood: mine for team tm, his for the rival (either may be empty)
const readI0 = new Float32Array(TN), readI1 = new Float32Array(TN), readL = new Int8Array(TN);
function landIfBoth(tm, mine, his) {
  readI0.set(G.infl[0]); readI1.set(G.infl[1]); const Im = tm ? readI1 : readI0, Ih = tm ? readI0 : readI1;
  if (mine) for (const [x, y] of mine) addInfl(Im, x, y, 1);
  if (his) for (const [x, y] of his) addInfl(Ih, x, y, 1);
  classifyLand(readI0, readI1, readL);
  let a = 0, b = 0; for (let c = 0; c < TN; c++) if (readL[c] === tm) a++; else if (readL[c] === 1 - tm) b++;
  return [a, b];
}
// a drop among the rival's soldiers may be lost: the more of them close by, the less it is worth (a squad slips away more easily)
function candSafe(tm, c) {
  if (c.kind !== 'drop') return 1;
  let f = 0; forNear(c.x, c.y, 130, (o) => { if (o.team !== tm) f++; });
  return clamp(1 - f / (c.n * (c.squad ? 1.6 : 1.1)), 0.1, c.squad ? 0.95 : 0.8);
}
// Reading (박 훈장, 국수, 기신): each keeps a pool of candidate moves, and a pool of the rival's likely moves, and scores a
// few of them every frame within a small time budget, so the reading goes on all game without stalling it.
// One ply: how much a move changes (my land - his land) per ki. Two plies (lv.reply): the best of the rival's own
// candidates is played against it, and what that reply would take back is subtracted, so moves he can simply undo lose
// their shine. The reader then plays its best move when it has the ki (see playRead).
function readMoves(tm) {
  const st = G.ai[tm], lv = st.lv; if (!lv || !lv.reads) return;
  const foe = 1 - tm, pool = st.pool || (st.pool = []), fpool = st.fpool || (st.fpool = []), R = lv.reply || 0;
  const flv = (G.ai[foe] && G.ai[foe].lv) || lv;
  const want = (lv.spread && lv.spread.pool) || lv.reads * 3; // (small seals are many and cheap to judge: a wider pool for them)
  while (pool.length < want) { const c = readCand(tm, lv); if (c) { c.at = -1; pool.push(c); } }
  if (R) while (fpool.length < R * 3) { const c = readCand(foe, flv); if (c) { c.at = -1; fpool.push(c); } }
  const t0 = performance.now(), budget = lv.budget || 2.5, base = [landNow(tm), landNow(foe)];
  // the rival's ideas, judged from his side at one ply (cheap), keep the best few as his replies
  if (R) {
    fpool.sort((a, b) => a.at - b.at);
    for (const c of fpool) {
      if (performance.now() - t0 > budget * 0.3) break;
      if (c.at >= 0 && G.time - c.at < 3) continue; c.at = G.time;
      if (!candOK(foe, c)) { c.v = -1e9; continue; }
      const [a2, b2] = landIfBoth(tm, null, candPts(c, foe));
      c.v = ((b2 - base[1]) + (base[0] - a2) * 0.9) / c.cost;
    }
    fpool.sort((a, b) => (b.v ?? -1e9) - (a.v ?? -1e9)); for (let i = fpool.length - 1; i >= 0; i--) if (fpool[i].v === -1e9) fpool.splice(i, 1);
    if (fpool.length > R * 3) fpool.length = R * 3;
  }
  const replies = R ? fpool.filter((c) => c.v > 0).slice(0, R) : [];
  // where his best reply leaves us if we pass: the yardstick for the two-ply value below
  const D = (a, b) => (a - base[0]) + (base[1] - b) * 0.9;
  let passD = 0;
  if (replies.length) { passD = 1e9; for (const r of replies) { r.pts = candPts(r, foe); const [a0, b0] = landIfBoth(tm, null, r.pts); passD = Math.min(passD, D(a0, b0)); } }
  pool.sort((a, b) => a.at - b.at);
  for (const c of pool) {
    if (performance.now() - t0 > budget) break;
    if (c.at >= 0 && G.time - c.at < 2) continue;
    c.at = G.time;
    if (!candOK(tm, c)) { c.v = -1e9; continue; }
    if (c.few) { c.n = fewFor(tm, c.x, c.y, lv.spread); c.cost = c.n * kiMult(tm, c.x, c.y); }
    const pts = candPts(c, tm), [a, b] = landIfBoth(tm, pts, null), safe = candSafe(tm, c);
    let gain = D(a, b) - (c.few ? 2 * foesNear(tm, c.x, c.y, 120) : 0);
    // two plies: the move is worth what it still holds after his best answer to it, compared with passing and
    // letting him play his best anyway (so a move he can simply undo, or one that leaves his best move untouched, scores low)
    if (gain > 0 && replies.length) {
      let worst = 1e9;
      for (const r of replies) { const [a2, b2] = landIfBoth(tm, pts, r.pts); worst = Math.min(worst, D(a2, b2)); }
      gain = worst - passD;
    }
    // a squad keeps walking and taking empty ground after it lands, which one board read cannot see: lv.dropBonus credits that
    c.v = gain * safe / c.cost * (c.kind === 'drop' && c.squad ? (lv.dropBonus || 1) : 1);
  }
  // forget the worst so new ideas keep coming
  pool.sort((a, b) => (b.v ?? 0) - (a.v ?? 0)); if (pool.length > want) pool.length = want;
  for (let i = pool.length - 1; i >= 0; i--) if (pool[i].v === -1e9) pool.splice(i, 1);
}
// what a command to (x, y) would do: the group near it leaves its ground and stands there; near the end, soldiers left in the rival's land count as lost
function readCmd(tm, x, y, base) {
  const I0 = G.infl[0].slice(), I1 = G.infl[1].slice(), I = tm ? I1 : I0, foe = 1 - tm;
  let n = 0, deadNow = 0;
  for (const o of G.soldiers) {
    if (o.team !== tm || o.mode === 'guard' || o.mode === 'cmd' || dist(o.x, o.y, x, y) >= CFG.cmdR) continue;
    addInfl(I, o.x, o.y, o.mode === 'charge' ? -0.7 : -1); n++; if (G.settled[tIndex(o.x, o.y)] === foe) deadNow++;
  }
  if (n < 8) return -1e9;
  for (const [px, py] of sealPts(x, y, Math.min(n, 60), tm)) addInfl(I, px, py, n > 60 ? n / 60 : 1);
  const L = new Int8Array(TN); classifyLand(I0, I1, L);
  let a = 0, b = 0; for (let c = 0; c < TN; c++) if (L[c] === tm) a++; else if (L[c] === foe) b++;
  const deadAfter = G.settled[tIndex(x, y)] === foe ? n : 0, late = G.timeLeft < 45 ? 1 : 0.3;
  return (a - base[0]) + (base[1] - b) + (deadNow - deadAfter) * late;
}
// the worth (land for a ki) of the move playRead would play now, or 0
function readTop(tm, spare) {
  const lv = G.ai[tm].lv; for (const c of G.ai[tm].pool || []) if (c.v > (lv.readMin || 0.5) && c.cost <= spare && G.time - c.at <= 3) return c.v;
  return 0;
}
// A band for a piece of the rival's land that few hold (lv.spread.bands). Every group of his away from his king is weighed
// with whoever stands close enough to join its fight: the land around it against the soldiers it takes to beat them
// (1.8 to 1 on their own settled land, where they stand firmer and we fall sooner; 1.4 to 1 elsewhere). The band is a
// dark seal at the nearest free spot, sent at them with an attack order once its soldiers are out (see aiThink), which
// is what a player does with a seal, a pick and a tap. Its worth is counted as the reading counts: land for a ki, his
// loss and our gain, three times in four.
function bandCand(tm, spare) {
  const foe = 1 - tm, K = G.sides[tm].king, EK = G.sides[foe].king, st = G.ai[tm], ki = G.sides[tm].ki; let best = null, bs = 0;
  for (const g of G.groups || []) {
    if (g.team !== foe || dist(g.x, g.y, EK.x, EK.y) < 300) continue;
    if (st.bands && st.bands.some((r) => G.time < r.at + 30 && dist(r.tx, r.ty, g.x, g.y) < 130)) continue; // one is on its way there
    let D = 0, own = 0; const rD = (g.r + 90) ** 2, rO = (g.r + 60) ** 2;
    forNear(g.x, g.y, g.r + 90, (o) => { const d2 = (o.x - g.x) ** 2 + (o.y - g.y) ** 2; if (o.team === foe) { if (d2 < rD) D++; } else if (d2 < rO) own++; });
    const n = Math.ceil(D * (G.settled[tIndex(g.x, g.y)] === foe ? 1.8 : 1.4)) + 2 - (own >> 1);
    if (n < 3 || n > spare) continue;
    let land = 0; const R = g.r + 70, t0x = Math.max(0, ((g.x - R) / TC) | 0), t1x = Math.min(TW - 1, ((g.x + R) / TC) | 0), t0y = Math.max(0, ((g.y - R) / TC) | 0), t1y = Math.min(TH - 1, ((g.y + R) / TC) | 0);
    for (let ty = t0y; ty <= t1y; ty++) for (let tx = t0x; tx <= t1x; tx++) if (G.live[ty * TW + tx] === foe && (tx * TC + TC / 2 - g.x) ** 2 + (ty * TC + TC / 2 - g.y) ** 2 < R * R) land++;
    if (land < 4) continue;
    let p = null; // the nearest ring around them where a seal may go, and on it the spot nearest our king
    for (let r = g.r + 60; r <= 320 && !p; r += 20) { let pd = 1e9; for (let a = 0; a < 16; a++) { const x = g.x + Math.cos(a / 16 * 6.283) * r, y = g.y + Math.sin(a / 16 * 6.283) * r; if (!canPlace(tm, x, y)) continue; const d = dist(x, y, K.x, K.y); if (d < pd) { pd = d; p = { x, y }; } } }
    if (!p) continue;
    const cost = n * kiMult(tm, p.x, p.y); if (cost > ki) continue;
    const v = 2 * land * 0.75 / cost;
    if (v > bs) { bs = v; best = { x: p.x, y: p.y, n, tx: g.x, ty: g.y, v }; }
  }
  return best;
}
function playRead(tm, spare) {
  const st = G.ai[tm], pool = st.pool || [];
  for (let i = 0; i < pool.length; i++) {
    const c = pool[i]; if (!(c.v > (G.ai[tm].lv.readMin || 0.5)) || c.cost > spare || G.time - c.at > 3) continue;
    pool.splice(i, 1);
    if (c.few) {
      // ki that has piled up goes on top (a tenth of the purse): one seal a second cannot otherwise spend what a wide land brings in
      const sp = G.ai[tm].lv.spread, m = kiMult(tm, c.x, c.y), n = Math.min(Math.floor(spare / m), Math.max(c.n, sp.spare ? Math.ceil(G.sides[tm].ki / 10) : 0));
      if (n < c.n || !canPlace(tm, c.x, c.y) || !placePoint(tm, c.x, c.y, n, true, null, 'hold')) return null;
      for (let j = pool.length - 1; j >= 0; j--) if (pool[j].few && dist(pool[j].x, pool[j].y, c.x, c.y) < 90) pool.splice(j, 1); // what was read beside it is read again
      return 'few';
    }
    if (c.kind === 'seal' || c.kind === 'drop') { if (canPlace(tm, c.x, c.y) && placePoint(tm, c.x, c.y, c.n, true, null, c.squad ? 'free' : 'hold')) return c.kind; }
    else if (c.path.every(([x, y]) => lineOK(tm, x, y)) && placeLine(tm, c.path, Math.min(spare, Math.max(c.n, 12)), true)) return c.kind;
    return null;
  }
  return null;
}
// one candidate wall, not yet judged: an arc leaning on the river, the top or bottom edge, the back edge, or a free line
function wallCand(tm) {
  const dir = tm ? 1 : -1, rnd = (a, b) => a + Math.random() * (b - a), k = Math.random(); let raw;
  if (k < 0.35) { const y = rnd(80, H - 80), r = rnd(75, 130); raw = arcPts(riverX(MAP, y) + dir * (CFG.riverHalf + 12), y, r, tm ? -Math.PI / 2 : Math.PI / 2, tm ? Math.PI / 2 : Math.PI * 1.5, 14); }
  else if (k < 0.6) { const rx = riverX(MAP, H / 2), x = tm ? rnd(rx + 160, W - 160) : rnd(160, rx - 160), top = Math.random() < 0.5, r = rnd(80, 115); raw = arcPts(x, top ? 34 : H - 34, r, top ? Math.PI * 0.02 : Math.PI * 1.02, top ? Math.PI * 0.98 : Math.PI * 1.98, 12); }
  else if (k < 0.75) { const y = rnd(140, H - 140), r = rnd(80, 110); raw = arcPts(tm ? W - 34 : 34, y, r, tm ? Math.PI * 0.52 : -Math.PI * 0.48, tm ? Math.PI * 1.48 : Math.PI * 0.48, 12); }
  else raw = aiLine(tm, 12);
  if (!raw) return null;
  const path = longestRun(tm, raw.filter(([x, y]) => x > 20 && y > 20 && x < W - 20 && y < H - 20)); if (!path) return null;
  const L = pathLen(path); if (L > 520) return null;
  path.need = Math.ceil(L / 12) + 2; return path;
}
// the longest stretch of a path that can be drawn without crossing closed ground (checked between the points too)
function longestRun(tm, pts) {
  let best = [], cur = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i]; let ok = lineOK(tm, x, y);
    if (ok && cur.length) { const [px, py] = cur[cur.length - 1], n = Math.ceil(dist(x, y, px, py) / 6); for (let k = 1; k < n && ok; k++) ok = lineOK(tm, px + (x - px) * k / n, py + (y - py) * k / n); }
    if (ok) cur.push([x, y]); else { if (cur.length > best.length) best = cur; cur = ok ? [] : (lineOK(tm, x, y) ? [[x, y]] : []); }
  }
  if (cur.length > best.length) best = cur;
  return best.length >= 5 ? best : null;
}
function aiLine(tm, n) {
  const ek = G.sides[1 - tm].king, K = G.sides[tm].king, home = G.ai[tm].sty.home || 0; let best = null, bs = -1e9;
  for (let i = 0; i < (n || 36); i++) {
    const y = 70 + Math.random() * (H - 140), rx = riverX(MAP, y), back = G.ai[tm].sty.backline ? 260 : 90, x = tm ? rx + back + Math.random() * (W - rx - back - 90) : 90 + Math.random() * (rx - back - 90);
    if (!canPlace(tm, x, y)) continue;
    if (G.ai[tm].sty.backline && dist(x, y, K.x, K.y) < 320) continue; // the practice opponent leaves its castle open
    const ti = tIndex(x, y);
    const castleNeed = home && G.settled[tIndex(K.x, K.y)] !== tm ? Math.max(0, 1 - dist(x, y, K.x, K.y) / 350) * 40 * home : 0;
    const sc = (G.settled[ti] === tm ? -45 : 0) - G.infl[tm][ti] * 14 + (1 - Math.abs(x - rx) / 700) * 26 - G.infl[1 - tm][ti] * 6 + castleNeed + Math.random() * 22;
    if (sc > bs) { bs = sc; best = { x, y }; }
  }
  if (!best) return null;
  const a = Math.atan2(ek.y - best.y, ek.x - best.x) + Math.PI / 2 + (Math.random() - 0.5) * 0.9, len = 150 + Math.random() * 100, bend = (Math.random() - 0.5) * 0.9;
  const pts = [];
  for (let i = 0; i <= 12; i++) { const u = i / 12 - 0.5, ang = a + bend * u; pts.push([best.x + Math.cos(ang) * u * len, best.y + Math.sin(ang) * u * len]); }
  return longestRun(tm, pts);
}

// ===================================================================== spatial hash
const HASH = 24, HW = Math.ceil(W / HASH), HH = Math.ceil(H / HASH);
const buckets = Array.from({ length: HW * HH }, () => []); // kept between frames and only emptied, so rebuilding makes no garbage
function rebuildHash() { for (let i = 0; i < buckets.length; i++) buckets[i].length = 0; for (const s of G.soldiers) { const k = clamp((s.y / HASH) | 0, 0, HH - 1) * HW + clamp((s.x / HASH) | 0, 0, HW - 1); buckets[k].push(s); } }
function forNear(x, y, r, fn) {
  const x0 = clamp(((x - r) / HASH) | 0, 0, HW - 1), x1 = clamp(((x + r) / HASH) | 0, 0, HW - 1), y0 = clamp(((y - r) / HASH) | 0, 0, HH - 1), y1 = clamp(((y + r) / HASH) | 0, 0, HH - 1);
  for (let by = y0; by <= y1; by++) for (let bx = x0; bx <= x1; bx++) { const b = buckets[by * HW + bx]; for (let i = 0; i < b.length; i++) fn(b[i]); }
}
// bitmask of the 8 directions around (x, y) that hold a soldier of `team` within r
function sectorMask(x, y, r, team) { let mask = 0; forNear(x, y, r, (s) => { if (s.team !== team) return; const dx = s.x - x, dy = s.y - y; if (dx * dx + dy * dy > r * r) return; mask |= 1 << ((((Math.atan2(dy, dx) + Math.PI) / (Math.PI / 4)) | 0) % 8); }); return mask; }
const bits = (m) => { let n = 0; for (let i = 0; i < 8; i++) if (m & (1 << i)) n++; return n; };

// ===================================================================== beat ticks
function tick16(step) {
  for (const h of G.holds.values()) {
    h.t++;
    const sd = G.sides[h.team], k = h.t > 8 ? 2 : 1;
    const cost = CFG.kiCost * (h.mult || 1);
    if (sd.cool > 0) {
      // A second finger may start a cooldown after this one already paid for troops.
      if (h.count) h.interrupted = true;
      h.t = 0; continue;
    }
    if (h.line) fillLine(h); // a line waiting on the pause or on ki catches up at once
    for (let i = 0; i < k; i++) if (h.count < CFG.maxBatch && used(h.team) < capOf(h.team) && sd.ki >= cost) { h.count++; sd.ki -= cost; if (i === 0) AU.holdNote(h.count, h.team, panOf(h.x)); }
    if (!h.line) holdLimit(h, h.count < CFG.maxBatch);
    if (h.line) coverStroke(h);
  }
  G.budget = { clash: 2, pop: 2, fade: 2 };
  const onb = [0, 0]; for (const s of G.soldiers) onb[s.team]++;
  let relieved = 0;
  for (const b of G.barracks) {
    if (b.queue <= 0) continue;
    const emitN = Math.min(b.queue, b.anchors ? 3 : b.total >= 24 ? 2 : 1);
    for (let i = 0; i < emitN; i++) {
      // a full army: one of the reserve leaves for each soldier that comes out. With nobody left to relieve, the soldier is not sent and its ki comes back
      if (onb[b.team] >= CFG.cap) {
        const R = G.resv ? G.resv[b.team] : []; let out = null;
        while (R.length && !out) { const s = R.pop(); if (!s.gone && s.mode === 'hold' && s.engaged <= 0) out = s; }
        if (!out) { b.queue--; G.sides[b.team].pending--; const [cx, cy] = b.path ? b.path[0] : [b.x, b.y]; G.sides[b.team].ki = Math.min(CFG.kiMax, G.sides[b.team].ki + CFG.kiCost * kiMult(b.team, cx, cy)); if (b.sq) { const sq = G.squads.find((q) => q.id === b.sq); if (sq) sq.pending--; } continue; }
        out.gone = true; relieved++; onb[b.team]--; addInfl(G.infl[b.team], out.x, out.y, -(out.infl || 1));
        if (G.budget.fade-- > 0) splash(out.x, out.y, PAPER, 3, 1.4, 0.7);
        if (b.team === 0 && G.mode === 'ai' && !G.scen) hintOnce('relief', t('hint.relief'), 2);
      }
      onb[b.team]++;
      let x, y, ax = 0, ay = 0;
      if (b.anchors) { [ax, ay] = b.anchors[b.total - b.queue]; x = ax; y = ay; }
      else {
        const a = Math.random() * 6.28, r = 4 + Math.random() * 10; x = b.x + Math.cos(a) * r; y = b.y + Math.sin(a) * r; if (!walkable(x, y)) { x = b.x; y = b.y; }
        if (b.mode === 'hold') { const k = b.total - b.queue, rr = 10 * Math.sqrt(k + 0.5), aa = k * 2.39996 + (b.team ? Math.PI : 0); ax = b.x + Math.cos(aa) * rr; ay = b.y + Math.sin(aa) * rr; if (!walkable(ax, ay)) { ax = x; ay = y; } }
      }
      G.soldiers.push({ id: sid(), team: b.team, x, y, vx: 0, vy: 0, mode: b.mode, ax, ay, cox: (Math.random() - 0.5) * 80, coy: (Math.random() - 0.5) * 80, ph: Math.random() * 6.28, born: 0, flash: 0, rethink: 1 + Math.random() * 2, dodge: Math.random() < 0.5 ? -1 : 1, engaged: 0, yaw: b.team ? -1.57 : 1.57, atari: 0, line: !!b.anchors });
      if (b.sq) { const sq = G.squads.find((q) => q.id === b.sq), so = G.soldiers[G.soldiers.length - 1]; so.sq = b.sq; if (sq) { so.k = sq.k++; sq.pending--; } }
      b.queue--; G.sides[b.team].pending--;
      if (b.anchors) splash(x, y, TEAMS[b.team].col, 2, 1.5, 0.7);
    }
    AU.spawn(b.team, panOf(b.x));
  }
  if (relieved) G.soldiers = G.soldiers.filter((s) => !s.gone);
}

// ===================================================================== territory: influence, enclosure, sweep
function addInfl(I, x, y, w) { const tx = (x / TC) | 0, ty = (y / TC) | 0; for (let i = 0; i < KN; i++) { const X = tx + KDX[i], Y = ty + KDY[i]; if (X < 0 || Y < 0 || X >= TW || Y >= TH) continue; I[Y * TW + X] += KW[i] * w; } }
// the ground a king stands on counts from the first moment, as 박 훈장 says it does (dr-board-3b), and not only once the
// golden line has first passed: the same for both sides, in 익히기 and in every game
function settleKings() {
  for (const { king: k, team } of G.sides) for (let c = 0; c < TN; c++) if (G.settled[c] < 0 && G.live[c] === team && dist((c % TW) * TC + TC / 2, ((c / TW) | 0) * TC + TC / 2, k.x, k.y) < CFG.kingR) { G.settled[c] = team; G.str[c] = 4; }
}
function computeTerritory() {
  const I0 = G.infl[0], I1 = G.infl[1]; I0.fill(0); I1.fill(0);
  for (const s of G.soldiers) addInfl(s.team ? I1 : I0, s.x, s.y, s.mode === 'charge' ? 0.7 : s.infl || 1);
  for (const sd of G.sides) addInfl(sd.team ? I1 : I0, sd.king.x, sd.king.y, 2);
  classifyLand(I0, I1, G.live, G.encl);
}
// who may be relieved: soldiers holding a place (not guards, squads or soldiers on the move) with no enemy near, standing where
// our influence is several times what the land needs. Those farthest from the enemy go first, and each leaving is taken off a
// copy of the influence map, so the whole list can leave in order and every cell they stood on still belongs to us.
const resvI = new Float32Array(TN);
function buildReserve() {
  if (!G.resv) G.resv = [[], []];
  for (const tm of [0, 1]) {
    const out = []; G.resv[tm] = out; if (!RELIEF || used(tm) < CFG.cap - CFG.maxBatch) continue; // only worked out when the army is nearly full
    const I = resvI; I.set(G.infl[tm]); const E = G.threat[1 - tm], F = G.infl[1 - tm], cand = [];
    for (const s of G.soldiers) {
      if (s.team !== tm || s.mode !== 'hold' || s.engaged > 0 || s.born < 4 || dist(s.x, s.y, s.ax, s.ay) > 30) continue;
      const d = E[cellIndex(s.x, s.y)] * CELL, c = tIndex(s.x, s.y); if (d < CFG.reliefFar || F[c] > 0.2) continue;
      cand.push([Math.min(d, 700) + I[c] * 15, s]);
    }
    cand.sort((a, b) => b[0] - a[0]);
    for (const [, s] of cand) { if (I[tIndex(s.x, s.y)] >= CFG.reliefInfl) { out.push(s); addInfl(I, s.x, s.y, -(s.infl || 1)); } }
    out.reverse(); // the first to leave is at the end, so it can be popped
  }
}
// who each territory cell belongs to, from the two influence fields: 0 / 1 owned, 2 contested, -1 empty, -2 river or rim
const landSeen = new Uint8Array(TN), landQ = new Int32Array(TN);
function classifyLand(I0, I1, live, encl) {
  if (encl) encl.fill(0);
  const blk = MAP.tBlock;
  for (let c = 0; c < TN; c++) {
    if (blk[c]) { live[c] = -2; continue; }
    const a = I0[c], b = I1[c];
    // contested only where both sides reach: the faint edge of one side's own influence is open ground, so a wall that closes
    // a field takes all of it (before, the faint ring inside a closed square counted as contested and kept its middle empty)
    live[c] = a >= 0.9 && b < 0.3 * a ? 0 : b >= 0.9 && a < 0.3 * b ? 1 : a + b > 0.35 && b >= 0.3 * a && a >= 0.3 * b ? 2 : -1;
  }
  // empty ground walled in by one side only (plus river and rim) is that side's territory, as in Go
  const seen = landSeen, q = landQ; seen.fill(0);
  for (let c0 = 0; c0 < TN; c0++) {
    if (live[c0] !== -1 || seen[c0]) continue;
    let h = 0, t = 0, border = 0; q[t++] = c0; seen[c0] = 1;
    while (h < t) {
      const c = q[h++], cx = c % TW, cy = (c / TW) | 0;
      for (let k4 = 0; k4 < 4; k4++) { const dx = NB4X[k4], dy = NB4Y[k4];
        const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= TW || ny >= TH) continue;
        const n = ny * TW + nx, L = live[n];
        if (L === -1) { if (!seen[n]) { seen[n] = 1; q[t++] = n; } } else if (L === 0) border |= 1; else if (L === 1) border |= 2; else if (L === 2) border |= 3;
      }
    }
    if (t <= CFG.encMax && (border === 1 || border === 2)) for (let i = 0; i < t; i++) { live[q[i]] = border - 1; if (encl) encl[q[i]] = 1; }
  }
}
// reading ahead: how much land team tm would own if soldiers stood at these extra points (same rule as the game)
function landIf(tm, pts) {
  const I0 = G.infl[0].slice(), I1 = G.infl[1].slice(), I = tm ? I1 : I0;
  for (const [x, y] of pts) addInfl(I, x, y, 1);
  const L = new Int8Array(TN); classifyLand(I0, I1, L);
  let n = 0; for (let c = 0; c < TN; c++) if (L[c] === tm) n++;
  return n;
}
const landNow = (tm) => { let n = 0; for (let c = 0; c < TN; c++) if (G.live[c] === tm) n++; return n; };
// soldiers a seal of n would put down, and the soldiers along a wall
// a seal's soldiers stand in a sunflower; the right side's is the left side's turned half round, so the board stays point-symmetric
const sealPts = (x, y, n, tm) => { const o = []; for (let k = 0; k < n; k++) { const r = 10 * Math.sqrt(k + 0.5), a = k * 2.39996 + (tm ? Math.PI : 0); o.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); } return o; };
function wallPts(path) { const o = []; for (let i = 1; i < path.length; i++) { const [ax, ay] = path[i - 1], [bx, by] = path[i], l = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(l / 10)); for (let k = 0; k < n; k++) o.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]); } o.push(path[path.length - 1]); return o; }
const pathLen = (p) => { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; };
const scoreNow = () => [0, 1].map((tm) => G.terr[tm] + G.prisoners[tm] + G.komi[tm]);
const LEAF = new THREE.Color(0.62, 0.26, 0.015); // leaf thrown up where the golden line sets new land
// an unbroken stretch of new land is one house (as AU.playSettle hears it): where a wide one closes, a ring of gold runs out
const HOUSE = 14, HOUSE_GAP = 5, HOUSE_GONE = 80; // cells that make a wide one; columns without new land that end it (about two sixteenths); cells lost at once that turn a game (about five times in one: edges give way by dozens all the time)
function closeLand(tx, n, y, R, least, fx) {
  const last = tx === (G.sente ? 0 : TW - 1);
  for (const tm of [0, 1]) {
    let r = R[tm]; if (n[tm]) { r = R[tm] = r || { n: 0, x: 0, y: 0 }; r.n += n[tm]; r.x += tx * n[tm]; r.y += y[tm]; r.gap = 0; } else if (r) r.gap++;
    if (r && (last || r.gap > HOUSE_GAP)) { R[tm] = null; if (r.n >= least) fx((r.x / r.n + 0.5) * TC, (r.y / r.n + 0.5) * TC, r.n, tm); }
  }
}
function goldRing(x, y, n) { if (NET.rec && NET.ev.length < 80) NET.ev.push(['gold', Math.round(x), Math.round(y), n]); const r = 13 + Math.sqrt(Math.min(n, 140)) * 2; impact(WAVE, x, y, r, LEAF); impact(WAVE, x, y, r * 0.66, LEAF); }
// and where a wide house comes undone, the biggest turn a game can take, the ink runs out of it: it used to pass without a sign
function inkRing(x, y, n, tm) { if (NET.rec && NET.ev.length < 80) NET.ev.push(['gone', Math.round(x), Math.round(y), n, tm]); const r = 13 + Math.sqrt(Math.min(n, 200)) * 2; impact(BURST, x, y, r * 0.8, TEAMS[tm].dark); impact(WAVE, x, y, r, INK); AU.landLost(tm, n, panOf(x)); }
function settleColumn(tx) {
  let n0 = 0, n1 = 0, y0 = 0, y1 = 0; const gone = [0, 0], goneY = [0, 0], lose = (tm, ty) => { gone[tm]++; goneY[tm] += ty; };
  const S = G.settled, ST = G.str;
  for (let ty = 0; ty < TH; ty++) {
    const c = ty * TW + tx; if (MAP.tBlock[c]) continue;
    const L = G.live[c], s = S[c];
    if (L === 0 || L === 1) {
      if (s === L) ST[c] = 4;
      else if (s === -1) { S[c] = L; ST[c] = 4; G.fresh[c] = 1; if (L) { n1++; y1 += ty; } else { n0++; y0 += ty; } }
      else { S[c] = -1; ST[c] = 0; lose(s, ty); }
    } else if (s >= 0) { ST[c] = Math.max(0, ST[c] - (L === 2 ? 2 : 1)); if (ST[c] === 0) { S[c] = -1; lose(s, ty); } }
  }
  const px = tx * TC + TC / 2;
  if (n0) { AU.settle(0, y0 / n0 / TH, panOf(px), n0); const yy = (y0 / n0 + 0.5) * TC; if (walkable(px, yy)) splash(px, yy, TEAMS[0].col, Math.min(10, 3 + (n0 >> 1)), 1.2 + n0 * 0.08, 0.8); if (n0 >= 4 && walkable(px, yy)) splash(px, yy, LEAF, Math.min(6, n0 >> 1), 1.6, 0.6); }
  if (n1) { AU.settle(1, y1 / n1 / TH, panOf(px), n1); const yy = (y1 / n1 + 0.5) * TC; if (walkable(px, yy)) splash(px, yy, TEAMS[1].col, Math.min(10, 3 + (n1 >> 1)), 1.2 + n1 * 0.08, 0.8); if (n1 >= 4 && walkable(px, yy)) splash(px, yy, LEAF, Math.min(6, n1 >> 1), 1.6, 0.6); }
  G.passNew[0] += n0; G.passNew[1] += n1; closeLand(tx, [n0, n1], [y0, y1], G.house, HOUSE, goldRing); closeLand(tx, gone, goneY, G.undone, HOUSE_GONE, inkRing);
}
// what one pass of the golden line added to a side's land, shown beside its count: the pay-off of building, once a pass
function showGain() {
  if (HEADLESS) return;
  for (const tm of [0, 1]) {
    const n = G.passNew[tm]; if (n < 12) continue;
    const el = $(tm ? 'gainR' : 'gainL'), sc = $(tm ? 'scoreR' : 'scoreL'); el.textContent = '+' + n;
    for (const [e, c] of [[el, 'go'], [sc, 'up']]) { e.classList.remove(c); void e.offsetWidth; e.classList.add(c); }
  }
}
// after each full sweep: plant a banner on each large territory, take down banners whose ground was lost
function updateFlags() {
  const S = G.settled, seen = new Uint8Array(TN), q = new Int32Array(TN), want = [];
  for (const tm of [0, 1]) {
    const comps = [];
    for (let c0 = 0; c0 < TN; c0++) {
      if (S[c0] !== tm || seen[c0]) continue;
      let h = 0, t = 0, sx = 0, sy = 0; q[t++] = c0; seen[c0] = 1;
      while (h < t) { const c = q[h++], cx = c % TW, cy = (c / TW) | 0; sx += cx; sy += cy; for (let k4 = 0; k4 < 4; k4++) { const dx = NB4X[k4], dy = NB4Y[k4]; const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= TW || ny >= TH) continue; const n = ny * TW + nx; if (S[n] === tm && !seen[n]) { seen[n] = 1; q[t++] = n; } } }
      if (t < 24) continue;
      const mx = sx / t, my = sy / t; let best = -1, bd = 1e9;
      for (let i = 0; i < t; i++) { const c = q[i], cx = c % TW, cy = (c / TW) | 0, x = cx * TC + TC / 2, y = cy * TC + TC / 2; const d = (cx - mx) ** 2 + (cy - my) ** 2; if (d < bd && walkable(x, y) && gridT(x, y) !== T.MOUNT) { bd = d; best = c; } }
      if (best >= 0) comps.push({ size: t, x: (best % TW) * TC + TC / 2, y: ((best / TW) | 0) * TC + TC / 2 });
    }
    comps.sort((a, b) => b.size - a.size).slice(0, 5).forEach((c) => want.push({ team: tm, ...c }));
  }
  const keep = new Set();
  for (const w of want) {
    let f = null, fd = 150;
    for (const o of G.flags) { if (o.team !== w.team || keep.has(o) || o.dying) continue; const d = dist(o.x, o.y, w.x, w.y); if (d < fd) { fd = d; f = o; } }
    if (f && S[tIndex(f.x, f.y)] === w.team) { keep.add(f); continue; }
    const mesh = makeBanner(w.team, 5.5); mesh.position.set(toX(w.x), groundY(w.x, w.y), toZ(w.y)); mesh.scale.set(1, 0.01, 1); scene.add(mesh);
    const nf = { team: w.team, x: w.x, y: w.y, mesh, rise: 0, dying: false }; G.flags.push(nf); keep.add(nf);
    AU.flagUp(w.team, panOf(w.x)); splash(w.x, w.y, TEAMS[w.team].col, 14, 3, 1.1);
  }
  for (const f of G.flags) if (!keep.has(f) && !f.dying) { f.dying = true; AU.flagDown(f.team, panOf(f.x)); }
  G.sides[0].flagsN = G.flags.filter((f) => f.team === 0 && !f.dying).length; G.sides[1].flagsN = G.flags.filter((f) => f.team === 1 && !f.dying).length;
}
function uploadTerritory() {
  const d = terrTex.image.data, fd = freshTex.image.data, S = G ? G.settled : null;
  for (let c = 0; c < TN; c++) {
    const o = c * 4;
    if (!S) { d[o] = d[o + 1] = d[o + 2] = d[o + 3] = 0; fd[c] = 0; continue; }
    const s = S[c], k = 150 + G.str[c] * 22 + G.fresh[c] * 40;
    d[o] = s === 0 ? Math.min(255, k) : 0; d[o + 1] = s === 1 ? Math.min(255, k) : 0;
    d[o + 2] = Math.min(255, G.infl[0][c] * 110); d[o + 3] = Math.min(255, G.infl[1][c] * 110);
    fd[c] = Math.min(255, G.fresh[c] * 255);
  }
  terrTex.needsUpdate = true; freshTex.needsUpdate = true;
}

// ===================================================================== groups: a group with no way out is captured whole
const atariPool = [];
const grpExt = new Float32Array(8), grpD = Array.from({ length: 8 }, () => []), sector8 = (dx, dy) => (((Math.atan2(dy, dx) + Math.PI) / (Math.PI / 4)) | 0) % 8;
function checkGroups() {
  const parent = new Map(), find = (s) => { let r = s; while (parent.get(r) !== r) r = parent.get(r); let c = s; while (parent.get(c) !== r) { const n = parent.get(c); parent.set(c, r); c = n; } return r; };
  for (const s of G.soldiers) parent.set(s, s);
  for (const s of G.soldiers) forNear(s.x, s.y, 22, (o) => { if (o !== s && o.team === s.team && (o.x - s.x) ** 2 + (o.y - s.y) ** 2 < 22 * 22) { const a = find(s), b = find(o); if (a !== b) parent.set(a, b); } });
  const groups = new Map();
  for (const s of G.soldiers) { const r = find(s); (groups.get(r) || groups.set(r, []).get(r)).push(s); }
  G.ataris = []; G.groups = [];
  const caught = [];
  for (const gp of groups.values()) {
    const tm = gp[0].team;
    if (gp.length > CFG.groupMax) { for (const s of gp) s.atari = 0; continue; }
    let cx = 0, cy = 0; for (const s of gp) { cx += s.x; cy += s.y; } cx /= gp.length; cy /= gp.length;
    let r = 0; for (const s of gp) r = Math.max(r, dist(s.x, s.y, cx, cy));
    // eye space: a group that holds enough empty territory of its own around it is alive, as in Go
    let eye = 0; const R = r + 30, t0x = Math.floor((cx - R) / TC), t1x = Math.floor((cx + R) / TC), t0y = Math.floor((cy - R) / TC), t1y = Math.floor((cy + R) / TC);
    for (let ty = Math.max(0, t0y); ty <= Math.min(TH - 1, t1y); ty++) for (let tx = Math.max(0, t0x); tx <= Math.min(TW - 1, t1x); tx++) if (G.settled[ty * TW + tx] === tm && (tx * TC + TC / 2 - cx) ** 2 + (ty * TC + TC / 2 - cy) ** 2 < R * R) {
      // as in Go, the ground the stones stand on is not an eye: only empty land of our own counts
      const px = tx * TC + TC / 2, py = ty * TC + TC / 2; let occ = false;
      forNear(px, py, 24, (o) => { if (!occ && o.team === tm && (o.x - px) ** 2 + (o.y - py) ** 2 < 24 * 24) occ = true; });
      if (!occ) eye++;
    }
    if (eye >= CFG.eyeCells) { for (const s of gp) { s.atari = 0; s.eyed = G.time; } continue; }
    // (an enemy closes a side up to CFG.closeReach beyond the group's edge that way: 70 asked a hand-drawn ring to be
    // within a soldier or two of the line shown, and one drawn a little wide caught nothing)
    // how far the group reaches in each of eight directions: a side is closed only by enemies standing on its outside. A ring
    // of our soldiers around an enemy clump is not in danger from the clump it holds (before, the clump inside closed every
    // side of the ring as well, and both were taken together)
    // (the middle distance of our soldiers that way, not the farthest, so a straggler running ahead does not hide an enemy)
    const ext = grpExt; for (let k = 0; k < 8; k++) grpD[k].length = 0;
    for (const s of gp) grpD[sector8(s.x - cx, s.y - cy)].push(dist(s.x, s.y, cx, cy));
    for (let k = 0; k < 8; k++) { const a = grpD[k]; if (!a.length) { ext[k] = r * 0.5; continue; } a.sort((p, q) => p - q); ext[k] = Math.max(r * 0.5, a[a.length >> 1]); }
    let enemy = 0;
    const reach = CFG.closeReach; forNear(cx, cy, r + reach, (o) => { if (o.team === tm) return; const d = dist(o.x, o.y, cx, cy); if (d > r + reach) return; const k = sector8(o.x - cx, o.y - cy); if (d < ext[k] - 8 || d > ext[k] + reach) return; enemy |= 1 << k; });
    let blocked = enemy;
    // the river, the water and the board's margin (where no seal or line can go) all close a side
    for (let k = 0; k < 8; k++) { if (blocked & (1 << k)) continue; const a = -Math.PI + (k + 0.5) * Math.PI / 4, px = cx + Math.cos(a) * (ext[k] + 30), py = cy + Math.sin(a) * (ext[k] + 30); if (!walkable(px, py) || px < 30 || py < 30 || px > W - 30 || py > H - 30) blocked |= 1 << k; }
    G.groups.push({ team: tm, x: cx, y: cy, r, n: gp.length, blocked });
    const prev = gp.reduce((m, s) => Math.max(m, s.atari), 0);
    if (bits(blocked) === 8 && bits(enemy) >= 5) {
      const a = prev + 0.5; for (const s of gp) s.atari = a;
      if (prev === 0 && gp.length >= 4 && G.time - (G.atariCue || -9) > 3) {
        G.atariCue = G.time; const mine = !AU.isFoe(tm);
        AU.atari(mine, panOf(cx));
        if (mine && G.mode === 'ai') toast(t('atari', { n: gp.length }));
      }
      G.ataris.push({ team: tm, x: cx, y: cy, r: r + 22, prog: a / 1.5 });
      if (a >= 1.5 && !G.truce) caught.push(gp); // (a lesson's truce: nobody falls (true), or they fight but nobody is taken whole ('fight'))
    } else for (const s of gp) s.atari = 0;
  }
  for (const gp of caught) {
    const set = new Set(gp), tm = gp[0].team; let cx = 0, cy = 0;
    for (const s of gp) { cx += s.x; cy += s.y; splash(s.x, s.y, INK, 4, 2.5, 1.1); splash(s.x, s.y, TEAMS[tm].col, 2, 2, 0.9); }
    G.soldiers = G.soldiers.filter((s) => !set.has(s)); G.captured += gp.length;
    // captured soldiers are prisoners: a point each for the captor, as in Go, plus ki
    if (1 - tm === 1 && gp.length >= 6) oppSays('capture');
    const d0 = leadDiff();
    G.prisoners[1 - tm] += gp.length; G.sides[1 - tm].ki = Math.min(CFG.kiMax, G.sides[1 - tm].ki + gp.length * 1.2);
    AU.capture(gp.length, panOf(cx / gp.length), AU.isFoe(1 - tm));
    captureFx(1 - tm, gp.length, cx / gp.length, cy / gp.length, d0, leadDiff());
  }
}

// ===================================================================== simulation step
// rivals speak: a line on screen always, and a recorded voice when assets/voice/opp has one for this language
const OPPV = {}; let voiceIndex = null;
fetch('./assets/voice/opp/index.json').then((r) => r.ok ? r.json() : []).then((a) => { voiceIndex = new Set(a); }).catch(() => { voiceIndex = new Set(); });
function loadOppVoice(opp) {
  const owner = G;
  for (const k in OPPV) delete OPPV[k];
  if (!opp || !AU.ctx || !voiceIndex) return;
  for (const line of ['hello', 'win', 'lose', 'draw', 'capture', 'kinghit', 'danger', 'plan', 'read', 'pincer', 'last', 'remember']) {
    const f = `${opp.id}-${line}-${getLang()}.mp3`; if (!voiceIndex.has(f)) continue;
    fetch('./assets/voice/opp/' + f).then((r) => r.arrayBuffer()).then((b) => AU.ctx.decodeAudioData(b)).then((buf) => { if (G === owner) OPPV[line] = buf; }).catch(() => {});
  }
}
function playOppVoice(line) {
  AU.speak(OPPV[line], 0.9, G && G.opp && G.opp.id === 'gisin' ? 0.3 : 0.06, { maxWait: 3 }); // 기신 speaks from the mist
}
// the rival's words, shown and spoken together. While someone else is speaking, or a lesson is showing a gesture, he
// waits his turn (up to about eight seconds, then lets it go), so his line never lands as a bare caption over 박 훈장
function oppSays(line, tries) {
  if (!G || !G.opp || AUTOPLAY || G.mode !== 'ai' || G.over) return;
  const said = G.oppSaid || (G.oppSaid = {});
  if (line !== 'hello' && G.time - (said.any === undefined ? -99 : said.any) < 12) return;
  const busy = AU.voiceWait() > 0.2 || tutorBusy() || (G.scen && G.scen.coach && (G.frozen || (G.slow || 1) < 1 || (G.tutor && G.tutor.sticky)));
  if (busy) { if ((tries || 0) < 16) G.life.later(() => oppSays(line, (tries || 0) + 1), 500); return; }
  said.any = G.time; said[line] = (said[line] || 0) + 1;
  toast(`${on(G.opp, 'name')}: “${on(G.opp, line)}”`); playOppVoice(line);
}
function update(dt) {
  if (NET.role === 'guest') { netGuestTick(dt); return; }
  if (NET.role === 'host') { NET.rec = true; try { updateGame(dt); } finally { NET.rec = false; } return; }
  updateGame(dt);
}
function updateGame(dt) {
  if (G && G.opp && !G.over) { // the rival reacts to the king fights
    const said = G.oppSaid || {};
    if (G.sides[0].king.hp < 70 && !said.kinghit) oppSays('kinghit');
    if (G.sides[1].king.hp < 40 && !said.danger) oppSays('danger');
  }
  G.time += dt;
  if (G.over) return;
  if (snapOn() && G.time - (G.snapT ?? -99) >= SNAP_EVERY) takeSnap();
  if (!(G.scen && G.scen.free) || G.clockOn) G.timeLeft -= dt; // drills have no clock (nothing to lose while learning a gesture) until one starts it
  // Anchor a new board to the music, then advance by elapsed beats only. Audio keeps
  // running in menus and during replay selection. Never settle those skipped columns.
  const audio = AU.running() && SPEEDUP === 1 ? Math.max(0, AU.clockTime()) : null;
  if (audio !== null && G.sweepCol < 0) G.clock = audio;
  else {
    const elapsed = audio !== null && G.audioAt != null ? audio - G.audioAt : dt;
    G.clock += elapsed >= 0 && elapsed <= 0.1 ? elapsed : dt;
  }
  G.audioAt = audio;
  const step = Math.floor(G.clock / SIXTEENTH);
  if (G.lastStep < 0 || step < G.lastStep || step - G.lastStep > 64) G.lastStep = step;
  if (step > G.lastStep) { const n = Math.min(step - G.lastStep, 4); for (let i = 0; i < n; i++) tick16(G.lastStep + i + 1); G.lastStep = step; }
  const sweepU = (G.clock / (SIXTEENTH * SWEEP)) % 1, col = Math.min(TW - 1, Math.floor(sweepU * TW));
  if (G.sweepCol < 0 || G.noSweep) G.sweepCol = col;
  let guard = 0;
  while (G.sweepCol !== col && guard++ < TW) { G.sweepCol = (G.sweepCol + 1) % TW; settleColumn(G.sente ? TW - 1 - G.sweepCol : G.sweepCol); if (G.sweepCol === TW - 1) { updateFlags(); showGain(); for (const tm of [0, 1]) if (G.passNew[tm] >= (AU.isFoe(tm) ? 90 : 60)) AU.bloom(tm, G.passNew[tm]); G.passNew = [0, 0]; } } // a bloom for a wide field taken in one pass, not for every pass
  G.sweepX = G.sente ? (1 - sweepU) * W : sweepU * W;
  // the golden line is shown only while it moves on steadily: at the start of a game, and whenever the beat clock jumps
  // (the game's music taking over from the menu's, or a rival's music still loading the first time he is met), it is
  // hidden for a moment instead of flashing at one spot and leaping to another
  { const u0 = G.sweepU; G.sweepU = sweepU; let du = u0 === undefined ? 1 : sweepU - u0; if (du < -0.5) du += 1; if (du < 0 || du > 0.06) G.sweepHold = 0.6; G.sweepHold = G.noSweep ? 0.3 : Math.max(0, (G.sweepHold === undefined ? 0.8 : G.sweepHold) - dt); }
  for (let c = 0; c < TN; c++) if (G.fresh[c] > 0) G.fresh[c] = Math.max(0, G.fresh[c] - dt * 0.5); // ink dries over two seconds behind the line

  for (const sd of G.sides) {
    sd.cool = Math.max(0, sd.cool - dt / (G.slow || 1)); // the hand's pause after a seal runs on real time, also in a lesson's slow motion
    sd.ki = Math.min(CFG.kiMax, sd.ki + kiRate(sd) * dt * (G.scen && G.scen.kiMul ? G.scen.kiMul[sd.team] : 1));
  }
  // a mission's 훈수 button stirs once the player has sat a while over the board without finding the move
  if (G.scen && G.scen.mission && !HEADLESS) document.body.classList.toggle('nudge', !G.hinted && !G.scState.ms && G.time > 15 && G.time - lastActAt > 10);
  if (G.scen) { const A = scenarioAPI(); if (G.scen.tick) G.scen.tick(A); const r = G.scen.check(A); if (r && !G.over) { if (G.scen.mission) { if (!G.scState.ms) missionEnds(r); } else { endScenario(r); return; } } }
  for (const tm of [0, 1]) if (G.ai[tm].lv && G.ai[tm].lv.reads && (tm === 1 ? G.mode === 'ai' && G.aiOn : AUTOPLAY)) readMoves(tm);
  // when the computer plays both sides, neither may always move first within a frame
  G.flip = !G.flip;
  for (const tm of G.flip ? [1, 0] : [0, 1]) { if (tm === 1 && G.mode === 'ai' && G.aiOn) aiThink(1, dt); if (tm === 0 && (AUTOPLAY || PILOT.on)) aiThink(0, dt); }

  rebuildHash();
  G.fieldT -= dt; if (G.fieldT <= 0) { G.fieldT = 0.2; if (G.fieldJob % 2 === 0) rebuildDensity(); refreshField(G.fieldJob % 2); G.fieldJob++; }
  G.threatT -= dt; if (G.threatT <= 0) { G.threatT = 0.4; rebuildThreat(); }
  G.terrT -= dt; if (G.terrT <= 0) { G.terrT = 0.25; computeTerritory(); buildReserve(); }
  G.groupT -= dt; if (G.groupT <= 0) { G.groupT = 0.5; checkGroups(); rebuildHash(); }
  updateSquads(dt); mindSample(dt);

  // finger command: soldiers within reach of the finger gather there; far ones carry on
  // (the computer only gathers soldiers already across the river, so its home walls stay put)
  for (const tm of [0, 1]) {
    const c = G.cmds[tm]; if (!c || c.move) continue;
    c.recruitT -= dt; if (c.recruitT > 0) continue; c.recruitT = 0.2;
    for (const s of G.soldiers) if (s.team === tm && s.mode !== 'cmd' && s.mode !== 'guard' && !(c.ai && !c.full && (s.mode === 'charge' || s.mode === 'free' || sideOf(s.x, s.y) === tm)) && dist(s.x, s.y, c.x, c.y) < (c.r || CFG.cmdR) * Math.max(0.3, c.grow == null ? 1 : c.grow)) { s.mode = 'cmd'; const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 50; s.cox = Math.cos(a) * r; s.coy = Math.sin(a) * r; s.flash = 0.25; c.n++; }
  }

  // kings: move to the safest nearby spot, never through enemy soldiers
  for (const sd of G.sides) {
    const k = sd.king; k.ph += dt; k.plan -= dt; k.hitT = Math.max(0, k.hitT - dt);
    if (G.kingHeld && sd.team === 0) { k.tx = k.x; k.ty = k.y; k.plan = 0.2; }
    const enemyD = G.threat[1 - sd.team], friendD = G.threat[sd.team], nearE = enemyD[cellIndex(k.x, k.y)] * CELL;
    if (k.plan <= 0) {
      k.plan = nearE < 220 ? 0.35 : 1.4; let best = -1e9;
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * 6.28, r = i === 0 ? 0 : 40 + Math.random() * (nearE < 220 ? 160 : 110);
        const tx = (i < 20 ? k.x : k.hx) + Math.cos(a) * r, ty = (i < 20 ? k.y : k.hy) + Math.sin(a) * r;
        if (!walkable(tx, ty) || sideOf(tx, ty) !== sd.team || dist(tx, ty, k.hx, k.hy) > 300 || gridT(tx, ty) === T.FORD) continue;
        const ci = cellIndex(tx, ty);
        const s = Math.min(enemyD[ci] * CELL, 320) * 1.3 - Math.min(friendD[ci] * CELL, 200) * 0.5 - dist(tx, ty, k.hx, k.hy) * 0.35 - dist(tx, ty, k.x, k.y) * 0.15 + Math.random() * 25;
        if (s > best) { best = s; k.tx = tx; k.ty = ty; }
      }
    }
    const dx = k.tx - k.x, dy = k.ty - k.y, l = Math.hypot(dx, dy), sp = (nearE < 220 ? CFG.kingSpeed : 13) * SPEED[gridT(k.x, k.y)] * dt; // (a fleeing king runs no faster than soldiers: a charge can catch him)
    if (l > 2) {
      const base = Math.atan2(dy, dx);
      for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5]) {
        const nx = k.x + Math.cos(base + off) * Math.min(sp, l), ny = k.y + Math.sin(base + off) * Math.min(sp, l);
        if (!walkable(nx, ny)) continue;
        let blocked = false; forNear(nx, ny, 14, (s) => { if (s.team !== sd.team && dist(s.x, s.y, nx, ny) < 13) blocked = true; });
        if (blocked) continue;
        k.vx = (nx - k.x) / dt; k.vy = (ny - k.y) / dt; k.x = nx; k.y = ny; break;
      }
    } else { k.vx *= 0.8; k.vy *= 0.8; }
    k.mask = sectorMask(k.x, k.y, CFG.kingR, 1 - sd.team);
    // as with stones in Go, the river and the edge of the board also take away the king's liberties
    let wall = 0; for (let j = 0; j < 8; j++) { const a = -Math.PI + (j + 0.5) * Math.PI / 4; if (!walkable(k.x + Math.cos(a) * CFG.kingR * 0.8, k.y + Math.sin(a) * CFG.kingR * 0.8)) wall |= 1 << j; }
    k.sectors = bits(k.mask); k.blocked = bits(k.mask | wall);
  }

  // soldiers
  let fights = 0;
  const kos = [];
  for (const s of G.soldiers) {
    s.born += dt; s.flash = Math.max(0, s.flash - dt); s.rethink -= dt;
    const mySide = G.sides[s.team], foeKing = G.sides[1 - s.team].king, myKing = mySide.king;
    if (s.rethink <= 0) {
      s.rethink = 1.5 + Math.random() * 1.5;
      // chargers still on home ground turn back when their king is threatened
      const kThreat = G.threat[1 - s.team][cellIndex(myKing.x, myKing.y)] * CELL;
      if (s.mode === 'charge' && sideOf(s.x, s.y) === s.team && kThreat < 220 && dist(s.x, s.y, myKing.x, myKing.y) < 260) { s.mode = 'guard'; s.autoGuard = true; }
      else if (s.mode === 'guard' && s.autoGuard && kThreat > 320) { s.mode = 'charge'; s.autoGuard = false; }
    }
    let nearE = null, nd2 = CFG.aggro * CFG.aggro, sx = 0, sy = 0, e = 0, f = 1, touching = null;
    // the neighbour search written out in place: a callback here would box sx, sy and nd2 on every soldier, every step
    const R = CFG.fightR, bx0 = clamp(((s.x - R) / HASH) | 0, 0, HW - 1), bx1 = clamp(((s.x + R) / HASH) | 0, 0, HW - 1), by0 = clamp(((s.y - R) / HASH) | 0, 0, HH - 1), by1 = clamp(((s.y + R) / HASH) | 0, 0, HH - 1);
    for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) { const bk = buckets[by * HW + bx]; for (let bi = 0; bi < bk.length; bi++) {
      const o = bk[bi]; if (o === s) continue;
      const dx = o.x - s.x, dy = o.y - s.y, d2 = dx * dx + dy * dy;
      if (o.team !== s.team) {
        if (d2 < nd2) { nd2 = d2; nearE = o; }
        if (d2 < CFG.fightR * CFG.fightR) e++;
        if (d2 < CFG.contactR * CFG.contactR) touching = o;
        if (d2 < 12 * 12 && d2 > 1e-4) { const d = Math.sqrt(d2); sx -= dx / d * (12 - d) * 1.3; sy -= dy / d * (12 - d) * 1.3; }
      } else {
        if (d2 < CFG.fightR * CFG.fightR) f++;
        if (d2 < CFG.sepR * CFG.sepR && d2 > 1e-4) { const d = Math.sqrt(d2); sx -= dx / d * (CFG.sepR - d); sy -= dy / d * (CFG.sepR - d); }
      }
    } }
    let mx = 0, my = 0, spd = 1;
    if (touching) {
      // clash: press a little, sidestep, maybe fall. Numbers, encirclement, high ground and terrain all count.
      fights++; s.engaged = 0.4;
      const d = Math.sqrt(nd2) || 1, ux = (nearE.x - s.x) / d, uy = (nearE.y - s.y) / d;
      mx = ux * 0.25 - uy * s.dodge * 0.8; my = uy * 0.25 + ux * s.dodge * 0.8;
      if (Math.random() < 0.02) s.dodge = -s.dodge;
      const tt = gridT(s.x, s.y), hs = groundY(s.x, s.y), he = groundY(nearE.x, nearE.y);
      let p = CFG.koBase * (e / (e + f)) * dt;
      if (bits(sectorMask(s.x, s.y, 28, 1 - s.team)) >= 5) p *= CFG.encircleMul;
      p *= tt === T.FOREST ? 0.7 : tt === T.FORD ? 1.5 : tt === T.MOUNT ? 0.85 : 1;
      p *= he - hs > 0.8 ? 1.3 : hs - he > 0.8 ? 0.75 : 1;
      if (s.mode === 'charge' && f >= 8) p *= 0.7; // a charging column keeps its momentum
      // home ground: as in Go, a framework is hard to invade. Soldiers on their own settled land stand firmer, on the rival's they fall sooner
      { const own = G.settled[tIndex(s.x, s.y)]; if (own === s.team) p *= CFG.homeDef; else if (own === 1 - s.team) p *= CFG.foeDef; }
      if (G.truce !== true && Math.random() < p) kos.push(s);
      if (Math.random() < 0.5 * dt) { s.flash = 0.12; if (G.budget.clash-- > 0) AU.clash(s.team, panOf(s.x)); emit(toX((s.x + nearE.x) / 2), groundY(s.x, s.y) + 1, toZ((s.y + nearE.y) / 2), (Math.random() - 0.5) * 3, 2 + Math.random() * 2, (Math.random() - 0.5) * 3, 0.35, INK, 0.5); if (Math.random() < 0.6) inkMark(1, (s.x + nearE.x) / 2, (s.y + nearE.y) / 2, 2.6 + Math.random() * 1.4, (Math.random() - 0.5) * 2.6, INK); }
    } else {
      s.engaged = Math.max(0, s.engaged - dt);
      MV[0] = 0; MV[1] = 0; MV[2] = 1; // the steering of this step, in a scratch array (locals written from a helper would be boxed)
      if (s.mode === 'guard') {
        if (nearE && dist(nearE.x, nearE.y, myKing.x, myKing.y) < 240) steerTo(s, nearE.x, nearE.y);
        else { const d = dist(s.x, s.y, myKing.x, myKing.y); if (d > 70) steerTo(s, myKing.x, myKing.y); else if (d < 30) { MV[0] = (s.x - myKing.x) / (d || 1) * 0.5; MV[1] = (s.y - myKing.y) / (d || 1) * 0.5; } else { MV[0] = -(s.y - myKing.y) / d * 0.25; MV[1] = (s.x - myKing.x) / d * 0.25; } }
      } else if (s.mode === 'wall') {
        s.march = false;
        if (dist(s.x, s.y, s.ax, s.ay) > 4) steerTo(s, s.ax, s.ay, 30);
      } else if (s.mode === 'hold') {
        // an attack-move: on the way, any enemy within reach of the soldier is fought; the march goes on once it is down
        if (s.atk && dist(s.x, s.y, s.ax, s.ay) < 12) s.atk = false;
        if (s.march && !s.atk && (dist(s.x, s.y, s.ax, s.ay) < 12 || (nearE && nd2 < 30 * 30))) s.march = false;
        if (s.atk && nearE && nd2 < ATK_R * ATK_R) steerTo(s, nearE.x, nearE.y);
        else if (nearE && dist(nearE.x, nearE.y, s.ax, s.ay) < 65) steerTo(s, nearE.x, nearE.y);
        else if (dist(s.x, s.y, s.ax, s.ay) > 5) {
          // a moved band walking to its new place goes round by a bridge or the ford when the river is in the way
          const fd = marchDir(s, s.ax, s.ay, s.mf);
          if (!fd) steerTo(s, s.ax, s.ay, 30); else { MV[0] = fd[0]; MV[1] = fd[1]; }
        } else { s.mf = null; MV[0] = Math.cos(G.time * 0.7 + s.ph) * 0.12; MV[1] = Math.sin(G.time * 0.9 + s.ph) * 0.12; }
      } else if (s.mode === 'free') {
        // a squad soldier: fight what is close, otherwise keep its place in the squad
        const sq = G.squadById.get(s.sq);
        if (!sq) s.mode = 'charge';
        else if (nearE && nd2 < (sq.plan && (sq.plan.kind === 'rally' || sq.plan.kind === 'join') ? 30 : 48) ** 2) steerTo(s, nearE.x, nearE.y);
        else {
          const [tx, ty, far] = squadSlot(s, sq);
          if (far && sq.field) { const fd = flowDir(sq.field, s.x, s.y); MV[0] = fd[0]; MV[1] = fd[1]; }
          else { const d = dist(s.x, s.y, tx, ty); if (d > 3) { if (walkable(s.x + (tx - s.x) / d * 18, s.y + (ty - s.y) / d * 18)) steerTo(s, tx, ty, 20); else { const fd = flowDirTo(s, tx, ty); MV[0] = fd[0]; MV[1] = fd[1]; } } }
        }
      } else if (s.mode === 'cmd') {
        const c = G.cmds[s.team];
        if (!c) s.mode = 'hold';
        else if (nearE && nd2 < 26 * 26) steerTo(s, nearE.x, nearE.y);
        // a band being moved waits while the finger is still down (the ring shows where it will go) and sets off when it
        // lifts, as an order in other strategy games; other gatherings walk to the spot at once
        else if (c.move) { MV[0] = Math.cos(G.time * 0.7 + s.ph) * 0.12; MV[1] = Math.sin(G.time * 0.9 + s.ph) * 0.12; }
        else { const tx = c.x + s.cox, ty = c.y + s.coy, fd = marchDir(s, tx, ty, null); if (!fd) steerTo(s, tx, ty, 30); else { MV[0] = fd[0]; MV[1] = fd[1]; } }
      } else {
        // charge: surround the enemy king, each soldier taking its own side of him
        const od = dist(s.x, s.y, foeKing.x, foeKing.y);
        if (od < 110) steerTo(s, foeKing.x + Math.cos(s.ph) * 21, foeKing.y + Math.sin(s.ph) * 21);
        else { const fd = flowDir(G.fields[s.team], s.x, s.y); MV[0] = fd[0]; MV[1] = fd[1]; }
        if (nearE && nd2 < 30 * 30) { const d = Math.sqrt(nd2), ux = (nearE.x - s.x) / d, uy = (nearE.y - s.y) / d; if (ux * MV[0] + uy * MV[1] > 0.3) { MV[0] = MV[0] * 0.4 + ux * 0.6; MV[1] = MV[1] * 0.4 + uy * 0.6; } }
      }
      mx = MV[0]; my = MV[1]; spd = MV[2];
    }
    const sw = Math.sin(G.time * 8 + s.ph) * 0.3, base = CFG.speed * SPEED[gridT(s.x, s.y)] * spd * (s.mode === 'cmd' || s.march ? CFG.march : s.mode === 'charge' || (s.mode === 'free' && (G.squadById.get(s.sq) || 0).force) ? CFG.run : 1); // an order is marched and a charge run, not walked
    const tvx = (mx - my * sw) * base + sx * 5, tvy = (my + mx * sw) * base + sy * 5;
    s.vx += (tvx - s.vx) * Math.min(1, dt * 7); s.vy += (tvy - s.vy) * Math.min(1, dt * 7);
    const h0 = groundY(s.x, s.y), nx0 = s.x + s.vx * dt, ny0 = s.y + s.vy * dt, h1 = groundY(nx0, ny0);
    const slow = 1 / (1 + Math.max(0, (h1 - h0) / Math.max(0.01, Math.hypot(s.vx, s.vy) * dt / 10)) * 0.8);
    const nx = s.x + s.vx * dt * slow, ny = s.y + s.vy * dt * slow;
    stepTo(MAP, s, nx, ny);
    if (Math.abs(s.vx) + Math.abs(s.vy) > 3) s.yaw = Math.atan2(s.vx, s.vy);
  }

  // kings lose HP to enemy soldiers touching them; the more sides are covered, the faster. Both kings take their harm
  // before either fall is judged, so neither side wins by being looked at first
  const fallen = [];
  for (const sd of G.sides) {
    const k = sd.king; let att = 0, def = 0;
    // pressure: enemies inside the ring outnumbering the defenders; touching soldiers count double
    // an enemy standing inside the king's own territory has jumped into a framework: it presses at half strength
    forNear(k.x, k.y, CFG.kingR, (s) => { const d = dist(s.x, s.y, k.x, k.y); if (d > CFG.kingR) return; if (s.team !== sd.team) { att += (d < 27 ? 2 : 1) * (G.settled[tIndex(s.x, s.y)] === sd.team ? CFG.homeAtt : 1); if (d < 27 && Math.random() < 0.1 * dt) kos.push(s); } else def++; });
    // the king is a stone with eight liberties: no harm until half of them are taken, fastest when fully surrounded (atari)
    const B = k.blocked || 0, eff = k.sectors >= 3 ? Math.max(0, att - def * 0.8) : 0, mul = B >= 8 ? 2.6 : B >= 6 ? 1.2 : B >= 4 ? 0.45 : 0;
    k.dps = Math.min(CFG.kingDpsMax, eff * 0.5 * mul); // even a full ring needs several seconds, so the defender can answer
    if (k.dps > 0) {
      k.hp = Math.max(0, k.hp - k.dps * dt); k.hitT = 0.15; AU.kingHit(!AU.isFoe(sd.team), panOf(k.x));
      if (Math.random() < dt * 6) splash(k.x, k.y, TEAMS[sd.team].col, 1, 2, 0.6);
      if (G.time - k.alarmAt > 2.5) { k.alarmAt = G.time; if (sd.team === ME || G.mode === '2p') { AU.alarm(); if (k.hp < 70) AU.say('king-danger', 9); } else if (NET.role === 'host') NET.ev.push(['alarm', k.hp < 70 ? 1 : 0]); }
    }
    if (k.hp <= 0) fallen.push(sd.team);
  }
  if (kos.length) {
    const gone = new Set(kos);
    // the first time our own soldiers fall in numbers inside the rival's land, say why
    if (G.mode === 'ai' && !G.scen) { let n = 0; for (const s of gone) if (s.team === 0 && G.settled[tIndex(s.x, s.y)] === 1) n++; if (n) { G.foeKos = (G.foeKos || 0) + n; if (G.foeKos >= 8) hintOnce('foeLand', t('hint.foeLand'), 2); } }
    for (const s of gone) { splash(s.x, s.y, INK, 5, 2.5, 0.9); splash(s.x, s.y, TEAMS[s.team].col, 3, 2, 0.8); inkMark(0, s.x, s.y, 2.2 + Math.random() * 1.5, Math.random() * 6.28, TEAMS[s.team].dark); AU.die(s.team, panOf(s.x)); const o = G.sides[1 - s.team]; o.ki = Math.min(CFG.kiMax, o.ki + 0.5); }
    G.soldiers = G.soldiers.filter((s) => !gone.has(s));
  }
  G.fightRate += (fights - G.fightRate) * Math.min(1, dt * 1.2);
  // (bends toward its top instead of hitting it: a full board used to sit at 1 from the first minute to the last)
  AU.intensity = clamp(0.15 + 0.6 * G.fightRate / (G.fightRate + 30) + G.soldiers.length / 2400 + (G.timeLeft < 30 ? 0.3 : 0), 0.15, 1);
  AU.climax = G.timeLeft < 30; AU.countdown = G.timeLeft < 10;
  // situational cues: first big clash, danger music, lead changes, full ki, minute marks
  if (G.fightRate > 4 && G.time - (G.battleAt || -99) > 25) { G.battleAt = G.time; AU.battleOpen(); }
  const me = G.mode === 'ai' && !AUTOPLAY ? 0 : -1;
  AU.tension = me === 0 ? (G.sides[0].king.hp < 50 || G.ataris.some((a) => a.team === 0) ? 1 : 0) : (Math.min(G.sides[0].king.hp, G.sides[1].king.hp) < 40 ? 1 : 0);
  const lead = G.score[0] === G.score[1] ? -1 : G.score[0] > G.score[1] ? 0 : 1;
  if (lead >= 0 && lead !== G.leader && G.time > 20 && Math.abs(G.score[0] - G.score[1]) > 15) { if (G.leader !== undefined && G.leader >= 0) AU.leadChange(me < 0 || lead === me); G.leader = lead; }
  else if (G.leader === undefined && lead >= 0) G.leader = lead;
  if (me === 0) { const full = G.sides[0].ki >= CFG.kiMax - 0.01; if (full && !G.kiWasFull) AU.kiFull(); G.kiWasFull = full; }
  for (const mark of [120, 60]) if (G.timeLeft < mark && (G.markDone || 999) > mark) { G.markDone = mark; AU.timeMark(false); toast(t('minLeft', { m: mark / 60 })); }
  if (G.timeLeft < 30 && !G.warned30b) { G.warned30b = true; AU.timeMark(true); }
  if (G.timeLeft < 30 && !G.warned30) { G.warned30 = true; toast(t('sec30')); }

  G.terr = [0, 0]; G.enc = [0, 0]; for (let c = 0; c < TN; c++) { const s = G.settled[c]; if (s >= 0) { G.terr[s]++; if (G.encl[c]) G.enc[s]++; } }
  G.score = scoreNow();
  for (const b of G.barracks) { b.t += dt; if (b.queue <= 0) b.fade += dt; }
  G.barracks = G.barracks.filter((b) => { if (b.fade < 2.5) return true; scene.remove(b.mesh); disposeGroup(b.mesh); if (b.stroke) { scene.remove(b.stroke); disposeGroup(b.stroke); } return false; });
  for (const fl of G.flags) { if (fl.dying) fl.rise -= dt * 1.5; else fl.rise = Math.min(1, fl.rise + dt * 1.6); }
  G.flags = G.flags.filter((fl) => { if (!fl.dying || fl.rise > 0) return true; scene.remove(fl.mesh); disposeGroup(fl.mesh); return false; });
  // Use this frame's settled land and surviving soldiers for both the verdict and the result table.
  // one king down: its side has lost. Both in the same moment: neither king decides it, the board does (land and
  // prisoners, dead stones taken off, as when the time runs out; a tie is a draw). A fallen king also goes before the
  // clock running out in the same moment
  if (!G.over && fallen.length === 1) endGame(1 - fallen[0], 'king');
  else if (!G.over && fallen.length === 2) endByCount('kings');
  else if (G.timeLeft <= 0 && !G.over) endByCount('score');
  updateHud();

}
// commanded soldiers far from the finger walk the cheapest way there using a quick local steer
// steer soldier s toward (tx, ty), writing the direction (and a slow-down near the end, if slowR) into MV
const MV = new Float64Array(3);
function steerTo(s, tx, ty, slowR) { const dx = tx - s.x, dy = ty - s.y, d = Math.sqrt(dx * dx + dy * dy); if (d < 2) return; MV[0] = dx / d; MV[1] = dy / d; if (slowR) MV[2] = clamp(d / slowR, 0.15, 1); }
function flowDirTo(s, tx, ty) {
  const d = dist(s.x, s.y, tx, ty), ux = (tx - s.x) / d, uy = (ty - s.y) / d;
  for (const off of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) { const c = Math.cos(off), sn = Math.sin(off), vx = ux * c - uy * sn, vy = ux * sn + uy * c; if (walkable(s.x + vx * 24, s.y + vy * 24)) return [vx, vy]; }
  return [ux, uy];
}

// ===================================================================== 승부처: a lost rival game played again from where it turned
// Every few seconds of a rival game the whole board is copied (soldiers, land, ki, both minds; not the 3D objects, which are
// made again). After a loss the result names the moment the game turned (the king last whole before he fell, the last lead,
// or the biggest swing) and offers to play on from just before it. Such a replay is practice: no record, stars or memory.
const SNAP_EVERY = 4, SNAP_SKIP = new Set(['life', 'tap', 'holds', 'fieldCache', 'fields', 'dens', 'threat', 'tutor', 'scen', 'scState', 'opp', 'squadById', 'cmds', 'groups', 'ataris', 'readyAt', 'sel', 'pickFx', 'audioAt', 'chargeFx', 'denyFx', 'atkCue']);
let SNAPS = [], TURN = null;
const snapOn = () => G.mode === 'ai' && !!G.opp && !G.scen && !G.replay && !AUTOPLAY;
function cloneVal(v, memo, keep) {
  if (v === null || typeof v !== 'object' || keep.has(v)) return v;
  if (v.isObject3D || v.isMaterial || v.isTexture || v.isBufferGeometry) return null;
  let c = memo.get(v); if (c !== undefined) return c;
  if (ArrayBuffer.isView(v)) { c = v.slice(); memo.set(v, c); return c; }
  if (Array.isArray(v)) { c = new Array(v.length); memo.set(v, c); for (let i = 0; i < v.length; i++) c[i] = cloneVal(v[i], memo, keep); return c; }
  if (v instanceof Map) { c = new Map(); memo.set(v, c); for (const [k, x] of v) c.set(cloneVal(k, memo, keep), cloneVal(x, memo, keep)); return c; }
  if (v instanceof Set) { c = new Set(); memo.set(v, c); for (const x of v) c.add(cloneVal(x, memo, keep)); return c; }
  const pr = Object.getPrototypeOf(v); if (pr !== Object.prototype && pr !== null) return v;
  c = {}; memo.set(v, c); for (const k of Object.keys(v)) c[k] = cloneVal(v[k], memo, keep); return c;
}
// the board as it stands, as a copy that lives on its own (skip: what is left out)
function copyBoard(skip = SNAP_SKIP) {
  const keep = new Set([G.opp]); for (const a of G.ai) { keep.add(a.sty); if (a.mind) keep.add(a.mind); }
  const src = {}; for (const k of Object.keys(G)) if (!skip.has(k)) src[k] = G[k];
  const st = cloneVal(src, new Map(), keep);
  // The hand and its Three.js rings do not travel back with the board. Return only the
  // uncommitted cost to the copy. Queued soldiers still belong to their barracks.
  for (const h of G.holds.values()) returnKi(st.sides, h);
  for (const s of st.soldiers) {
    s.sel = false;
    if (s.mode === 'cmd') { s.mode = 'hold'; s.ax = s.x; s.ay = s.y; s.march = false; s.mf = null; }
  }
  return st;
}
function takeSnap() {
  G.snapT = G.time; const st = copyBoard();
  SNAPS.push({ t: G.time, left: G.timeLeft, diff: G.score[0] - G.score[1], khp: G.sides[0].king.hp, st });
  if (SNAPS.length > 60) SNAPS.shift();
}
// where the rival's soldiers stood against our king when he fell: from the river, from behind, or from the side
function attackDir() {
  const K = G.sides[0].king; let x = 0, y = 0, n = 0;
  for (const s of G.soldiers) if (s.team === 1 && dist(s.x, s.y, K.x, K.y) < 170) { x += s.x - K.x; y += s.y - K.y; n++; }
  if (!n) return 'side';
  const toRiver = Math.sign(riverX(MAP, K.y) - K.x) || 1, ax = x / n * toRiver, ay = y / n;
  return Math.abs(ay) > Math.abs(ax) * 1.2 ? 'side' : ax > 0 ? 'river' : 'back';
}
function findTurn(how) {
  if (SNAPS.length < 3) return null;
  const end = G.time, ok = (s) => end - s.t >= 15 && s.t >= 8; // with time left to change something
  let pick = null, kind = '', m = 0;
  if (how === 'king') { for (let i = SNAPS.length - 1; i >= 0; i--) if (SNAPS[i].khp >= 99 && ok(SNAPS[i])) { pick = SNAPS[i]; kind = 'king'; break; } }
  else {
    // the biggest band of ours taken (ten and more): from a few seconds before it was closed in
    const L = bigLoss();
    if (L && L.n >= 10 && L.at !== undefined) { let best = 1e9; for (const s of SNAPS) { const d = L.at - s.t; if (d >= 5 && d <= 20 && s.t >= 8 && Math.abs(d - 9) < best) { best = Math.abs(d - 9); pick = s; } } if (pick) { kind = 'cap'; m = L.n; } }
    if (!pick) for (let i = SNAPS.length - 1; i >= 0; i--) { const s = SNAPS[i]; if (s.diff >= 10 && ok(s) && end - s.t <= 120) { pick = s; kind = 'lead'; m = s.diff; break; } }
    // otherwise the biggest swing against us within 20 seconds, looked for first while the game was still close
    for (const close of [true, false]) {
      if (pick) break; let best = 0;
      for (let i = 0; i < SNAPS.length; i++) { const s = SNAPS[i]; if (!ok(s) || (close && s.diff < -60)) continue; let low = s.diff; for (let j = i + 1; j < SNAPS.length && SNAPS[j].t - s.t <= 20; j++) low = Math.min(low, SNAPS[j].diff); if (s.diff - low > best) { best = s.diff - low; pick = s; } }
      if (best < 12) pick = null; else { kind = 'swing'; m = best; }
    }
  }
  if (!pick) return null;
  return { snap: pick, kind, m, left: pick.left, lead: G.score[0] - G.score[1], dir: how === 'king' ? attackDir() : '' };
}
function turnText(T) {
  const tl = fmtTime(Math.max(0, T.left));
  if (T.kind === 'king') return t(T.lead > 0 ? 'dm.kingLead' : 'dm.king', { lead: T.lead, dir: t('dm.dir.' + T.dir), t: tl });
  return t(T.kind === 'cap' ? 'dm.cap' : T.kind === 'lead' ? 'dm.lead' : 'dm.swing', { t: tl, m: T.m });
}
function playTurn(T) {
  const opts = lastStart && !lastStart.opts.scenario ? lastStart.opts : G && G.opp ? { opp: G.opp } : null; if (!opts) return;
  AU.init(); newGame('ai', true, Object.assign({}, opts, { replay: true }));
  putBoard(cloneVal(T.snap.st, new Map(), new Set([G.opp]))); // a copy, so the same moment can be played again
  G.replay = { t: T.snap.t };
  toast(t('dm.start', { t: fmtTime(Math.max(0, T.left)) }));
}
// lay a copied board over the one just begun, and make its 3D objects anew
function putBoard(S) {
  const sides = G.sides;
  for (const k of Object.keys(S)) if (k !== 'sides') G[k] = S[k];
  S.sides.forEach((sd, tm) => { const { mesh, ring, ...kRest } = sd.king, { king, ...rest } = sd; Object.assign(sides[tm].king, kRest); Object.assign(sides[tm], rest); });
  G.holds = new Map(); G.cmds = [null, null]; G.groups = []; G.ataris = []; G.fieldCache = new Map();
  G.squadById = new Map(G.squads.map((q) => [q.id, q]));
  for (const b of G.barracks) {
    if (b.anchors) {
      b.mesh = new THREE.Group();
      b.stroke = strokeMesh(b.team, b.path, 1.6); scene.add(b.stroke);
    } else {
      b.mesh = sealMesh(b.team); b.mesh.position.set(toX(b.x), groundY(b.x, b.y) + 0.15, toZ(b.y)); scene.add(b.mesh);
    }
  }
  for (const f of G.flags) { f.mesh = makeBanner(f.team, 5.5); f.mesh.position.set(toX(f.x), groundY(f.x, f.y), toZ(f.y)); scene.add(f.mesh); }
  G.over = null; G.fieldT = 0; G.threatT = 0; G.readyAt = performance.now();
  rebuildDensity(); refreshField(0); refreshField(1); rebuildThreat(); uploadTerritory(); updateHud();
}
// ===================================================================== 둘이서: one device runs the game, the other draws it
// The relay (server/relay.mjs) pairs two devices and names one the 판주. The 판주 plays an ordinary game with no computer
// rival and sends the board 15 times a second; the other device shows what it is sent and sends back what its hand made
// (a seal begun, a seal or a line finished). Moving bands and the charge on the king are not carried yet.
const SNAP_DT = 1 / 15;
// a device that says it is weak is not asked to run the game for both (the relay then names the other one 판주)
const NET_WEAK = (navigator.deviceMemory || 4) <= 2 || (navigator.hardwareConcurrency || 4) <= 2;
function netJoin(code, seat, ticket, how) {
  // through the account server when signed in (NET.base), else an open relay for trying things out
  const url = (NET.base || (Q.get('relay') || ((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.hostname + ':8787')) + '/') + '?room=' + encodeURIComponent(code) + '&v=' + NET_VERSION + (NET_WEAK ? '&pw=0' : '') + (how === 'quick' ? '&quick=1' : how === 'open' ? '&pub=1' : '') + (seat ? '&seat=' + seat : '') + (ticket ? '&ticket=' + encodeURIComponent(ticket) : '');
  NET.code = code; if (!seat) NET.state = 'joining';
  const link = openLink(url, {
    text: (m) => {
      if (NET.link !== link) return;
      // A terminal reply may race the final board. Keep the recorded
      // outcome, but don't offer a rematch at a table that no longer exists.
      if (NET.role && G?.over && ['left', 'lost', 'over', 'error'].includes(m.s)) {
        NET.state = m.s === 'error' ? 'error' : 'left';
        resultOnline();
        return;
      }
      if (m.s === 'joined') { NET.state = 'waiting'; NET.seat = m.seat; if (m.code) NET.code = m.code; toast(t('net.wait')); onlineShow(); }
      else if (m.s === 'ready') { if (G && G.over) { AU.hush(); clearGame(); showScreen(null); } NET.again = null; NET.peerGone = false; NET.kind = m.kind; NET.rating = null; NET.ratingTxt = ''; NET.peerName = m.peer || ''; netStart(m.role, m.seed); NET.startAt = Date.now(); keepSeat(); if (m.peer) G.life.later(() => { if (!G.over) toast(t('n.peer', { nick: m.peer + (m.peerRating ? ' · ' + rankOf(m.peerRating.r, m.peerRating.rd, t) : '') }) + (m.kind === 'quick' ? ' · ' + t('n.ratedGame') : '')); }, 1600); }
      else if (m.s === 'moved') NET.code = m.code;
      else if (m.s === 'rating') netRating(m);
      else if (m.s === 'rejoined' || m.s === 'away' || m.s === 'back') netPeer(m);
      else if (m.s === 'left' || m.s === 'lost') { NET.state = 'left'; if (G && !G.over && NET.role) { showScreen(null); endGame(m.s === 'left' ? ME : 1 - ME, m.s === 'left' ? 'left' : 'lost'); } }
      else if (m.s === 'old') toast(t('n.err.version'));
      else if (m.s === 'again') { if (NET.again !== 'me') { NET.again = 'peer'; toast(t('res.peerAgain')); } if (G && G.over) resultOnline(); }
      else if (m.s === 'gone') { NET.peerGone = true; if (G && G.over) resultOnline(); }
      else if (m.s === 'over') {
        NET.state = 'left';
        if (G && !G.over && NET.role) {
          // The late rejoin has no final board, but the relay may already
          // know the outcome. Don't turn a recorded win/loss into a cut.
          const winner = m.result === 'a' ? 0 : m.result === 'b' ? 1 : -1;
          const how = ['a', 'b', 'draw'].includes(m.result) ? 'recorded' : ['void', 'disputed'].includes(m.result) ? 'recordedVoid' : 'cut';
          endGame(winner, how);
        }
      }
      else if (m.s === 'error') {
        NET.state = 'error';
        // in the middle of a game this means the server no longer knows it (it was restarted): the game is void and nobody lost
        if (G && !G.over && NET.role) { showScreen(null); endGame(-1, 'void'); return; }
        const k = m.why === 'full' ? 'net.full' : m.why === 'login' ? 'n.err.ticket' : m.why === 'self' ? 'n.err.self' : m.why === 'version' ? 'n.err.version' : m.why === 'restart' ? 'n.err.restart' : m.why === 'busy' ? 'n.err.busy' : 'net.fail';
        toast(t(k)); onlineShow(t(k));
      }
      else if (NET.role === 'host') { NET.rec = true; try { netHostInput(m); } finally { NET.rec = false; } }
    },
    bin: (b) => { if (NET.link === link && NET.role === 'guest') netApply(b); },
    // the link broke: during a game the seat is kept for a while, so try to come back
    close: () => {
      if (NET.link !== link || !NET.state || NET.state === 'left' || NET.state === 'error') return;
      if (NET.state === 'waiting' || NET.state === 'joining') { const k = navigator.onLine === false ? 'n.offline' : NET.state === 'joining' ? 'n.err.connect' : 'net.fail'; NET.state = 'closed'; toast(t(k)); onlineShow(t(k)); return; }
      // The result is prepared before its animation finishes. A lost link
      // must also release a player waiting for a rematch during that interval.
      if (G && G.over && NET.role) { NET.peerGone = true; resultOnline(); return; }
      if (!G || !NET.seat) return;
      // try to come back for as long as the server keeps the seat (30 s) and a little more; after that the game cannot be
      // finished from here. Whether it counts as lost is the server's to say (it does, if the server was up all along)
      const now = performance.now(); if (NET.state !== 're') { NET.reAt = now; toast(t('net.retry')); if (NET.role === 'guest' && G && !G.over) netDropHolds(ME); } NET.state = 're';
      if (now - NET.reAt > 36000) { NET.state = 'left'; showScreen(null); endGame(-1, 'cut'); return; }
      setTimeout(() => { if (NET.state === 're' && NET.link === link) netJoin(NET.code, NET.seat); }, 1500);
    },
  });
  NET.link = link;
}
// the server has worked out the new rating after a rated game: say it, and show it under the result
function netRating(m) {
  NET.rating = m; const d = m.after - m.before, txt = NET.ratingTxt = t('n.ratingMsg', { rank: rankOf(m.after, m.rd, t), r: m.after, d: (d >= 0 ? '+' : '') + d });
  if (ACC && ACC.player) ACC.player.rating = { r: m.after, rd: m.rd, games: (ACC.player.rating ? ACC.player.rating.games : 0) + 1 };
  toast(txt); if (G && G.over) $('rNote').textContent = txt; // (the result is filled in at once and shown a moment later)
}
function netClear() {
  for (const o of NET.bm.values()) { if (o.mesh) { scene.remove(o.mesh); o.mesh.material.dispose(); } if (o.stroke) { scene.remove(o.stroke); o.stroke.geometry.dispose(); } }
  for (const m of NET.fm.values()) { scene.remove(m); disposeGroup(m); }
  NET.bm = new Map(); NET.fm = new Map(); NET.byId = new Map(); NET.bSent = new Map(); NET.fSent = new Map(); NET.acc = 0; NET.n = 0; NET.bN = 0; NET.overSent = false; NET.ev = []; NET.lead = []; NET.last = []; NET.sent = new Map(); NET.land = null; NET.full = false; NET.fullAt = null; NET.bytes = 0; NET.gotAt = null;
}
function netStart(role, seed) {
  if (NET.practice) { NET.practice = false; seekShow(); AU.hush(); clearGame(); showScreen(null); } // the practice game gives way (the toast naming the opponent follows)
  netClear(); NET.match = seed; NET.q = 0; NET.peerE = 0; NET.peerQ = 0; NET.resignPending = false; NET.fair = role === 'guest' ? makeFair(CFG) : null; NET.landN = null; NET.role = role; NET.state = 'playing'; ME = role === 'guest' ? 1 : 0;
  AU.init(); netSounds(); newGame('ai', false, { net: role, seed }); AU.playerTeam = ME;
  // which army is mine: a short toast was easy to miss, so the board opens with my army's name in its own colour
  if (!HEADLESS) {
    const el = $('learnIntro'); $('liNo').textContent = t('n.title'); $('liTitle').textContent = t('net.youAre', { team: TEAMS[ME].name }); $('liTitle').style.color = TEAMS[ME].css;
    $('liGoal').textContent = t(ME === 0 ? 'net.sideL' : 'net.sideR'); $('liGoal').style.display = ''; $('liGoal').style.color = 'var(--ink)';
    el.classList.remove('go'); void el.offsetWidth; el.classList.add('go', 'long');
  }
}
// ---- coming back after the page itself went away (reloaded, or the app closed by the phone)
// The server keeps a seat for half a minute, and this device keeps what it needs to sit down again: the seat's key, and on
// the 판주's device the whole board, written every few seconds and once more as the page goes away. boot() looks for it.
// A game open in another window is not taken over: the window that plays holds a lock for as long as it lives.
const SEAT_EVERY = 3, SEAT_LATE = 120000, SEAT_LOCK = 'sudam.seat';
const BOARD_SKIP = new Set([...SNAP_SKIP, 'ai', 'mind', 'infl', 'fresh', 'actAt', 'lastMark', 'askedDeny', 'whySpoke', 'whyAt', 'deniedAt', 'leadAt', 'tutorNextAt', 'snapT']); // (times of this page mean nothing on the next one)
let seatT = 0, seatHold = null;
// The lock is a lease, not a probe. Own it from reading a saved seat until
// the game ends. A tab that cannot acquire it must neither save nor erase
// another tab's seat. The scope also retires a request that arrives late.
function holdSeat() {
  if (seatHold) return seatHold;
  const scope = new Scope('saved seat');
  let ready;
  const h = seatHold = { scope, owned: false, ready: new Promise(r => { ready = r; }) };
  scope.onEnd(() => { seatHold = null; ready(false); });
  navigator.locks.request(SEAT_LOCK, { ifAvailable: true }, lock => {
    if (!scope.alive) return;
    if (!lock) { scope.end(); return; }
    h.owned = true; ready(true);
    return new Promise(release => scope.onEnd(release));
  }).catch(() => scope.end());
  return h;
}
function keepSeat() {
  if (!NET.role || !NET.seat || !G || G.over || !NET.state || NET.state === 'left' || NET.state === 'error') return;
  seatT = 0;
  if (navigator.locks && !seatHold?.owned) {
    if (!seatHold) { const h = holdSeat(); h.ready.then(h.scope.bind(ok => { if (ok) keepSeat(); })); }
    return;
  }
  if (NET.role === 'host' && !stash('sudam.board', pack({ g: NET.match, n: NET.n, st: copyBoard(BOARD_SKIP) }))) { drop('sudam.seat'); return; } // (no room for the board: a 판주 cannot come back without it)
  stash('sudam.seat', JSON.stringify({ at: Date.now(), from: NET.startAt, base: NET.base || null, code: NET.code, key: NET.seat, role: NET.role, seed: NET.match, kind: NET.kind, peer: NET.peerName, epoch: NET.epoch || 0, rs: NET.resignPending ? 1 : 0 }));
}
function dropSeat() {
  if (!navigator.locks || seatHold?.owned) { drop('sudam.seat'); drop('sudam.board'); }
  seatHold?.scope.end();
}
function seatTick(dt) { if (NET.role && G && !G.over && (seatT += dt) >= SEAT_EVERY) keepSeat(); }
const readSeat = () => { try { return JSON.parse(read('sudam.seat') || 'null'); } catch (_) { return null; } };
// Read again inside the lease: the preceding tab may have written a newer
// board, or finished the game while this page waited for the lock.
async function seatLeft() {
  if (!readSeat()) return null;
  for (let i = 0; navigator.locks; i++) {
    if (await holdSeat().ready) break;
    if (i >= 8) return null; await new Promise((f) => setTimeout(f, 200));
  }
  const s = readSeat();
  if (!s || !s.key || !s.code || !['host', 'guest'].includes(s.role)) { seatHold?.scope.end(); return null; }
  if (!(Date.now() - s.at < SEAT_LATE)) { dropSeat(); return null; }
  if (s.role === 'host') { try { s.board = unpack(read('sudam.board')); } catch (_) { /* none */ } if (!s.board || s.board.g !== s.seed) { dropSeat(); return null; } }
  return s;
}
function sitAgain(s) {
  NET.base = s.base; NET.seat = s.key; NET.kind = s.kind; NET.peerName = s.peer || ''; NET.rating = null; NET.ratingTxt = ''; NET.again = null; NET.peerGone = false;
  netStart(s.role, s.seed); $('learnIntro').classList.remove('go');
  NET.startAt = s.from; NET.epoch = s.epoch; NET.resignPending = !!s.rs;
  NET.q = Math.max(0, Date.now() - s.from); // past any number the last page can have used, so the 판주 takes what this one sends
  if (s.board) { putBoard(s.board.st); computeTerritory(); NET.n = s.board.n + 10000; NET.full = true; } // (and past any board the other device has seen)
  NET.reAt = performance.now(); NET.state = 're'; toast(t('net.retry')); netJoin(s.code, s.key);
}
// ---- the 판주
function netHostTick(dt) {
  if (NET.state === 'left' || NET.state === 'error' || (NET.overSent && !NET.full) || !NET.link || !NET.link.open) return;
  // boards piling up unsent: the link is dead without having said so. Open a new one; the seat is kept
  if (NET.link.waiting > 400000 && NET.state === 'playing') { NET.link.drop(); return; }
  NET.acc += dt; if (NET.acc < SNAP_DT && !G.over) return; NET.acc = 0; NET.n++;
  const full = NET.full; if (full) { NET.full = false; NET.sent = new Map(); NET.bSent = new Map(); NET.fSent = new Map(); NET.land = null; }
  const r1 = (v) => Math.round(v * 10) / 10, bAdd = [], bDel = [], fAdd = [], fDel = [];
  const liveB = new Set(G.barracks), liveF = new Set(G.flags);
  for (const b of G.barracks) if (!NET.bSent.has(b)) { const id = ++NET.bN; NET.bSent.set(b, id); bAdd.push(b.anchors ? { id, tm: b.team, p: (b.path || []).map((q) => [r1(q[0]), r1(q[1])]) } : { id, tm: b.team, x: r1(b.x), y: r1(b.y) }); }
  for (const [b, id] of NET.bSent) if (!liveB.has(b)) { NET.bSent.delete(b); bDel.push(id); }
  for (const f of G.flags) if (!NET.fSent.has(f)) { const id = ++NET.bN; NET.fSent.set(f, id); fAdd.push({ id, tm: f.team, x: r1(f.x), y: r1(f.y) }); }
  for (const [f, id] of NET.fSent) if (!liveF.has(f)) { NET.fSent.delete(f); fDel.push(id); }
  const holds = {}; for (const [id, h] of G.holds) if (typeof id === 'string' && id[0] === 'r') holds[id.slice(1)] = h.count;
  const oh = []; for (const [id, h] of G.holds) if (h.team === ME) { const e = h.path[h.path.length - 1]; oh.push([String(id).slice(0, 12), Math.round(h.line ? e[0] : h.x), Math.round(h.line ? e[1] : h.y), h.count]); }
  // soldiers: only those that moved (a third of a unit or more) or changed since they were last sent, and those gone
  const moved = [], gone = [], here = new Set();
  for (const s of G.soldiers) {
    here.add(s.id); const x = qx(s), y = qy(s), f = qFlags(s), p = NET.sent.get(s.id);
    if (p && p.f === f && Math.abs(p.x - x) < 11 && Math.abs(p.y - y) < 22) continue;
    if (p) { p.x = x; p.y = y; p.f = f; } else NET.sent.set(s.id, { x, y, f }); moved.push(s);
  }
  for (const id of NET.sent.keys()) if (!here.has(id)) { NET.sent.delete(id); gone.push(id); }
  let land = null;
  if (NET.n % 5 === 0 || G.over || full) { const L = packLand(G.settled); let same = NET.land && NET.land.length === L.length; if (same) for (let i = 0; i < L.length; i++) if (L[i] !== NET.land[i]) { same = false; break; } if (!same) { land = L; NET.land = L; } }
  const S = G.sides, head = { g: NET.match, n: NET.n, full: full ? 1 : 0, tl: r1(G.timeLeft), ki: [r1(S[0].ki), r1(S[1].ki)], hp: [r1(S[0].king.hp), r1(S[1].king.hp)], pend: [S[0].pending, S[1].pending], cool: [r1(S[0].cool), r1(S[1].cool)],
    score: G.score, terr: G.terr, pri: G.prisoners, cap: G.captured, kp: [r1(S[0].king.x), r1(S[0].king.y), r1(S[1].king.x), r1(S[1].king.y)], kg: [S[0].king.mask || 0, S[0].king.blocked || 0, r1(S[0].king.dps || 0), S[1].king.mask || 0, S[1].king.blocked || 0, r1(S[1].king.dps || 0)], kr: [Math.round(kiRate(S[0]) * 100) / 100, Math.round(kiRate(S[1]) * 100) / 100], sw: r1(G.sweepX || 0), sh: G.sweepHold > 0 ? 1 : 0, st: G.sente, holds, oh, bAdd, bDel, fAdd, fDel, ev: NET.ev.splice(0, 80), over: G.over ? { w: G.over.winner, how: G.over.how, dead: G.dead || null } : null };
  const buf = encodeSnap(head, moved, gone, land); NET.bytes += buf.byteLength; NET.link.sendBin(buf);
  if (G.over && !NET.overSent) { NET.overSent = true; NET.link.send({ s: 'over', w: G.over.winner, how: G.over.how }); }
}
// what the other device's hand made. Everything is checked here by the same rules as a hand on this device
function netHostInput(m) {
  if (!G || !m || typeof m.t !== 'string' || (G.over && m.t !== 'full') || !netFresh(m)) return;
  if (m.t === 'full') { NET.full = true; return; }
  const tm = 1, id = 'r' + String(m.id).slice(0, 20);
  if (m.t === 'rs') { endGame(0, 'resign'); return; }
  const band = (ids) => { if (!Array.isArray(ids)) return []; const set = new Set(ids.slice(0, 400)); return G.soldiers.filter((s) => s.team === tm && set.has(s.id) && s.mode !== 'wall' && !s.line && s.mode !== 'guard'); };
  const X = clamp(+m.x || 0, 0, W), Y = clamp(+m.y || 0, 0, H);
  if (m.t === 'lead') {
    const pick = band(m.ids);
    // A new pointer supersedes the previous command, even if the guest's
    // snapshot still contains soldiers that no longer exist on the host.
    NET.last = []; NET.lead = pick;
    if (pick.length) bandTo(tm, X, Y, pick, !!m.away);
    else if (G.cmds[tm]?.move) endCmd(tm);
    return;
  }
  if (m.t === 'lm') { const c = G.cmds[tm]; if (c && c.move) { c.x = X; c.y = Y; } return; }
  if (m.t === 'le') { const c = G.cmds[tm]; if (c && c.move) { if (!m.stay) { c.x = X; c.y = Y; } endCmd(tm); if (m.stay) for (const s of NET.lead) { s.ax = s.x; s.ay = s.y; s.march = false; } else NET.last = NET.lead; } return; }
  if (m.t === 'atk') { for (const s of NET.last) if (s.team === tm && s.mode === 'hold') { s.atk = true; s.march = true; } return; }
  if (m.t === 'undo') { for (const s of NET.last) if (s.team === tm && s.mode === 'hold') { s.ax = s.x; s.ay = s.y; s.march = false; s.atk = false; } NET.last = []; return; }
  if (m.t === 'chg') { if (!chargeKing(tm, m.ids ? band(m.ids) : undefined)) NET.ev.push(['toast', 'charge.none']); return; }
  if (m.t === 'hb') { const old = G.holds.get(id); if (old && old.team === tm) cancelHold(id); let n = 0; for (const h of G.holds.values()) if (h.team === tm) n++; if (n < 5 && Number.isFinite(m.x) && Number.isFinite(m.y) && !G.holds.has(id)) beginHold(id, tm, clamp(m.x, 0, W), clamp(m.y, 0, H)); return; }
  const h = G.holds.get(id); if (!h || h.team !== tm) return;
  if (m.t === 'hc') { cancelHold(id); return; }
  // the stroke as it is drawn: the line grows here and takes soldiers as it grows (as moveHold does for a line drawn here)
  if (m.t === 'hp') {
    if (!Array.isArray(m.p) || h.cut || h.len >= LINE_MAX) return;
    if (!h.line) { h.line = true; h.lineAt = performance.now(); }
    let last = h.path[h.path.length - 1];
    for (const q of m.p.slice(0, 60)) {
      const x = +(q && q[0]), y = +(q && q[1]); if (!Number.isFinite(x) || !Number.isFinite(y)) break;
      const d = dist(x, y, last[0], last[1]); if (d > BRUSH_STEP * 3 || !lineOK(tm, x, y)) break; // a step no brush makes, or ground a line cannot stand on
      h.path.push([x, y]); h.len += d; last = [x, y]; if (h.len >= LINE_MAX) break;
    }
    fillLine(h); return;
  }
  if (m.t !== 'he') return;
  if (m.line && Array.isArray(m.path) && m.path.length >= 3) {
    const p = []; let len = 0;
    for (const q of m.path.slice(0, 240)) {
      const x = +(q && q[0]), y = +(q && q[1]); if (!Number.isFinite(x) || !Number.isFinite(y)) break;
      if (!p.length) { if (dist(x, y, h.x, h.y) > 60) break; } else { len += dist(x, y, p[p.length - 1][0], p[p.length - 1][1]); if (len > LINE_MAX + 60) break; }
      if (!lineOK(tm, x, y)) break; p.push([x, y]);
    }
    // the line takes soldiers for its length exactly as one drawn on this device does (fillLine), so both players get the same
    // army for the same stroke: before, it kept only what the press had gathered over time, a few soldiers for a quick stroke
    if (p.length >= 3) { h.line = true; h.path = p; h.far = 999; h.len = Math.min(len, LINE_MAX); h.fx = null; h.lineAt = 0; h.moveAt = 0; h.cut = true; fillLine(h); }
  }
  endHold(id, false, false, m.ms);
}
// ---- the other device
// A delta depends on every preceding delta. Don't advance the watchdog or
// mutate the last good board until the missing history is replaced by a full
// board. NET.full is the pending full request on the guest, the response flag
// on the host. Rejoining and the guest watchdog use the same request rule.
function netApply(buf) {
  if (!G || G.over) return;
  let S; try { S = decodeBoard(buf, G.settled.length); } catch (_) { netRequestFull(); return; }
  const h = S.head;
  if (h.g !== undefined && h.g !== NET.match) return; // a board of the last match, arriving after a rematch began
  if (h.n <= NET.n) return;
  if (!h.full && (NET.full || h.n !== NET.n + 1)) { netRequestFull(); return; }
  // A full board replaces the membership, not the identity of surviving soldiers.
  // The guest may already have picked or started leading a band during recovery:
  // its fingers, tap and selection all refer to these same soldier objects.
  const previous = h.full ? NET.byId : null;
  if (h.full) { const role = NET.role, code = NET.code, seat = NET.seat, link = NET.link, state = NET.state; G.soldiers = []; netClear(); Object.assign(NET, { role, code, seat, link, state }); } // everything again after a break
  // A full snapshot clears network counters; record its arrival after that reset.
  NET.gotAt = performance.now(); NET.bytes += buf.byteLength;
  for (const r of S.sol) {
    let s = NET.byId.get(r.id);
    if (!s) {
      const prior = previous?.get(r.id);
      s = prior && prior.team === r.team ? prior : { id: r.id, team: r.team, x: r.x, y: r.y, vx: 0, vy: 0, mode: 'hold', ax: r.x, ay: r.y, cox: 0, coy: 0, ph: Math.random() * 6.28, born: NET.n ? 0 : 1, flash: 0, rethink: 9, dodge: 1, engaged: 0, yaw: r.yaw, atari: 0 };
      if (previous) { s.x = r.x; s.y = r.y; s.vx = s.vy = 0; s.born = 1; }
      NET.byId.set(r.id, s); G.soldiers.push(s);
    }
    s.px = s.x; s.py = s.y; s.nx = r.x; s.ny = r.y; s.lt = 0; s.yaw = r.yaw; s.engaged = r.eng ? 0.3 : 0; s.atari = r.atari ? 1 : 0; s.flash = r.flash ? 0.1 : 0; s.line = r.line; s.mode = r.mode;
  }
  if (S.gone.length) { const out = new Set(S.gone); G.soldiers = G.soldiers.filter((s) => !out.has(s.id) || (NET.byId.delete(s.id), false)); }
  NET.n = h.n; G.timeLeft = h.tl; G.score = h.score; G.terr = h.terr; G.prisoners = h.pri; G.captured = h.cap;
  for (const tm of [0, 1]) { const sd = G.sides[tm]; sd.ki = h.ki[tm]; sd.king.hp = h.hp[tm]; sd.pending = h.pend[tm]; sd.cool = h.cool[tm]; }
  // land newly settled is drawn wet, as on the 판주's device (G.fresh dries in netGuestTick)
  if (S.land) { for (let c = 0; c < S.land.length; c++) if (S.land[c] !== G.settled[c]) { if (S.land[c] >= 0) { G.fresh[c] = h.full ? 0 : 1; G.str[c] = 4; } else G.str[c] = 0; } G.settled.set(S.land); }
  // the kings where they really are (they walk and are pushed about), the golden line and who moved first
  if (h.kp) for (const tm of [0, 1]) { const k = G.sides[tm].king; k.npx = k.x; k.npy = k.y; k.nkx = h.kp[tm * 2]; k.nky = h.kp[tm * 2 + 1]; k.nlt = 0; if (h.full) { k.x = k.npx = k.nkx; k.y = k.npy = k.nky; } }
  if (h.sw !== undefined) { G.sweepX = h.sw; G.sweepHold = h.sh ? 0.6 : 0; }
  if (h.st === 0 || h.st === 1) G.sente = h.st;
  for (const b of h.bAdd) {
    if (NET.bm.has(b.id)) continue; const o = {};
    if (b.p) { if (b.p.length >= 2) { o.stroke = strokeMesh(b.tm, b.p, 1.6); scene.add(o.stroke); } }
    else { o.mesh = sealMesh(b.tm); o.mesh.position.set(toX(b.x), groundY(b.x, b.y) + 0.15, toZ(b.y)); o.mesh.material.uniforms.col.value.multiplyScalar(0.8); scene.add(o.mesh); }
    NET.bm.set(b.id, o);
  }
  for (const id of h.bDel) { const o = NET.bm.get(id); if (!o) continue; if (o.mesh) { scene.remove(o.mesh); o.mesh.material.dispose(); } if (o.stroke) { scene.remove(o.stroke); o.stroke.geometry.dispose(); } NET.bm.delete(id); }
  for (const f of h.fAdd) { if (NET.fm.has(f.id)) continue; const m = makeBanner(f.tm, 5.5); m.position.set(toX(f.x), groundY(f.x, f.y), toZ(f.y)); scene.add(m); NET.fm.set(f.id, m); }
  for (const id of h.fDel) { const m = NET.fm.get(id); if (m) { scene.remove(m); disposeGroup(m); NET.fm.delete(id); } }
  // our own seals and lines in the making: the 판주 counts their soldiers
  for (const [id, hh] of G.holds) {
    if (hh.team !== ME) continue; const c = h.holds[String(hh.wire) + '~' + (NET.epoch || 0)]; // (the 판주 knows our strokes by their link, netSend)
    // how long the 판주 takes to answer a stroke, learnt from the strokes it has answered: on a slow link a stroke is not
    // taken for refused before its answer could have come back
    if (c !== undefined) { if (!hh.net) { const rt = performance.now() - hh.at0; NET.rtt = NET.rtt ? NET.rtt * 0.8 + rt * 0.2 : rt; } hh.count = c; hh.net = true; if (hh.line) { fillLine(hh); coverStroke(hh); } }
    else if (hh.net || performance.now() - hh.at0 > (NET.rtt ? Math.min(4000, Math.max(900, 400 + NET.rtt * 2)) : 1800)) {
      // refused, or already placed over there. One the 판주 never answered is cancelled there too, in case it is only late
      if (!hh.net) netSend({ t: 'hc', id: hh.wire });
      G.holds.delete(id); scene.remove(hh.mesh); hh.mesh.material.dispose(); if (hh.stroke) scene.remove(hh.stroke);
    }
  }
  { const on = new Set();
    for (const o of h.oh || []) {
      const key = 'o' + o[0]; on.add(key); let g = G.holds.get(key);
      if (!g) { const mesh = sealMesh(1 - ME); scene.add(mesh); g = { team: 1 - ME, x: o[1], y: o[2], count: 0, mesh, path: [[o[1], o[2]]], line: false, len: 0, stroke: null, t: 0, mult: 1, at0: performance.now(), ghost: true }; G.holds.set(key, g); }
      g.x = o[1]; g.y = o[2]; g.path[0] = [o[1], o[2]]; g.count = o[3]; g.mesh.position.set(toX(g.x), groundY(g.x, g.y) + 0.15, toZ(g.y));
    }
    for (const [key, g] of G.holds) if (g.ghost && !on.has(key)) { G.holds.delete(key); scene.remove(g.mesh); g.mesh.material.dispose(); }
  }
  for (const e of h.ev || []) {
    if (e[0] === 'splash') { splash(e[1], e[2], new THREE.Color(e[3]), e[4], e[5], e[6]); if (e[4] === 5 && e[3] === INK.getHex()) inkMark(0, e[1], e[2], 2.2 + Math.random() * 1.5, Math.random() * 6.28, INK); } // (a fall: its drops, and the blot it leaves)
    else if (e[0] === 'gold') goldRing(e[1], e[2], e[3]);
    else if (e[0] === 'gone') inkRing(e[1], e[2], e[3], e[4] ? 1 : 0);
    else if (e[0] === 'toast') toast(t(e[1], e[2]));
    else if (e[0] === 'cap') captureFx(e[1], e[2], e[3], e[4], e[5], e[6]);
    else if (e[0] === 'alarm') { AU.alarm(); if (e[1]) AU.say('king-danger', 9); }
    else if (e[0] === 'au' && NET_SOUNDS.includes(e[1])) AU[e[1]](...e[2]);
  }
  // what the rules never allow, found in the boards sent: told to the server once each, never shown (see fair.js)
  if (NET.fair) {
    const cnt = [0, 0]; for (const sl of G.soldiers) cnt[sl.team]++; let land = null;
    if (S.land || h.full) { land = [0, 0]; for (let c = 0; c < G.settled.length; c++) { const v = G.settled[c]; if (v === 0 || v === 1) land[v]++; } NET.landN = land; } else land = NET.landN || null;
    for (const why of NET.fair.see(S, { dt: SNAP_DT, cap: [CFG.cap, CFG.cap], count: cnt, land, komi: G.komi })) netSend({ s: 'flag', why });
  }
  if (h.kg) for (const tm of [0, 1]) { const k = G.sides[tm].king; k.mask = h.kg[tm * 3]; k.blocked = h.kg[tm * 3 + 1]; k.dps = h.kg[tm * 3 + 2]; k.sectors = bits(k.mask); }
  if (h.kr) G.kiR = h.kr;
  if (h.over && !G.over) { showScreen(null); if (h.over.dead) G.dead = h.over.dead; endGame(h.over.w, h.over.how); }
}
// the game's sounds made while the 판주 runs a step are noted and played on the other device too
// Each side plays its own result cue. Relaying the host's cue would play both victory and defeat.
const NET_SOUNDS = ['stamp', 'spawn', 'die', 'clash', 'capture', 'atari', 'kingHit', 'leadChange', 'flagUp', 'flagDown', 'charge', 'settle', 'bloom', 'battleOpen', 'stone', 'pop', 'fade'];
function netSounds() {
  if (NET.wrapped) return; NET.wrapped = true;
  for (const k of NET_SOUNDS) { const f = AU[k]; if (typeof f !== 'function') continue; AU[k] = function (...a) { if (NET.rec && NET.ev.length < 80 && a.every((v) => v === null || typeof v !== 'object')) NET.ev.push(['au', k, a]); return f.apply(AU, a); }; }
}
function netResign() {
  showScreen(null);
  if (NET.role === 'guest') {
    NET.resignPending = true; keepSeat();
    if (!NET.link?.open || NET.state !== 'playing') toast(t('net.retry'));
    netRetryResign();
    return;
  }
  endGame(1 - ME, 'resign'); netHostTick(1);
}
function netLeave() { if (NET.role) dropSeat(); LOBBY.join?.end(); LOBBY.room?.end(); NET.resignPending = false; NET.base = null; const l = NET.link; NET.link = null; NET.state = null; if (l) l.close(); NET.role = null; NET.seat = null; NET.tries = 0; ME = 0; netClear(); }

function netGuestTick(dt) {
  G.time += dt; if (G.over) return;
  for (const s of G.soldiers) {
    s.lt += dt; const a = Math.min(1, s.lt / SNAP_DT);
    s.x = s.px + (s.nx - s.px) * a; s.y = s.py + (s.ny - s.py) * a;
    if (a < 1) { s.vx = (s.nx - s.px) / SNAP_DT; s.vy = (s.ny - s.py) / SNAP_DT; } else { s.vx = 0; s.vy = 0; s.px = s.nx; s.py = s.ny; }
    if (s.born < 1) s.born = Math.min(1, s.born + dt);
  }
  for (const sd of G.sides) { const k = sd.king; if (k.nkx === undefined) continue; k.nlt += dt; const a = Math.min(1, k.nlt / SNAP_DT); k.x = k.npx + (k.nkx - k.npx) * a; k.y = k.npy + (k.nky - k.npy) * a; }
  // the shading of whose ground it is becoming is worked out here from the soldiers drawn, as the 판주 does
  G.terrT = (G.terrT || 0) - dt; if (G.terrT <= 0) { G.terrT = 0.25; computeTerritory(); }
  for (let c = 0; c < TN; c++) if (G.fresh[c] > 0) G.fresh[c] = Math.max(0, G.fresh[c] - dt * 0.5);
  // Until the first board arrives, measure from when this match was ready.
  const now = performance.now(), lastBoardAt = NET.gotAt ?? G.readyAt;
  if (NET.state === 'playing' && now - lastBoardAt > 4000 && now - (NET.stallAt || 0) > 6000) { NET.stallAt = now; toast(t('net.stall')); }
  // nothing at all for ten seconds: the link may be dead without the network having said so (a phone that changed from Wi-Fi to mobile data). Open a new one; the seat is kept
  if (NET.state === 'playing' && NET.link && now - lastBoardAt > 10000) { NET.gotAt = now; NET.link.drop(); }
  else if (NET.full && NET.state === 'playing' && NET.link?.open && now - NET.fullAt >= FULL_RETRY_MS) netRequestFull(true);
  updateHud();
}
// ---- the online screen: sign in, choose a name, make or join a room
// the online server: on the published web game and in the Android app by default (the app signs in with the phone's Google sheet);
// ?api=<address> points elsewhere, ?api=off turns 둘이서 back into a game on one device
const DEFAULT_API = PLATFORM === 'web' && location.hostname === 'hyoungshick.github.io' || PLATFORM === 'android' ? 'https://hersoft-sudam.fly.dev' : '';
const ONLINE_API = Q.get('api') === 'off' ? '' : (Q.get('api') || DEFAULT_API).replace(/\/$/, '');
let ACC = null, delArmed = null, acctOpen = false, profOpen = false, HIST = null, PENDING_ROOM = String(Q.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const N_BOXES = ['nProf', 'nDown', 'nSign', 'nConsent', 'nGuard', 'nLeaving', 'nSusp', 'nNick', 'nLobby'];
// the progress kept with the account, for a player who turned it on (progress.js): the board shows what the other devices did
let SYNC = null, syncFor = null, syncArmed = null;
function syncUp() {
  if (HEADLESS || !ACC) return; if (!SYNC) SYNC = makeSync(ACC);
  const p = ACC.player && ACC.player.progress ? ACC.player.id : null; if (p === syncFor) return; syncFor = p; if (p) SYNC.now();
}
// a device that kept its progress with the account meets the server as the game opens, and whenever it is looked at again
async function syncBack() {
  if (HEADLESS || !ONLINE_API || !syncKnown()) return;
  try { if (!ACC) ACC = makeAccount(ONLINE_API); if (!ACC.refresh) return; if (!ACC.player) await ACC.me(); syncFor = null; syncUp(); } catch (_) { /* no network: next time */ }
}
window.addEventListener('online', () => { syncBack(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncBack(); });
const nDate = (ms) => new Date(ms).toLocaleDateString(getLang(), { year: 'numeric', month: 'long', day: 'numeric' });
// what the server said no to, in the player's words
const nErr = (r) => { if (r.error === 'wait') return t('n.err.wait', { date: nDate(r.until) }); if (r.error === 'banned' && r.status === 403) return t('n.err.barred'); if (r.status === 429) return t('n.err.slow'); if (r.error === 'guardian_off') return t('n.guardOff'); if (r.status >= 500 || !r.error && r.status >= 400) return t('n.err.fail'); if (!r.error) return ''; const k = 'n.err.' + r.error, s = t(k); return s === k ? t('n.err.fail') : s; };
const nBad = (r) => !!r.error || r.status >= 400;
const nDownMsg = () => t(navigator.onLine === false ? 'n.offline' : 'n.noServer');
let historyPlayer = null, historyRequest = 0;
// A nickname editor is part of one lobby visit, not of the saved account.
// Once the rename has been used, a stale editor cannot block the lobby.
const editingNick = () => LOBBY.alive && !!ACC?.player?.nickFree && LOBBY.nickEditFor === ACC.player.id;
function onlineShow(msg) {
  syncUp();
  if (curScreen !== 'online') return;
  // If the warning is no longer on screen, the next press must ask again.
  if (msg !== t('n.deleteAsk')) delArmed = null;
  if (msg !== t('n.syncAsk')) syncArmed = null;
  const p = ACC && ACC.player, cfg = ACC && ACC.config, down = !cfg || cfg.status, old = !down && cfg.net && cfg.net.min > NET_VERSION;
  // A player can switch accounts without leaving this screen.
  if (historyPlayer !== p?.id) {
    historyPlayer = p?.id;
    LOBBY.nickEditFor = null;
    historyRequest++;
    HIST = null;
    $('nRec').textContent = '';
  }
  const box = !cfg ? '' : down ? 'nDown' : old ? '' : !p ? 'nSign' : p.state === 'consent' ? 'nConsent' : p.state === 'guardian' ? 'nGuard' : p.state === 'leaving' ? 'nLeaving' : p.state === 'suspended' ? 'nSusp' : p.state === 'nick' || editingNick() ? 'nNick' : profOpen ? 'nProf' : 'nLobby';
  for (const id of N_BOXES) $(id).classList.toggle('on', id === box);
  const T = { nTitle: 'n.title', nSignL: 'n.signL', nDev: 'n.dev', nNickL: 'n.nickL', nNickOk: 'n.ok', nMake: 'n.make', nJoin: 'n.join', nRename: 'n.rename', nOut: 'n.out', nOut2: 'n.out', nOut3: 'n.out', nDelete: 'n.delete', nOthers: 'n.others', nExport: 'n.export', nRetry: 'n.retry', nAcctBtn: 'n.acct', nProfBack: 'n.back', nPWL: 'n.wins', nPLL: 'n.losses', nPDL: 'n.draws', nPPctL: 'n.winPct', nPHistH: 'n.recent', nQuickL: 'n.quick', nQuickS: 'n.quickS', nOpenH: 'n.openH', nFriendH: 'n.friendH', nFriend: 'n.friend', nCopy: 'n.copy', nCancel: 'n.cancel',
    nConL: 'n.conL', nTermsL: 'n.termsL', nPrivL: 'n.privL', nTermsA: 'n.see', nPrivA: 'n.see', nAgeOL: 'n.ageO', nAgeUL: 'n.ageU', nGMailL: 'n.gmailL', nConOk: 'n.conOk', nConNo: 'n.conNo', nGCheck: 'n.gCheck', nGAgain: 'n.gAgain', nGCancel: 'n.conNo', nRestore: 'n.restore' };
  for (const id in T) $(id).textContent = t(T[id]);
  $('nCode').placeholder = t('n.code');
  $('nMsg').textContent = msg !== undefined ? msg : !cfg ? t('n.loading') : down ? nDownMsg() : old ? t('n.err.version') : box === 'nNick' && p.renamed ? t('n.renamed') : '';
  if (p) {
    $('nSync').style.display = p.progress || (cfg && cfg.progress) ? '' : 'none'; $('nSync').textContent = t(p.progress ? 'n.syncOff' : 'n.syncOn');
    $('nWho').textContent = p.nick || ''; $('nRename').style.display = p.nickFree ? '' : 'none';
    const rt = p.rating || { r: 1500, rd: 350, games: 0 }; $('nRank').textContent = rankOf(rt.r, rt.rd, t);
    const rec = HIST && HIST.record.rated; $('nRec').textContent = rec ? t('n.recShort', { w: rec.w, l: rec.l }) : '';
  }
  if (box === 'nProf') drawProfile(p);
  if (box !== 'nSign') LOBBY.google?.end();
  if (box === 'nSign') {
    $('nDev').style.display = cfg.dev ? '' : 'none';
    if (PLATFORM !== 'web') $('nGoogle').textContent = t('n.appSoon');
    else if (cfg.googleClientId && !$('nGoogle').dataset.on) drawGoogle();
  }
  if (box === 'nConsent') {
    $('nTermsA').href = cfg.legal.termsUrl; $('nPrivA').href = cfg.legal.privacyUrl;
    // 14 and over only (the default): one box to confirm it. Where the server takes children with a guardian's consent: a choice of two
    $('nAgeUW').style.display = cfg.guardian ? '' : 'none'; $('nAgeO').type = cfg.guardian ? 'radio' : 'checkbox'; if (!cfg.guardian) { $('nAgeU').checked = false; $('nAgeOL').textContent = t('n.age14'); }
    $('nAgeNote').textContent = cfg.guardian ? '' : t('n.guardOff');
    $('nGuardIn').classList.toggle('on', $('nAgeU').checked);
  }
  if (box === 'nGuard' && p.guardian) { $('nGuardL').textContent = t('n.guardL', { email: p.guardian.email, date: nDate(p.guardian.until) }); $('nGAgain').style.display = p.guardian.again ? '' : 'none'; }
  if (box === 'nLeaving') $('nLeaveL').textContent = t('n.leaveL', { date: nDate(p.deleteAt) });
  if (box === 'nSusp') $('nSuspL').textContent = t('n.suspL', { date: nDate(p.until), why: p.why || '' });
  // A waiting table is a child of the lobby visit, even when the player
  // cancels and opens another table without leaving the lobby screen.
  const waiting = box === 'nLobby' && (NET.state === 'waiting' || NET.state === 'joining');
  if (waiting) { if (!LOBBY.room?.alive) LOBBY.room = new Scope('waiting table'); }
  else LOBBY.room?.end();
  if (box === 'nLobby') {
    $('nPlay').classList.toggle('on', !waiting); $('nWait').classList.toggle('on', waiting); $('nAcct').classList.toggle('on', acctOpen && !waiting);
    $('nMake').textContent = t('n.make');
    if (waiting) {
      $('nRoom').innerHTML = NET.how === 'quick' ? t('n.waitQuick') : NET.how === 'open' ? t('n.waitOpen') : t('n.room', { code: NET.code || '' });
      $('nCopy').style.display = NET.how === 'friend' && NET.code ? '' : 'none';
      $('nPractice').style.display = NET.how === 'quick' ? '' : 'none'; $('nPractice').textContent = t('n.practice');
    }
  }
  if (box === 'nLobby' && !HIST && ACC && ACC.player) { HIST = { record: { rated: null, all: null }, games: [] }; loadHist(); }
  listPoll(box === 'nLobby' && NET.state !== 'waiting' && NET.state !== 'joining');
  // An invitation belongs to this lobby visit until the account can play.
  // Consume it once when *any* account transition makes the lobby available,
  // not just on the initial load or after choosing a nickname.
  if (box === 'nLobby' && PENDING_ROOM && !NET.state) {
    const code = PENDING_ROOM; PENDING_ROOM = ''; onlineJoin(code, 'join');
  }
}
// the open tables, asked for every few seconds while the lobby is in view
// the list of tables is polled for one lobby visit: the visit's end stops it, and an answer that comes back after a newer
// poll started (or after the visit) is dropped
function listPoll(on) {
  const lobby = LOBBY;
  if (!on) { lobby.cancel(lobby.poll); lobby.poll = 0; return; }
  if (lobby.poll || !lobby.alive) return;
  let busy = false;
  const pull = async () => {
    if (busy || lobby.poll !== timer || curScreen !== 'online') return;
    busy = true;
    try {
      const r = await lobby.wait(ACC.rooms(NET_VERSION));
      if (lobby.poll !== timer || curScreen !== 'online' || !r?.rooms) return;
      drawList(r.rooms);
      $('nCount').textContent = t('n.counts', { w: r.waiting || 0, p: r.playing || 0 });
    } catch (_) { /* retry on the next poll */ }
    finally { busy = false; }
  };
  const timer = lobby.every(pull, 3000);
  lobby.poll = timer;
  pull();
}
async function loadHist() {
  const visit = LOBBY, request = ++historyRequest, player = ACC.player?.id;
  try {
    const r = await visit.wait(ACC.games());
    if (request !== historyRequest || player !== ACC.player?.id || curScreen !== 'online') return;
    if (r.games && r.record) { HIST = r; onlineShow(); }
  } catch (_) { /* shown again on the next visit */ }
}
// the player's page: rank and rating, wins and losses in rated games, the rating over the last games, and the games themselves
function drawProfile(p) {
  const rt = p.rating || { r: 1500, rd: 350, games: 0 }, rec = (HIST && HIST.record.rated) || { w: 0, l: 0, d: 0 }, games = (HIST && HIST.games) || [];
  $('nPName').textContent = p.nick || ''; $('nPRank').textContent = rankOf(rt.r, rt.rd, t);
  $('nPRating').textContent = t('n.ratingLine', { r: rt.r, n: rt.games }) + (rt.rd > 110 ? ' · ' + t('n.provisional') : '');
  const n = rec.w + rec.l + rec.d; $('nPW').textContent = rec.w; $('nPL').textContent = rec.l; $('nPD').textContent = rec.d; $('nPPct').textContent = n ? Math.round(100 * rec.w / n) + '%' : '-';
  const pts = games.filter((g) => g.rated).reverse(), svg = $('nPGraph'); svg.textContent = '';
  if (pts.length >= 2) {
    const ys = [pts[0].before, ...pts.map((g) => g.after)], lo = Math.min(...ys) - 10, hi = Math.max(...ys) + 10, X = (i) => (i / (ys.length - 1)) * 300, Y = (v) => 56 - (v - lo) / (hi - lo) * 52;
    svg.innerHTML = `<line x1="0" y1="${Y(1500)}" x2="300" y2="${Y(1500)}"></line><polyline points="${ys.map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ')}"></polyline>`;
  }
  svg.style.display = pts.length >= 2 ? '' : 'none';
  $('nPNote').textContent = t('n.ratedOnly');
  const el = $('nPHist'); el.textContent = '';
  if (!games.length) { const d = document.createElement('div'); d.className = 'net-empty'; d.textContent = t(HIST ? 'n.noGames' : 'n.loading'); el.appendChild(d); return; }
  for (const g of games) {
    const row = document.createElement('div'); row.className = 'net-item';
    const res = document.createElement('div'); res.className = 'net-res ' + (g.result === 'win' || g.result === 'loss' ? g.result : '');
    res.textContent = t(g.result === 'win' ? 'n.resW' : g.result === 'loss' ? 'n.resL' : g.result === 'draw' ? 'n.resD' : 'n.resV');
    const who = document.createElement('span'); who.textContent = (g.opp || t('n.goneOpp')) + ' · ' + t('n.kind.' + g.kind);
    const when = document.createElement('em'); when.textContent = new Date(g.at).toLocaleDateString(getLang(), { month: 'short', day: 'numeric' });
    const dl = document.createElement('div'); dl.className = 'net-delta'; if (g.rated) { const d = g.after - g.before; dl.textContent = (d >= 0 ? '+' : '') + d; dl.classList.add(d >= 0 ? 'up' : 'down'); }
    row.append(res, who, when, dl); el.appendChild(row);
  }
}
function drawList(rooms) {
  const el = $('nList'); el.textContent = '';
  if (!rooms.length) { const d = document.createElement('div'); d.className = 'net-empty'; d.textContent = t('n.noOpen'); el.appendChild(d); return; }
  const now = Date.now();
  for (const r of rooms) {
    const row = document.createElement('div'); row.className = 'net-item';
    const name = document.createElement('span'); name.textContent = (r.nick || '?') + (r.r ? ' · ' + rankOf(r.r, r.rd, t) : '');
    const mins = Math.floor((now - r.since) / 60000), age = document.createElement('em'); age.textContent = mins < 1 ? t('n.justNow') : t('n.mins', { n: mins });
    const b = document.createElement('button'); b.className = 'btn'; b.textContent = t('n.sit'); b.onclick = nDo(() => onlineJoin(r.code, 'join'), true);
    row.append(name, age, b); el.appendChild(row);
  }
}
// Both the sign-in widget and its retry control belong to the lobby visit.
function googleView(visit, name) {
  const el = $('nGoogle');
  visit.google?.end();
  const view = visit.google = new Scope(name);
  el.dataset.on = '1';
  view.onEnd(() => { delete el.dataset.on; el.textContent = ''; });
  return view;
}
// A nonce works once. On failure retire the old widget, but keep the new
// retry view mounted: an ordinary onlineShow must not issue another nonce.
async function drawGoogle() {
  const visit = LOBBY, el = $('nGoogle'), clientId = ACC.config.googleClientId;
  const widget = googleView(visit, 'google sign-in');
  const report = widget.bind((msg) => {
    const retry = googleView(visit, 'google retry');
    const b = document.createElement('button');
    b.className = 'btn net-g'; b.textContent = t('n.retry');
    b.onclick = retry.bind(() => { drawGoogle(); onlineShow(); });
    el.appendChild(b);
    onlineShow(msg);
  });
  let nonce = ''; try { nonce = await widget.wait(ACC.nonce()); } catch (_) { /* shown as a failed sign-in below, only if still current */ }
  widget.bind(() => {
    if (!nonce) { report(nDownMsg()); return; }
    googleButton(el, clientId, nonce, widget.bind((tok) => nDo(async (feedback) => {
      let r; try { r = await ACC.google(tok, nonce); } catch (_) { r = null; }
      // A sign-in submitted while the widget was current is an account
      // operation, like the other nDo writes. Its successful account change
      // can refresh the current view; its obsolete widget cannot show errors.
      if (r?.access) feedback(undefined, true); else report(!r ? nDownMsg() : nErr(r) || t('n.err.token'));
    })()), widget.bind((why) => {
      report(t('n.err.google') + (why ? ' (' + why + ')' : ''));
    }), t('n.gBtn'), widget);
  })();
}
// A ticket can arrive after Back, or after a second visit to the same lobby: each visit is a scope (ended by leaving the
// screen or by the next visit), and what its requests answer is used only while it lasts
let LOBBY = ENDED;
async function openOnline(quick = false) {
  LOBBY.end(); const visit = LOBBY = new Scope('lobby');
  visit.onEnd(() => { visit.join?.end(); visit.room?.end(); visit.google?.end(); });
  if (quick) PENDING_ROOM = ''; // the player explicitly asked for the next quick opponent
  HIST = null; profOpen = false;
  if (!ACC) ACC = makeAccount(ONLINE_API);
  // Do not briefly render the last visit's configuration on the new screen.
  ACC.config = null;
  back.online = 'title'; showScreen('online'); onlineShow();
  let cfg;
  try { cfg = await ACC.load(); delete cfg.status; } catch (_) { cfg = { status: -1 }; }
  if (!visit.alive || curScreen !== 'online') return;
  ACC.config = cfg;
  delete $('nGoogle').dataset.on; onlineShow();
  if (quick) { if (ACC.player && ACC.player.state === 'ok' && !ACC.config.status) await onlineJoin('QUICK', 'quick'); return; }
}
// how: 'quick' (sit at any open table, or open one), 'open' (a table anyone may take), 'friend' (a private table with a code), 'join' (a given table)
async function onlineJoin(code, how = 'join') {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length < 3) { onlineShow(t('n.code')); return; }
  if (curScreen !== 'online' || NET.role || NET.state === 'waiting' || NET.state === 'joining') return;
  // The ticket is a child of this lobby visit. Cancel it before exiting
  // the account or table, including automatic joins which have no button.
  LOBBY.join?.end();
  const join = LOBBY.join = new Scope('join ticket');
  let ticket;
  try { ticket = await join.wait(ACC.ticket()); }
  catch (_) { join.bind(() => { join.end(); onlineShow(nDownMsg()); })(); return; }
  join.bind(() => {
    join.end();
    if (!ticket) { onlineShow(ACC.player ? (ACC.player.state === 'ok' ? t('n.err.slow') : undefined) : t('n.err.login')); return; }
    NET.how = how; NET.seekAt = performance.now();
    NET.base = ACC.ws(); netJoin(code, null, ticket, how); onlineShow();
  })();
}
const newCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 6; i++) c += A[(Math.random() * A.length) | 0]; return c; };
// the address a friend opens to sit at this table
const roomLink = (code) => location.origin + location.pathname + '?' + (ONLINE_API ? 'api=' + encodeURIComponent(ONLINE_API) + '&' : '') + 'room=' + code;
// a call to the server from a button: failures of the network are said plainly instead of leaving the screen stuck
// (and one at a time: a second press while the first is on its way does nothing)
let nBusy = null;
const nDo = (f, abandonOnLeave = false) => async () => {
  // A ticket belongs to one lobby visit. Account-changing operations
  // remain serialized even across visits.
  if (nBusy && (!nBusy.abandonOnLeave || nBusy.visit.alive)) return;
  const op = { visit: LOBBY, abandonOnLeave }; nBusy = op;
  const live = () => nBusy === op && (!abandonOnLeave || op.visit.alive);
  // The account write can outlive its visit, but its loading and network
  // failure messages cannot. Keep serialization, retire only the visit UI.
  const slow = op.visit.later(() => { if (live()) $('nMsg').textContent = t('n.loading'); }, 600);
  // Every account action uses the same visit-owned feedback. A retired
  // visit can still have committed an account change on the server; redraw
  // the current profile in that case, without replaying its old message.
  const report = (msg, refresh = false) => {
    if (op.visit.alive) onlineShow(msg);
    else if (refresh && !abandonOnLeave) onlineShow();
  };
  try { await f(report, op.visit); } catch (_) { if (live()) report(nDownMsg()); }
  finally { op.visit.cancel(slow); if (nBusy === op) nBusy = null; }
};
$('nRetry').onclick = () => openOnline();
$('nDev').onclick = nDo(async (report) => { let id = null; try { id = localStorage.getItem('sudam.devid'); if (!id) { id = 'dev-' + Math.random().toString(36).slice(2, 10); put('sudam.devid', id); } } catch (_) { id = 'dev-' + Math.random().toString(36).slice(2, 10); } const r = await ACC.dev(id); report(r.access ? undefined : nErr(r) || t('n.err.token'), !!r.access); });
$('nAgeO').onchange = $('nAgeU').onchange = () => onlineShow();
$('nConOk').onclick = nDo(async (report) => {
  if (!$('nTerms').checked || !$('nPriv').checked) { onlineShow(t('n.err.agree')); return; }
  const age = $('nAgeO').checked ? 'over14' : $('nAgeU').checked ? 'under14' : ''; if (!age) { onlineShow(t('n.err.age')); return; }
  const r = await ACC.consent({ terms: ACC.config.legal.terms, privacy: ACC.config.legal.privacy, age, guardianEmail: age === 'under14' ? $('nGMail').value : undefined });
  if (!nBad(r)) { $('nTerms').checked = $('nPriv').checked = $('nAgeO').checked = $('nAgeU').checked = false; $('nGMail').value = ''; }
  report(nBad(r) ? nErr(r) : r.mail === false ? t('n.mailFail') : undefined, !!r.player || !ACC.player);
});
// Account exit retires the pending ticket and any waiting table before
// sending the account request. Its response may arrive after the ticket.
function accountExit(action) { PENDING_ROOM = ''; netLeave(); return action(); }
// Onboarding cancellation also deletes the account. A queued click must
// not delete a now-approved account, or survive leaving the onboarding box.
const declineAccount = (state, box) => nDo(async (report) => {
  if (curScreen !== 'online' || ACC?.player?.state !== state || !$(box).classList.contains('on')) return;
  const r = await accountExit(() => ACC.remove()); report(nBad(r) && ACC.player ? nErr(r) : undefined, !!r.player || !ACC.player);
});
$('nConNo').onclick = declineAccount('consent', 'nConsent');
$('nGCancel').onclick = declineAccount('guardian', 'nGuard');
$('nGCheck').onclick = nDo(async (report) => { const r = await ACC.me(); report(nBad(r) && ACC.player ? nErr(r) : ACC.player && ACC.player.state === 'guardian' ? t('n.gWait') : undefined, !!r.player || !ACC.player); });
$('nGAgain').onclick = nDo(async (report) => { const r = await ACC.resend(); report(nBad(r) ? t('n.err.slow') : r.mail === false ? t('n.mailFail') : t('n.gSent'), !!r.player || !ACC.player); });
$('nRestore').onclick = nDo(async (report) => { const r = await ACC.restore(); report(nBad(r) && ACC.player ? nErr(r) : undefined, !!r.player || !ACC.player); });
$('nNickOk').onclick = nDo(async (report, visit) => {
  const r = await ACC.setNick($('nNickIn').value);
  // Like the other account writes, a successful rename must refresh the
  // current account view, including onboarding that ended in a new visit.
  if (!nBad(r) && r.player) visit.nickEditFor = null;
  report(nBad(r) && ACC.player ? nErr(r) : undefined, !!r.player || !ACC.player);
});
$('nQuick').onclick = nDo(() => onlineJoin('QUICK', 'quick'), true);
$('nMake').onclick = nDo(() => onlineJoin(newCode(), 'open'), true);
$('nFriend').onclick = nDo(() => onlineJoin(newCode(), 'friend'), true);
// A queued tap can arrive after 'ready' has replaced the waiting screen.
const waitingForMatch = () => !NET.role && (NET.state === 'waiting' || NET.state === 'joining');
$('nCancel').onclick = () => {
  if (curScreen !== 'online' || !waitingForMatch()) return;
  netLeave(); onlineShow();
};
// waiting for a quick game, a practice game against the computer is played meanwhile (counts for nothing); when an
// opponent is found the online game takes its place at once, and a small note at the top says the search goes on
$('nPractice').onclick = () => {
  if (curScreen !== 'online' || NET.practice || NET.how !== 'quick' || !waitingForMatch()) return;
  NET.practice = true; AU.init();
  lastStart = { mode: 'ai', opts: { level: 2 } };
  newGame(lastStart.mode, false, lastStart.opts); seekShow();
};
$('nSeekX').onclick = () => {
  if (!NET.practice || !waitingForMatch()) return;
  netLeave(); NET.practice = false; seekShow(); toast(t('n.seekOff'));
};
function seekShow() {
  const on = !!NET.practice && waitingForMatch();
  if (!on && NET.practice && !NET.role) NET.practice = false; // the search ended (no server, cancelled): the practice goes on alone
  $('nSeek').classList.toggle('on', on); clearTimeout(seekShow.t); if (!on) return;
  const s = Math.floor((performance.now() - (NET.seekAt || performance.now())) / 1000);
  $('nSeekT').textContent = t('n.seek', { t: Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') }); $('nSeekX').textContent = t('n.seekX');
  seekShow.t = setTimeout(seekShow, 1000);
}
$('nAcctBtn').onclick = () => { acctOpen = !acctOpen; onlineShow(); };
$('nMe').onclick = () => { profOpen = true; onlineShow(); loadHist(); };
$('nProfBack').onclick = () => { profOpen = false; onlineShow(); };
$('nCopy').onclick = () => {
  const room = LOBBY.room || ENDED;
  return room.bind(async () => {
    const url = roomLink(NET.code);
    try {
      if (navigator.share && PLATFORM !== 'web') { await navigator.share({ title: t('n.title'), text: t('n.shareText', { code: NET.code }), url }); return; }
      await room.wait(navigator.clipboard.writeText(url));
      toast(t('n.copied'));
    } catch (_) { room.bind(() => window.prompt(t('n.copy'), url))(); }
  })();
};
$('nJoin').onclick = nDo(() => onlineJoin($('nCode').value, 'join'), true);
$('nRename').onclick = () => { LOBBY.nickEditFor = ACC.player.id; $('nNickIn').value = ACC.player.nick || ''; onlineShow(); };
$('nOut').onclick = $('nOut2').onclick = $('nOut3').onclick = nDo(async (report, visit) => { await accountExit(() => ACC.signOut()); visit.nickEditFor = null; report(undefined, true); });
$('nOthers').onclick = nDo(async (report) => { const r = await ACC.signOutOthers(); report(r.ok ? t('n.othersDone') : nErr(r), !ACC.player); });
$('nExport').onclick = nDo(async (report) => { const r = await ACC.export(); if (!r.player) { report(nErr(r), !ACC.player); return; } delete r.status; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' })); a.download = 'sudam-my-data.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
$('nSync').onclick = nDo(async (report) => {
  const p = ACC?.player; if (curScreen !== 'online' || !p || p.state !== 'ok' || !acctOpen) return;
  if (!p.progress && (!syncArmed || syncArmed.player !== p.id || performance.now() - syncArmed.at > 15000)) { onlineShow(t('n.syncAsk')); syncArmed = { player: p.id, at: performance.now() }; return; } // what it does is said first; the second press agrees
  syncArmed = null; const on = !p.progress, r = await (on ? ACC.progressOn() : ACC.progressOff());
  report(nBad(r) ? nErr(r) : t(on ? 'n.syncIsOn' : 'n.syncIsOff'), !!r.player || !ACC.player);
});
$('nDelete').onclick = nDo(async (report) => {
  const p = ACC?.player, cfg = ACC?.config;
  // A queued click must not act on an account panel which is no longer visible.
  if (curScreen !== 'online' || !p || p.state !== 'ok' || !cfg || cfg.status || cfg.net?.min > NET_VERSION ||
      !acctOpen || profOpen || editingNick() || NET.role || waitingForMatch()) { delArmed = null; return; }
  const now = performance.now();
  if (!delArmed || delArmed.player !== p.id || delArmed.visit !== LOBBY || !LOBBY.alive || now - delArmed.at > 5000 ||
      $('nMsg').textContent !== t('n.deleteAsk')) {
    delArmed = { player: p.id, visit: LOBBY, at: now };
    onlineShow(t('n.deleteAsk')); return;
  }
  delArmed = null;
  const r = await accountExit(() => ACC.remove()); report(nBad(r) && ACC.player ? nErr(r) : undefined, !!r.player || !ACC.player);
});
function endGame(winner, how) {
  if (!G || G.over) return;
  if (G.scen) { endScenario(winner === 0 ? 'win' : 'lose', how); return; }
  // the device that only draws the game reports how it saw the end too; the server compares the two reports
  const recorded = how === 'recorded' || how === 'recordedVoid';
  if (NET.role === 'guest' && NET.link && !NET.overSent && !recorded && !['left', 'lost', 'void', 'cut'].includes(how)) { NET.overSent = true; NET.link.send({ s: 'over', w: winner, how }); }
  G.over = { winner, how };
  if (NET.role) dropSeat();
  NET.resignPending = false;
  // A host can finish a match while browsing pause, rules or settings.
  // Retire those controls before the result animation and final board.
  if (NET.role && curScreen !== null) showScreen(null);
  if (G.mode === '2p') nextSente = winner >= 0 ? 1 - winner : 1 - G.sente;
  finishBoardInput();
  AU.countdown = false; AU.climax = false;
  const won = winner >= 0 && (G.mode === '2p' || winner === ME);
  if (winner >= 0) {
    AU.sting(won);
    G.life.later(() => AU.say(won ? 'victory' : 'defeat'), 700);
  }
  // his last word is spoken after a draw too (nothing is called out then, so it need not wait as long)
  if (G.opp) G.life.later(() => playOppVoice(winner === 1 ? 'win' : winner === 0 ? 'lose' : 'draw'), winner >= 0 ? 1900 : 900);
  if (winner >= 0 && how === 'king') { const k = G.sides[1 - winner].king; for (let i = 0; i < 40; i++) splash(k.x, k.y, i % 2 ? INK : TEAMS[winner].col, 1, 6, 1.5); impact(BURST, k.x, k.y, 34, INK); impact(WAVE, k.x, k.y, 46, TEAMS[winner].dark); G.life.later(() => impact(WAVE, k.x, k.y, 74, INK), 200); }
  const who = winner >= 0 ? TEAMS[winner].name : '', loser = winner >= 0 ? TEAMS[1 - winner].name : '';
  const won0 = winner < 0 ? null : G.mode === '2p' ? true : winner === ME;
  let note = '', next = null;
  const opp = G.opp; if (!G.replay) mindEnd();
  // the turning point of a lost rival game, worked out before the board is cleared (a replay keeps the one it came from)
  if (opp && !G.replay && (winner === 1 || winner < 0)) TURN = findTurn(how);
  let starNote = '';
  if (opp && !AUTOPLAY && !G.replay) {
    const r = OPP[opp.id] || (OPP[opp.id] = { w: 0, l: 0 }), firstWin = winner === 0 && r.w === 0;
    if (winner === 0) r.w++; else if (winner === 1) r.l++;
    const margin = G.score[0] - G.score[1];
    G.oppStars = winner === 0 ? (how === 'king' || margin >= 80 ? 3 : margin >= 30 ? 2 : 1) : 0;
    r.s = Math.max(r.s || 0, G.oppStars);
    saveOpp();
    starNote = winner === 0 ? (G.oppStars >= 3 ? t('star.full') : t(G.oppStars === 2 ? 'star.next3' : 'star.next2', { m: margin })) : t('opp.starRule');
    note = `${on(opp, 'name')}: “${winner === 0 ? on(opp, 'lose') : winner === 1 ? on(opp, 'win') : on(opp, 'draw')}”`;
    const nx = OPPONENTS[OPPONENTS.indexOf(opp) + 1];
    if (firstWin && nx && nx.hidden && !OPP._revealed) next = { label: t('rv.call'), go: () => { clearGame(); showReveal(); } };
    else if (firstWin && opp.hidden) next = { label: t('end.watch'), go: () => { clearGame(); showEnding(); } }; // 기신 has fallen: the ending
    else if (winner === 0 && nx && !(nx.hidden && !OPP._revealed)) { if (firstWin) note += '  ·  ' + t('opp.next', { name: on(nx, 'name'), role: on(nx, 'role') }); next = { label: t('opp.play', { name: on(nx, 'name') }), go: () => openSetup('ai', nx) }; } // a win: the next rival is the big button
  }
  fillResult({
    big: how === 'void' || how === 'recordedVoid' ? '無' : how === 'cut' ? '斷' : won0 === null ? '和' : won0 ? '勝' : '敗', small: how === 'void' || how === 'recordedVoid' || how === 'cut' ? '' : won0 === null ? t(recorded ? 'res.drawBig' : 'res.draw') : G.mode === '2p' ? t('res.win2p', { who }) : won0 ? t('res.win') : t('res.lose'),
    reason: recorded ? t('res.recorded') : how === 'king' ? t('res.king', { who, loser }) : how === 'resign' ? t('res.resign', { loser }) : how === 'left' ? t('res.left', { loser }) : how === 'lost' ? t('res.lost') : how === 'void' ? t('res.void') : how === 'cut' ? t('res.cut') : how === 'kings' ? t('res.kings') : t('res.time'), table: !recorded, note: G.replay ? (note ? note + '  ·  ' : '') + t('dm.practice') : note, next,
    stars: G.opp && !AUTOPLAY && !G.replay && winner === 0 ? G.oppStars : null, starRule: starNote, review: G.opp && !AUTOPLAY ? mindReview(1) : [],
    rival: !!(opp && !AUTOPLAY), turn: TURN && !AUTOPLAY ? turnText(TURN) : '', why: !recorded && winner >= 0 && winner !== ME && G.mode === 'ai' && !AUTOPLAY ? lossWhy() : ''
  });
  showOverIn(1600);
}
function endScenario(result, how) {
  if (G.over) return;
  hudMark([]);
  G.over = { winner: result === 'win' ? 0 : 1, how: how || 'scenario', result }; document.body.classList.remove('fastfwd', 'nudge');
  finishBoardInput();
  AU.countdown = false; AU.climax = false;
  const win = result === 'win', sc = G.scen;
  // a mission whose key move was made has taught what it set out to, even when the count at the end is lost: it ends with
  // the 習 seal like a drill and the way on is open, instead of praise for the move and then a defeat to be played again
  const learnt = !win && !!sc.mission && G.scState.ms === 'win' && how !== 'king', stars = win || learnt ? 1 : 0; // a day of 익히기 is done or not; no stars
  // a drill read or practised to its end is no victory: nobody was beaten (unless 동이's king fell, or the day ended on the count)
  const practised = win && !!sc.drill && !sc.count && how !== 'king';
  // (a drill done is no victory, but it ends on the same rising phrase; only the call of 승리 is left out)
  AU.sting(win || learnt); if (learnt) G.life.later(() => AU.ding(), 1200); else if (!practised) G.life.later(() => AU.say(win ? 'victory' : 'defeat'), 700);
  const prev = SCEN[sc.id] || 0; if (stars > prev) { SCEN[sc.id] = stars; saveScen(); }
  const idx = SCENARIOS.indexOf(sc), next = win && idx < SCENARIOS.length - 1 ? SCENARIOS[idx + 1] : null;
  if (win || learnt) { if (FAILS[sc.id]) { delete FAILS[sc.id]; saveFails(); } } else { FAILS[sc.id] = (FAILS[sc.id] || 0) + 1; saveFails(); }
  if (learnt) {
    tutorHide(true);
    fillResult({ big: '習', small: t('learn.read', { title: sn(sc, 'title') }), reason: t('ms.learnt'), stars: null, note: tutorText('ms.ok'), table: true,
      next: idx < SCENARIOS.length - 1 ? { label: t('sc.next'), go: () => startScenario(idx + 1) } : null });
    showOverIn(1400);
    return;
  }
  if (sc.mission && !win) {
    // a lost day ends like a real game: the score table, why (the king, or the count), and 박 훈장's hint; trying again
    // comes first, and after three losses the day can be skipped
    tutorHide(true); G.life.later(() => tutorVoice('tut.lose'), 500);
    const nf = FAILS[sc.id], skip = nf >= 3 && idx < SCENARIOS.length - 1 ? { label: t('pz.skip'), go: () => { SKIP[sc.id] = 1; saveFails(); startScenario(idx + 1); } } : null;
    fillResult({ big: '敗', small: how === 'king' ? t('ms.kingFell') : t('ms.countLost'), reason: '', stars: null, note: tutorText('pz.' + sc.pz + '.hint'), table: true, next: skip });
    $('rAgain').className = 'btn'; $('rNext').className = 'btn ghost';
    showOverIn(1200);
    return;
  }

  if (sc.coach) {
    // the first game ends like a real game, with the score table and a last word from 박 훈장
    const line = win ? 'tut.win2' : 'tut.lose'; G.life.later(() => tutorVoice(line), 1500);
    fillResult({ big: win ? '勝' : '敗', small: t(win ? 'sc.ok' : 'sc.fail', { title: sn(sc, 'title') }), reason: '', stars: null, note: tutorText(line), table: true,
      next: win && next ? { label: t('sc.next'), go: () => startScenario(idx + 1) } : !win && FAILS[sc.id] >= 3 ? { label: t('pz.skip'), go: () => { SKIP[sc.id] = 1; saveFails(); startScenario(idx + 1); } } : null });
    if (!win) { $('rAgain').className = 'btn'; $('rNext').className = 'btn ghost'; }
    showOverIn(1400);
    return;
  }
  if (win && idx === SCENARIOS.length - 1) {
    // the last step of 익히기: a graduation, then straight on to the rivals
    for (let i = 0; i < 60; i++) G.life.later(() => { splash(200 + Math.random() * (W - 400), 120 + Math.random() * (H - 240), i % 3 ? TEAMS[0].col : GOLD, 2 + Math.random() * 3, 5, 1.4); }, i * 25);
    fillResult({ big: '勝', small: t('learn.done'), reason: '', stars: null, note: t('learn.doneNote'), table: true,
      next: SEEN.grad || Q.has('noscene') ? { label: t('learn.toSolo'), go: () => { clearGame(); toSolo(); } } : { label: t('learn.next'), go: () => { clearGame(); showGraduation(toSolo); } } });
    showOverIn(1800);
    return;
  }
  if (win && sc.count) {
    // a drill that ends on the count shows it, land and prisoners side by side, with 박 훈장's last word on it
    fillResult({ big: '勝', small: t('sc.ok', { title: sn(sc, 'title') }), reason: '', stars: null, note: tutorText('dr.' + sc.id.slice(2) + '.end'), table: true,
      next: next ? { label: t('sc.next'), go: () => startScenario(idx + 1) } : null });
    showOverIn(1400);
    return;
  }
  if (practised && next) { tutorHide(true); G.life.later(() => cheerNext(SCENARIOS.indexOf(next), sc), 300); return; }
  if (win && next) { for (let i = 0; i < 24; i++) G.life.later(() => splash(200 + Math.random() * (W - 400), 120 + Math.random() * (H - 240), i % 3 ? TEAMS[0].col : GOLD, 2 + Math.random() * 2, 4, 1.2), i * 30); G.life.later(() => cheerNext(SCENARIOS.indexOf(next)), 500); return; }
  fillResult({ big: win ? '勝' : '敗', small: t(win ? 'sc.ok' : 'sc.fail', { title: sn(sc, 'title') }), reason: t('sc.goal', { goal: sn(sc, 'goal') }), stars: null, note: win ? '' : t('sc.tip', { tip: sn(sc, 'tip') }), table: sc.id === 'first-match', next: next ? { label: t('sc.next'), go: () => startScenario(SCENARIOS.indexOf(next)) } : null });
  showOverIn(1400);
}

// the day's key move made or missed (nothing on screen names it; 박 훈장's opening words and his hint point at it): the
// game goes on to the end either way. Made, 박 훈장 praises it; either way the rival plays on from here (the day's after())
function missionEnds(r) {
  const sc = G.scen, A = scenarioAPI(); G.scState.ms = r; G.hinted = false;
  if (r === 'win') { tutorHide(true); G.life.later(() => { if (!G.over) tutorSay('ms.ok', { again: true }); }, 300); }
  // the day's move made: answered as a step of a drill is, where it was made (or the mark that showed it), with gold over it
  if (r === 'win') { const a = G.actAt && performance.now() - G.actAt.at < 4000 ? G.actAt : G.lastMark || G.sides[0].king; stepCleared(a, { gesture: true, big: true, k: 1 }); for (let i = 0; i < 10; i++) G.life.later(() => splash(a.x + (Math.random() - 0.5) * 160, a.y + (Math.random() - 0.5) * 110, GOLD, 3, 3, 1), i * 40); }
  if (sc.after) sc.after(A, r); else { A.calm(false); if (sc.opp) G.aiOn = true; }
}

// ===================================================================== scenario helpers
function snap(x, y) {
  for (let r = 0; r <= 240; r += 8) for (let k = 0; k < (r ? 12 : 1); k++) {
    const a = k / 12 * Math.PI * 2, px = clamp(x + Math.cos(a) * r, 40, W - 40), py = clamp(y + Math.sin(a) * r, 40, H - 40), t = gridT(px, py);
    if (walkable(px, py) && t !== T.FORD && t !== T.BRIDGE && Math.abs(px - riverX(MAP, py)) > CFG.riverHalf + 10) return { x: px, y: py };
  }
  return { x, y };
}
function addSoldier(team, x, y, mode, tag) {
  const p = snap(x, y);
  G.soldiers.push({ id: sid(), team, x: p.x, y: p.y, vx: 0, vy: 0, mode, ax: p.x, ay: p.y, cox: 0, coy: 0, ph: Math.random() * 6.28, born: 1, flash: 0, rethink: 1 + Math.random() * 2, dodge: Math.random() < 0.5 ? -1 : 1, engaged: 0, yaw: team ? -1.57 : 1.57, atari: 0, tag });
}
// ?pzp=a:1,b:2 hands numbers to a step's setup, for tuning it
const PZP = Object.fromEntries((Q.get('pzp') || '').split(',').filter(Boolean).map((kv) => { const [k, v] = kv.split(':'); return [k, +v]; }));
function scenarioAPI() {
  return {
    get G() { return G; }, get state() { return G.scState; }, get t() { return G.time; }, get used() { return G.time; }, params: PZP,
    spot: (fx, fy) => snap(fx * W, fy * H),
    say: (key, opt) => tutorSay(key, opt), hush: () => tutorHide(), cleared: (at, o) => stepCleared(at, o), cut: () => tutorCut(), read: () => tutorRead(),
    // the golden line kept away until a lesson comes to it (it is not seen and settles nothing)
    sweep: (on) => { G.noSweep = !on; }, speaking: () => tutorBusy(), heard: (k) => tutorHeard(k), slow: (on) => setSlow(on),
    // pause: the board stops until the next touch; calm: the computer only builds on its own side
    pause: () => { G.audioAt = null; G.frozen = true; document.body.classList.add('studying'); }, fast: (n) => { if (G.fast !== n) { G.fast = n; document.body.classList.toggle('fastfwd', n > 1); } }, calm: (on) => { G.aiCalm = on === true ? 2 : on || 0; }, lastAct: () => lastActAt, oppSay: (line) => oppSays(line), room: () => CFG.cap - used(0), KI_MAX: CFG.kiMax,
    W, H, riverHalf: CFG.riverHalf, riverX: (y) => riverX(MAP, y), crossings: () => MAP.bridges.concat([MAP.ford]), lineOK: (x, y) => lineOK(0, x, y), get stats() { return G.stats; },
    // the nearest spot where the player may place a seal, searching outward from a point
    near(x, y) { for (let r = 0; r < 260; r += 12) for (let a = 0; a < 6.28; a += 0.5) { const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (canPlace(0, px, py)) return { x: px, y: py }; } return { x, y }; },
    open(fx, fy) { return this.near(fx * W, fy * H); },
    // the open ground nearest a point (no mountain, stones or water within r), on the given side of the river
    openGround(fx, fy, r, side) {
      const x0 = fx * W, y0 = fy * H, flat = (x, y) => { for (let yy = -r; yy <= r; yy += 18) for (let xx = -r; xx <= r; xx += 18) { if (xx * xx + yy * yy > r * r) continue; const tt = gridT(x + xx, y + yy); if (tt !== T.GRASS && tt !== T.FOREST) return false; } return true; };
      for (let d = 0; d < 320; d += 14) for (let a = 0; a < 6.28; a += 0.35) { const x = x0 + Math.cos(a) * d, y = y0 + Math.sin(a) * d; if ((side === undefined || sideOf(x, y) === side) && flat(x, y)) return snap(x, y); if (d === 0) break; }
      return snap(x0, y0);
    },
    can: (p) => !!p && canPlace(0, p.x, p.y),
    // can a person really draw this: a press at the start makes a wall (not a command), and every point is allowed
    drawable: (path) => !!path && path.length > 1 && canPlace(0, path[0][0], path[0][1]) && path.every(([x, y]) => lineOK(0, x, y)),
    // the seal spot in a box that would bring the most new land (checked against the real territory rule)
    bestSeal(box, n, avoid) {
      computeTerritory(); const base = landNow(0); let best = null, bg = -1;
      for (let y = box.y0; y <= box.y1; y += 26) for (let x = box.x0; x <= box.x1; x += 26) {
        if (!canPlace(0, x, y) || (avoid || []).some((q) => q && dist(q.x, q.y, x, y) < 150)) continue;
        const g = landIf(0, sealPts(x, y, n || 12)) - base; if (g > bg) { bg = g; best = { x, y, gain: g }; }
      }
      return best;
    },
    // of several candidate walls, the one that can really be drawn and encloses the most land per soldier
    bestWall(cands, minGain) {
      computeTerritory(); const base = landNow(0); let best = null, bs = -1;
      for (const path of cands) {
        if (path.length < 4 || !path.every(([x, y]) => lineOK(0, x, y)) || !canPlace(0, path[0][0], path[0][1])) continue;
        const L = pathLen(path); if (L > 600) continue;
        const g = landIf(0, wallPts(path)) - base, sc = g / (L / 12);
        if (g >= (minGain || 12) && sc > bs) { bs = sc; best = path; best.gain = g; best.need = Math.ceil(L / 12) + 2; }
      }
      return best;
    },
    arc(cx, cy, r, a0, a1, n) { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return o; },
    // half circles leaning on the top, bottom and left edges
    edgeArcs() {
      const o = [], xr = (y) => riverX(MAP, y) - CFG.riverHalf - 140;
      for (let x = 160; x < xr(60); x += 40) for (const r of [80, 105]) o.push(this.arc(x, 34, r, Math.PI * 0.02, Math.PI * 0.98, 12));
      for (let x = 160; x < xr(H - 60); x += 40) for (const r of [80, 105]) o.push(this.arc(x, H - 34, r, Math.PI * 1.02, Math.PI * 1.98, 12));
      for (let y = 140; y < H - 140; y += 40) for (const r of [80, 105]) o.push(this.arc(34, y, r, -Math.PI * 0.48, Math.PI * 0.48, 12));
      return o;
    },
    // soldiers of a side that a charge would send: on the rival's side and within reach of the rival king
    reach: (team, idle) => { const K = G.sides[1 - team].king; let n = 0; for (const s of G.soldiers) if (s.team === team && s.mode !== 'guard' && !(idle && s.mode === 'free') && sideOf(s.x, s.y) !== team && dist(s.x, s.y, K.x, K.y) < CHARGE_R) n++; return n; },
    across: (team) => { let n = 0; for (const s of G.soldiers) if (s.team === team && sideOf(s.x, s.y) !== team) n++; return n; },
    group(team, x, y, n, mode, tag) { for (let i = 0; i < n; i++) { const rr = 9 * Math.sqrt(i), a = i * 2.39996 + (team ? Math.PI : 0); addSoldier(team, x + Math.cos(a) * rr, y + Math.sin(a) * rr, mode || 'hold', tag); } },
    ring(team, cx, cy, r, a0, a1, n, mode, tag) { for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * (n > 1 ? i / (n - 1) : 0); addSoldier(team, cx + Math.cos(a) * r, cy + Math.sin(a) * r, mode || 'wall', tag); } },
    // settle at once the ground of ours inside a circle (the golden line's work, without waiting for it)
    settleIn(x, y, r) { for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) { const c = ty * TW + tx, cx = tx * TC + TC / 2, cy = ty * TC + TC / 2; if ((cx - x) ** 2 + (cy - y) ** 2 <= r * r && G.live[c] === 0) { G.settled[c] = 0; G.str[c] = 4; } } },
    lastLine: () => { for (let i = G.barracks.length - 1; i >= 0; i--) { const b = G.barracks[i]; if (b.team === 0 && b.anchors) return b; } return null; },
    settle() { rebuildHash(); computeTerritory(); for (let c = 0; c < TN; c++) { const L = G.live[c]; if (L === 0 || L === 1) { G.settled[c] = L; G.str[c] = 4; } } },
    // where a tagged band will stand once it has carried out its order (its middle now, if it has none)
    bound: (tag) => { let x = 0, y = 0, n = 0; for (const s of G.soldiers) if (s.tag === tag) { x += s.ax ?? s.x; y += s.ay ?? s.y; n++; } return n ? { x: x / n, y: y / n, n } : null; },
    // a spot len paces on from p over open ground on the same bank: straight toward the rival if there is room, else
    // slanting up or down, else along the river; never back toward our own edge while any of these is open
    onward(p, len, slant) {
      const dir = G.sides[0].king.x < G.sides[1].king.x ? 1 : -1, v = p.y > H / 2 ? -1 : 1, bank = sideOf(p.x, p.y);
      const turns = slant ? [0.25, 0.35, -0.25, -0.35, 0.5, -0.5, 0] : [0, 0.12, -0.12, 0.25, -0.25, 0.35, -0.35, 0.5, -0.5];
      for (const l of [len, len * 0.75]) for (const k of turns) {
        const ux = dir * Math.cos(k * Math.PI), uy = v * Math.sin(k * Math.PI); let open = true;
        for (let d = 20; d <= l && open; d += 10) open = walkable(p.x + ux * d, p.y + uy * d) && sideOf(p.x + ux * d, p.y + uy * d) === bank;
        const at = { x: p.x + ux * l, y: p.y + uy * l }; if (open && canPlace(0, at.x, at.y)) return at;
      }
      return this.near(p.x + dir * len, p.y);
    },
    // a rival with nobody thinking at home (noAI) still looks after his king: once a band of ours is near him he calls
    // soldiers to his side, between the king and the band, with whatever ki he has, a moment after he sees it
    kingAnswer(o) {
      const sd = G.sides[1], K = sd.king, S = G.scState; let x = 0, y = 0, n = 0;
      for (const s of G.soldiers) if (s.team === 0 && dist(s.x, s.y, K.x, K.y) < o.see) { x += s.x; y += s.y; n++; }
      if (n < 6) { S.seenKing = 0; return; }
      if (!S.seenKing) { S.seenKing = G.time; return; }
      if (G.time - S.seenKing < 1.2 || G.time < (S.answerAt || 0) || (S.answers || 0) >= o.times || sd.ki < 3) return;
      const d = dist(x / n, y / n, K.x, K.y) || 1, p = this.homeSpot(K.x + (x / n - K.x) / d * 40, K.y + (y / n - K.y) / d * 40);
      if (p && placePoint(1, p.x, p.y, Math.min(o.most, Math.floor(sd.ki)), true, null, 'guard')) { S.answerAt = G.time + o.every; S.answers = (S.answers || 0) + 1; }
    },
    homeSpot(x, y) { for (let r = 0; r < 90; r += 12) for (let a = 0; a < 6.28; a += 0.5) { const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (canPlace(1, px, py)) return { x: px, y: py }; } return null; },
    // a tagged band walks to a place in a tighter shape, fighting what it meets
    march(tag, x, y) { const c = this.bound(tag); if (c) for (const s of G.soldiers) if (s.tag === tag) { s.ax = x + (s.ax - c.x) * 0.6; s.ay = y + (s.ay - c.y) * 0.6; s.march = true; s.atk = true; } },
    // while a drill explains a fight under way, soldiers clash but nobody falls
    truce: (on) => { G.truce = on; }, holdKing: (on) => { G.kingHeld = on; }, // our king stands where he is while he is spoken of
    // a puzzle's prey band claims no ground of its own, so the net around it can be drawn whenever the player is ready
    soften: (tag, w) => { for (const s of G.soldiers) if (s.tag === tag) s.infl = w; },
    tagged: (tag) => { let n = 0; for (const s of G.soldiers) if (s.tag === tag) n++; return n; },
    // a tagged band that has an eye of its own (alive for good, as in Go)
    eyed: (tag) => G.soldiers.some((s) => s.tag === tag && G.time - (s.eyed ?? -9) < 3),
    // 연습 판 (drills): the 다음 button pressed since a moment, a press refused since a moment, score panels to point at
    next: (since) => (G.tutorNextAt || 0) > since, denied: (since) => (G.deniedAt || 0) > since, hud: (ids) => hudMark(ids), kingHP: CFG.kingHP, kingNoSeal: CFG.kingNoSeal,
    center: (tag) => { let x = 0, y = 0, n = 0; for (const s of G.soldiers) if (s.tag === tag) { x += s.x; y += s.y; n++; } return n ? { x: x / n, y: y / n, n } : null; },
    walkable: (x, y) => walkable(x, y), pc: () => isPC(), ground: (x, y) => { const t = gridT(x, y); return t === T.MOUNT ? 'mount' : t === T.STONE ? 'stone' : t === T.FOREST ? 'forest' : t === T.BRIDGE ? 'bridge' : t === T.FORD ? 'ford' : t === T.RIVER ? 'river' : 'grass'; }, unpick: () => clearSel(), zone: (on) => { G.zoneOn = !!on; }, clock: (secs) => { G.timeLeft = secs; G.markDone = secs; if (secs <= 30) G.warned30 = G.warned30b = true; G.clockOn = true; document.body.classList.remove('freeplay'); }, sweepX: () => G.sweepCol < 0 ? -1 : (G.sente ? TW - 1 - G.sweepCol : G.sweepCol) * TC + TC / 2
  };
}

// ===================================================================== drawing
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), e3 = new THREE.Euler(), off = new THREE.Vector3(), tmpC = new THREE.Color();
const WHITE = new THREE.Color(0xffffff), FIXED = new THREE.Color(0x8a857c); // FIXED: soldiers a pick cannot move, greyed for a moment
// small ink rings where the player's squads are heading
const markPool = [];
function drawSquadMarks() {
  const L = G ? squadLines().filter((l) => (l[0] === 0 && !AUTOPLAY) || G.mode === '2p') : [];
  while (markPool.length < L.length) { const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.25, 28), new THREE.MeshBasicMaterial({ color: 0x201f23, transparent: true, opacity: 0.32, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.renderOrder = 5; scene.add(m); markPool.push(m); }
  const t = performance.now() / 1000;
  markPool.forEach((m, i) => {
    const l = L[i]; m.visible = !!l; if (!l) return;
    m.position.set(toX(l[3]), groundY(l[3], l[4]) + 0.3, toZ(l[4]));
    m.scale.setScalar((l[5] === 'king' ? 2.6 : l[5] === 'defend' ? 2.0 : 1.5) * (1 + 0.06 * Math.sin(t * 3 + i)));
    m.material.color.set(l[5] === 'king' || l[5] === 'hunt' ? TEAMS[l[0]].css : '#201f23');
  });
}
// 익히기 guide marks: an ink ring where to press, an arrow to flick, a dotted line to draw, a double pulse to tap twice
const gcv = $('guideCv'), gx = gcv.getContext('2d'), gv = new THREE.Vector3();
let guideShown = '';
// why a seal cannot go here, shown on the board: hatching over the nearby ground that is closed, the enemy king's circle,
// the enemy soldiers too close, a filling ring for the cooldown, a flashing bar for ki or soldiers
function showDeny(team, x, y, kind, wait) { // wait: it may be the first of two taps, so 박 훈장 holds his word until that is known
  const fx = { x, y, kind, t0: performance.now(), pts: [], near: [] };
  if (kind === 'place') {
    // only ground closed by the play is washed red (the enemy's land, his soldiers near): water, bridges, fords, mountains
    // and stony ground are closed by their look already, and a red wash along the river read as a stray bar by a bridge
    for (let dy = -168; dy <= 168; dy += 14) for (let dx = -168; dx <= 168; dx += 14) { const d = Math.hypot(dx, dy); if (d <= 168 && lineGround(x + dx, y + dy) && (G.holds.size ? !lineOK(team, x + dx, y + dy) : placeWhy(team, x + dx, y + dy))) fx.pts.push([x + dx, y + dy, d]); }
  }
  if (kind === 'ki' || kind === 'cap') { const sx = team ? 'R' : 'L', el = kind === 'ki' ? $('ki' + sx).parentElement : $('meta' + sx); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  G.denyFx = fx; G.deniedAt = performance.now();
  if (team === ME && !wait) lessonWhy(kind === 'place' ? (G.holds.size ? 'line' : 'place') : kind);
}
// 익히기: when a gesture fails or falls short, 박 훈장 says why (once in a while for each reason), and the lesson's own
// line comes back when he is done: the red wash, a line cut short, ki run out, the army full
function lessonWhy(kind) {
  if (HEADLESS || !G || !G.scen || !(G.scen.drill || G.scen.coach) || G.over || !tutorText('why.' + kind)) return;
  // the step asked for this very press and explains it itself (the finger may lift only after the step has gone on)
  if (kind === 'place' && ((G.scen.refused && G.scen.refused(G.scState)) || performance.now() - (G.askedDeny || -1e9) < 6000)) return;
  const now = performance.now(); G.whyAt = G.whyAt || {}; if (now - (G.whyAt[kind] || -1e9) < 25000) return; G.whyAt[kind] = now;
  // (said now or not at all: a reason heard after the player has gone on would belong to nothing on the board)
  const i = G.scState && G.scState.i; G.whySpoke = now; if (G.scen.drill) tutorCut(); tutorSay('why.' + kind, { again: true, show: true, current: () => G.scState && G.scState.i === i && performance.now() - now < 3000 });
}
// the closed ground shows as a faint wash that fades away; overlapping spots are merged first so the wash stays even
const denyCv = document.createElement('canvas'), dx2 = denyCv.getContext('2d');
// while a line is being drawn: a translucent stone where each soldier will stand
function drawLinePreview() {
  if (!G || G.over) return;
  for (const h of G.holds.values()) {
    if (h.farNote && performance.now() - h.at0 > TAP_MS) { h.farNote = false; toast(t('far')); }
    if (!h.line || h.path.length < 2 || h.count <= 0 || (h.team !== 0 && G.mode !== '2p')) continue;
    const { anchors } = lineAnchors(h.path, h.count), col = TEAMS[h.team].css, [ex] = scr(h.path[0][0] + 5, h.path[0][1]), r = Math.max(2.5, Math.abs(ex - scr(h.path[0][0], h.path[0][1])[0]) * 0.9);
    gx.save(); gx.fillStyle = col; gx.strokeStyle = 'rgba(32,31,35,0.55)'; gx.lineWidth = 1;
    for (const [x, y] of anchors) { const [sx, sy] = scr(x, y); gx.globalAlpha = 0.6; gx.beginPath(); gx.arc(sx, sy, r, 0, Math.PI * 2); gx.fill(); gx.globalAlpha = 0.5; gx.stroke(); }
    gx.restore();
  }
}
// what a press is about to do, shown at once: on ground the rival holds, a ring that fills while the finger stays
// (the gathering starts when it closes) with the word for it; a gathering under way keeps its word; and a charge
// draws its way to the rival king for a moment, so a double tap reads as an attack on the king, not a march to the spot
function drawCues(now) {
  if (!G || G.over) return;
  const word = (x, y, w, a) => { gx.save(); gx.globalAlpha = a; gx.font = '600 14px "Noto Serif KR", serif'; gx.textAlign = 'center'; gx.textBaseline = 'middle'; gx.lineWidth = 3; gx.strokeStyle = 'rgba(247,241,228,0.95)'; gx.strokeText(w, x, y); gx.fillStyle = 'rgba(32,31,35,0.95)'; gx.fillText(w, x, y); gx.restore(); };
  const c = G.cmds[0]; if (c && c.move) { const [x, y] = scr(c.x, c.y); word(x, y - 36, tr('cue.move'), 1); }
  if (G.atkCue) { const age = performance.now() - G.atkCue.at; if (age > 1200) G.atkCue = null; else { const [x, y] = scr(G.atkCue.x, G.atkCue.y); word(x, y - 30, tr('cue.atk'), 1 - age / 1200); } }
  const f = G.chargeFx; if (f) {
    const a = 1 - (performance.now() - f.t0) / 1800; if (a <= 0) { G.chargeFx = null; return; }
    const k = G.sides[1 - f.team].king, [x0, y0] = scr(f.x, f.y), [x1, y1] = scr(k.x, k.y), d = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / d, uy = (y1 - y0) / d;
    const ex = x1 - ux * 30, ey = y1 - uy * 30; // the head stops short of the king
    gx.save(); gx.globalAlpha = Math.min(1, a * 1.6); gx.strokeStyle = TEAMS[f.team].css; gx.fillStyle = TEAMS[f.team].css; gx.lineWidth = 4; gx.setLineDash([12, 8]); gx.lineDashOffset = -now / 30;
    gx.beginPath(); gx.moveTo(x0, y0); gx.lineTo(ex, ey); gx.stroke(); gx.setLineDash([]);
    gx.beginPath(); gx.moveTo(ex + ux * 14, ey + uy * 14); gx.lineTo(ex - uy * 9, ey + ux * 9); gx.lineTo(ex + uy * 9, ey - ux * 9); gx.closePath(); gx.fill(); gx.restore();
    word((x0 + ex) / 2, (y0 + ey) / 2 - 18, tr('cue.charge'), Math.min(1, a * 1.6));
  }
}
function drawDeny(now) {
  const fx = G && G.denyFx; if (!fx) return;
  const a = (now - fx.t0) / 1300; if (a >= 1) { G.denyFx = null; return; }
  const al = (1 - a) * (1 - a * 0.5), [cx, cy] = scr(fx.x, fx.y);
  if (fx.kind === 'cool') { const sd = G.sides[0], k = 1 - clamp(sd.cool / CFG.cooldown, 0, 1); gx.beginPath(); gx.arc(cx, cy, 16, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); gx.strokeStyle = 'rgba(32,31,35,' + al * 0.7 + ')'; gx.lineWidth = 3; gx.stroke(); if (sd.cool <= 0) G.denyFx = null; return; }
  if (!fx.pts.length) return;
  if (denyCv.width !== gcv.width || denyCv.height !== gcv.height) { denyCv.width = gcv.width; denyCv.height = gcv.height; }
  const dpr = gcv.width / innerWidth, r = Math.abs(scr(fx.x + 11, fx.y)[0] - cx) + 2;
  dx2.setTransform(dpr, 0, 0, dpr, 0, 0); dx2.clearRect(0, 0, innerWidth, innerHeight); dx2.fillStyle = '#9b2f22'; dx2.beginPath();
  for (const [px, py] of fx.pts) { const [sx, sy] = scr(px, py); dx2.moveTo(sx + r, sy); dx2.arc(sx, sy, r, 0, Math.PI * 2); }
  dx2.fill();
  // fade toward the edge of the sampled area so it never shows as a hard disc
  const [ex] = scr(fx.x + 168, fx.y), R = Math.abs(ex - cx), gr = dx2.createRadialGradient(cx, cy, R * 0.35, cx, cy, R);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  dx2.globalCompositeOperation = 'destination-in'; dx2.fillStyle = gr; dx2.fillRect(0, 0, innerWidth, innerHeight); dx2.globalCompositeOperation = 'source-over';
  gx.save(); gx.setTransform(1, 0, 0, 1, 0, 0); gx.globalAlpha = al * 0.4; gx.filter = 'blur(' + Math.round(4 * dpr) + 'px)'; gx.drawImage(denyCv, 0, 0); gx.restore();
}
function scr(x, y) { gv.set(toX(x), groundY(x, y), toZ(y)).project(camera); return [(gv.x + 1) / 2 * innerWidth, (1 - gv.y) / 2 * innerHeight]; }
// a short word over a guide mark in the lessons (press here, draw along), in a paper tag
function guideWord(x, y, key, v) {
  const w = t(key, v);
  gx.font = '600 15px "Noto Serif KR", serif'; const tw = gx.measureText(w).width; gx.textAlign = 'center'; gx.textBaseline = 'middle';
  x = Math.max(tw / 2 + 14, Math.min(innerWidth - tw / 2 - 14, x)); y = Math.max(112, y); // kept whole on the screen, below the score panels
  gx.fillStyle = 'rgba(247,241,228,0.94)'; gx.strokeStyle = 'rgba(179,53,42,0.8)'; gx.lineWidth = 1.5; gx.beginPath(); gx.roundRect(x - tw / 2 - 9, y - 13, tw + 18, 26, 6); gx.fill(); gx.stroke();
  gx.fillStyle = 'rgba(32,31,35,0.95)'; gx.fillText(w, x, y + 1); gx.textBaseline = 'alphabetic';
}
// the ground round the enemy king where no seal may go: a dotted ring while the player's finger is down, or when a press there was refused
function drawZones(now) {
  if (!G || G.over || G.mode === '2p') return;
  // while a finger is down it shows only as the finger (or the end of the line being drawn) comes near it: full within
  // a short step of the ring, gone a few hundred paces away, so a seal at home is not crowded by a warning it cannot break
  const fx = G.denyFx, k = G.sides[1].king; let a = 0;
  for (const h of G.holds.values()) if (h.team === 0) { const e = h.path && h.path.length ? h.path[h.path.length - 1] : [h.x, h.y], d = dist(e[0], e[1], k.x, k.y) - CFG.kingNoSeal; a = Math.max(a, 0.45 * clamp(1 - (d - 80) / 220, 0, 1)); }
  if (fx && fx.kind === 'place' && dist(fx.x, fx.y, k.x, k.y) < CFG.kingNoSeal + 60) a = Math.max(a, 0.9 * (1 - (now - fx.t0) / 1300));
  if (G.zoneOn) a = Math.max(a, 0.75); // a drill keeps the ring in view while 박 훈장 explains it
  if (a <= 0.02) return;
  gx.save(); gx.setLineDash([4, 7]); gx.lineDashOffset = -now / 80; gx.strokeStyle = 'rgba(155,47,34,' + (a * 0.7).toFixed(3) + ')'; gx.lineWidth = 2; gx.beginPath();
  for (let i = 0; i <= 64; i++) { const an = i / 64 * Math.PI * 2, [x, y] = scr(k.x + Math.cos(an) * CFG.kingNoSeal, k.y + Math.sin(an) * CFG.kingNoSeal); i ? gx.lineTo(x, y) : gx.moveTo(x, y); }
  gx.stroke(); gx.restore();
}
// 박 훈장 speaks of the two sides of the board (진영): each half is washed in its colour up to the river, the river is
// traced as the border between them, and each half is named where it lies, by its own king
function drawSides(now, sc) {
  const K = G.sides[0].king, E = G.sides[1].king, mineLeft = K.x < riverX(MAP, K.y), a = 0.75 + 0.25 * Math.sin(now / 420);
  const ys = []; for (let y = 0; y <= H; y += 20) ys.push(Math.min(y, H));
  const half = (left) => { gx.beginPath(); ys.forEach((y, i) => { const [x1, y1] = scr(riverX(MAP, y), y); i ? gx.lineTo(x1, y1) : gx.moveTo(x1, y1); }); for (const y of [H, 0]) { const [x1, y1] = scr(left ? 0 : W, y); gx.lineTo(x1, y1); } gx.closePath(); };
  const col = (tm, al) => { const c = TEAMS[tm].col; return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${al.toFixed(3)})`; };
  gx.save(); half(mineLeft); gx.fillStyle = col(0, 0.16 * a); gx.fill(); half(!mineLeft); gx.fillStyle = col(1, 0.17 * a); gx.fill();
  gx.setLineDash([10, 8]); gx.lineDashOffset = -now / 60; gx.lineWidth = 3; gx.strokeStyle = 'rgba(32,31,35,0.55)'; gx.beginPath();
  ys.forEach((y, i) => { const [x1, y1] = scr(riverX(MAP, y), y); i ? gx.lineTo(x1, y1) : gx.moveTo(x1, y1); }); gx.stroke(); gx.restore();
  const name = tx('op.' + (sc.opp || 'dongi') + '.name', (OPPONENTS.find((o) => o.id === sc.opp) || OPPONENTS[0]).name);
  for (const [k, key] of [[K, 'gd.sideMe'], [E, 'gd.sideFoe']]) { const [x1, y1] = scr((k.x + riverX(MAP, k.y)) / 2, k.y - 150); guideWord(x1, y1, key, { name }); } // (above the kings: 박 훈장's words sit at the foot of the screen)
}
let tutorUp = false;
function drawGuide(now) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (gcv.width !== Math.round(innerWidth * dpr) || gcv.height !== Math.round(innerHeight * dpr)) { gcv.width = Math.round(innerWidth * dpr); gcv.height = Math.round(innerHeight * dpr); }
  gx.setTransform(dpr, 0, 0, dpr, 0, 0); gx.clearRect(0, 0, innerWidth, innerHeight);
  drawDeny(now); drawZones(now); drawLinePreview(); drawCues(now);
  const sc = G && G.scen, g = sc && sc.guide && !G.over && !uiOpen() && (!sc.mission || G.hinted) ? sc.guide(scenarioAPI()) : null;
  if (g) G.lastMark = g.at || (g.pts && g.pts.length ? { x: g.pts[g.pts.length - 1][0], y: g.pts[g.pts.length - 1][1] } : G.lastMark);
  const txt = g && g.text ? sn(sc, g.text) : '';
  if (txt !== guideShown) { guideShown = txt; $('guideText').textContent = txt; $('guideText').style.display = txt ? 'block' : 'none'; }
  // 박 훈장's bubble moves up out of the way when the mark is low on the screen
  { let low = false; if (g && g.at) low = scr(g.at.x, g.at.y)[1] > innerHeight - 150; else if (g && g.pts) low = g.pts.some(([x, y]) => scr(x, y)[1] > innerHeight - 150); if (low !== tutorUp) { tutorUp = low; $('tutor').classList.toggle('up', low); } }
  if (g && g.sides) drawSides(now, sc);
  if (!g || g.kind === 'note') return;
  const t = now / 1000, red = 'rgba(179,53,42,', ink = 'rgba(32,31,35,';
  const ring = (x, y, r, a, w) => { gx.beginPath(); gx.arc(x, y, r, 0, Math.PI * 2); gx.strokeStyle = red + a + ')'; gx.lineWidth = w; gx.stroke(); };
  if (g.kind === 'path' && g.pts && g.pts.length > 1) {
    const P = g.pts.map(([x, y]) => scr(x, y));
    gx.setLineDash([7, 7]); gx.lineDashOffset = -t * 30; gx.lineCap = 'round';
    gx.beginPath(); P.forEach(([x, y], i) => i ? gx.lineTo(x, y) : gx.moveTo(x, y)); gx.strokeStyle = red + '0.85)'; gx.lineWidth = 3.5; gx.stroke(); gx.setLineDash([]);
    // the word goes over the whole stroke (not on it), or under it when the stroke is near the top
    if ((sc.coach || sc.mission || sc.drill) && !(LEARN.path >= LEARNED)) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } guideWord((x0 + x1) / 2, y0 - 26 < 112 ? y1 + 28 : y0 - 26, 'gd.path'); }
    ring(P[0][0], P[0][1], 14 + 4 * Math.sin(t * 4), 0.7, 2.5);
    // a finger dot travelling the path
    let L = 0; const seg = []; for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); seg.push(l); L += l; }
    let d = ((t * 0.45) % 1.3) / 1.0 * L; if (d <= L) { let i = 0; while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; } const u = d / (seg[i] || 1), x = P[i][0] + (P[i + 1][0] - P[i][0]) * u, y = P[i][1] + (P[i + 1][1] - P[i][1]) * u; gx.beginPath(); gx.arc(x, y, 9, 0, 7); gx.fillStyle = ink + '0.55)'; gx.fill(); }
    return;
  }
  if (!g.at) return;
  const [x, y] = scr(g.at.x, g.at.y);
  if (g.kind === 'look') { const ph = (t * 0.7) % 1; ring(x, y, 34 + ph * 26, 0.6 * (1 - ph), 2.5); ring(x, y, 34, 0.85, 3); if (g.watch) guideWord(x, y - 52 < 112 ? y + 56 : y - 52, 'gd.watch'); return; } // 박 훈장 points at something to see, nothing to do
  if (g.kind === 'tap') { const ph = (t * 1.2) % 1; ring(x, y, 12 + ph * 26, 0.75 * (1 - ph), 3); ring(x, y, 14, 0.9, 3); gx.beginPath(); gx.arc(x, y, 6, 0, 7); gx.fillStyle = red + '0.9)'; gx.fill(); if (!(LEARN.tap >= LEARNED)) guideWord(x, y - 30 < 112 ? y + 34 : y - 30, isPC() ? 'gd.tap.pc' : 'gd.tap'); return; }
  if (g.kind === 'press' || g.kind === 'flick') {
    if (g.area) { const [ax] = scr(g.at.x + g.area, g.at.y), R = Math.abs(ax - x); gx.setLineDash([5, 6]); gx.lineDashOffset = -t * 12; ring(x, y, R, 0.55, 2); gx.setLineDash([]); gx.beginPath(); gx.arc(x, y, R, 0, Math.PI * 2); gx.fillStyle = red + '0.07)'; gx.fill(); }
    const ph = (t * 0.8) % 1; ring(x, y, 12 + ph * 34, 0.75 * (1 - ph), 3); ring(x, y, 16, 0.9, 3);
    if ((sc.coach || sc.mission || sc.drill) && !(LEARN[g.kind] >= LEARNED)) guideWord(x, g.kind === 'flick' || y - 30 < 112 ? y + 36 : y - 30, isPC() && g.kind === 'flick' ? 'gd.flick.pc' : g.kind === 'flick' ? 'gd.flick' : 'gd.press');
    gx.beginPath(); gx.arc(x, y, 7, 0, 7); gx.fillStyle = red + '0.9)'; gx.fill();
    if (g.kind === 'flick' && isPC()) {
      gx.save(); gx.translate(x + 24, y - 40); gx.scale(1.6, 1.6); gx.lineWidth = 1.2; gx.strokeStyle = ink + '0.9)'; gx.fillStyle = 'rgba(247,241,228,0.95)';
      gx.beginPath(); gx.roundRect(0, 0, 14, 18, 7); gx.fill(); gx.stroke(); gx.beginPath(); gx.moveTo(7, 0); gx.lineTo(7, 7); gx.moveTo(0, 7); gx.lineTo(14, 7); gx.stroke();
      gx.beginPath(); gx.moveTo(7, 0.7); gx.lineTo(7, 7); gx.lineTo(13.3, 7); gx.arc(7, 7, 6.3, 0, -Math.PI / 2, true); gx.closePath(); gx.fillStyle = red + (0.55 + 0.4 * Math.abs(Math.sin(t * 3))) + ')'; gx.fill(); gx.restore();
    } else if (g.kind === 'flick') {
      const k = (t * 1.2) % 1, len = 30 + k * 40;
      gx.beginPath(); gx.moveTo(x + 18, y - 6); gx.quadraticCurveTo(x + 18 + len * 0.5, y - 18 - len * 0.2, x + 18 + len, y - 30); gx.strokeStyle = ink + (0.85 * (1 - k * 0.6)) + ')'; gx.lineWidth = 3; gx.stroke();
      const ex = x + 18 + len, ey = y - 30; gx.beginPath(); gx.moveTo(ex, ey); gx.lineTo(ex - 10, ey - 1); gx.lineTo(ex - 5, ey + 8); gx.closePath(); gx.fillStyle = ink + '0.85)'; gx.fill();
    }
  } else if (g.kind === 'tap2' || g.kind === 'move') {
    const k = (t * 1.1) % 1; ring(x, y, 16, 0.9, 3);
    for (const o of [0, 0.18]) { const q = k - o; if (q > 0 && q < 0.35) ring(x, y, 16 + q * 80, 0.8 * (1 - q / 0.35), 3); }
    // a move to somewhere else: where to drag the second tap
    if (g.kind === 'move' && g.to) { const [tx, ty] = scr(g.to.x, g.to.y), d = Math.hypot(tx - x, ty - y) || 1, ux = (tx - x) / d, uy = (ty - y) / d; gx.save(); gx.setLineDash([6, 7]); gx.lineDashOffset = -now / 40; gx.strokeStyle = red + '0.85)'; gx.lineWidth = 3; gx.beginPath(); gx.moveTo(x + ux * 22, y + uy * 22); gx.lineTo(tx, ty); gx.stroke(); gx.setLineDash([]); gx.fillStyle = red + '0.9)'; gx.beginPath(); gx.moveTo(tx + ux * 12, ty + uy * 12); gx.lineTo(tx - uy * 8, ty + ux * 8); gx.lineTo(tx + uy * 8, ty - ux * 8); gx.closePath(); gx.fill(); gx.restore(); }
    if (g.kind === 'move') { if ((sc.coach || sc.mission || sc.drill) && !(LEARN.move >= LEARNED)) guideWord(x, y - 34 < 112 ? y + 38 : y - 34, isPC() ? 'gd.move.pc' : 'gd.move'); }
    else if ((sc.coach || sc.mission || sc.drill) && !(LEARN.tap2 >= LEARNED)) guideWord(x, y - 34 < 112 ? y + 38 : y - 34, isPC() ? 'gd.tap2.pc' : 'gd.tap2'); else { gx.font = 'bold 15px serif'; gx.fillStyle = red + '0.95)'; gx.textAlign = 'left'; gx.fillText('×2', x + 22, y - 14); }
  }
}
// the crowns of the trees over soldiers grow thin, so a fight in a wood can be followed (every tenth of a second)
function thinTrees(dt) {
  if ((world.thinT -= dt) > 0) return; world.thinT = 0.1;
  const A = world.thin.array, P = world.tspots; let moved = false;
  for (let i = 0; i < P.length; i++) {
    const x = P[i][0], y = P[i][1]; let want = 0;
    // a crown rises up the screen from its foot, so what it hides stands a little behind it
    if (G) for (let k = 0; k < 3 && !want; k++) { const c = cellIndex(x, y - 4 - k * 14); if (G.dens[0][c] + G.dens[1][c] > 0) want = 1; }
    const v = A[i] + (want - A[i]) * 0.3, n = Math.abs(want - v) < 0.02 ? want : v; if (n !== A[i]) { A[i] = n; moved = true; }
  }
  if (moved) world.thin.needsUpdate = true;
}
// a ring brushed round a band that has just been taken: drawn in one turn of the hand, then let go
const capRings = [];
function brushRing(x, y, r, team) {
  if (HEADLESS || capRings.length > 5) return;
  const m = ensoMesh(TEAMS[team].col, 0.085); m.position.set(toX(x), groundY(x, y) + 0.5, toZ(y)); m.material.uniforms.prog.value = 0.02; m.scale.setScalar(r / 10 * 2.4); scene.add(m); capRings.push({ m, t: 0, s: r / 10 * 2.4 });
}
function drawRings(dt) {
  for (let i = capRings.length - 1; i >= 0; i--) {
    const R = capRings[i], u = R.m.material.uniforms; R.t += dt; u.prog.value = Math.min(0.96, 0.02 + 0.96 * smooth(0, 0.32, R.t)); u.alpha.value = 1 - smooth(0.7, 1.5, R.t); R.m.scale.setScalar(R.s * (1 + 0.10 * smooth(0.3, 1.5, R.t)));
    if (R.t > 1.5) { scene.remove(R.m); disposeGroup(R.m); capRings.splice(i, 1); }
  }
}
// the picture jolts when a big band falls or a king is struck down (never with reduced motion)
let jolt = 0;
const shake = (k) => { if (!CALM) jolt = Math.max(jolt, k); };
function drawFrame(dt) {
  drawSquadMarks();
  const t = performance.now() / 1000;
  waterU.uT.value = t; terrainU.uT.value = t;
  AIR.material.uniforms.uT.value = t; AIR.material.uniforms.uScale.value = pMat.uniforms.uScale.value; MARKS.material.uniforms.uT.value = IMPACTS.material.uniforms.uT.value = t; if (!CALM) GEESE.userData.step(dt, t);
  if (world && !HEADLESS) { world.trees.material.uniforms.uT.value = CALM ? 0 : t; thinTrees(dt); }
  drawRings(dt);
  if (world && world.realm) for (const s of world.realm) { if (s.userData.end) continue; s.position.x += s.userData.v * dt; if (s.position.x > 105) s.position.x = -105; if (s.position.x < -105) s.position.x = 105; }
  if (world) for (const s of world.mists) { s.position.x += s.userData.v * dt; if (s.position.x > 110) s.position.x = -110; if (s.position.x < -110) s.position.x = 110; }
  // ink drops
  for (let i = 0; i < PMAX; i++) {
    const p = parts[i];
    if (p.life > 0) { p.life -= dt; p.vy -= p.g * dt; p.vx *= 0.97; p.vz *= 0.97; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < -0.5) { p.y = -0.5; p.vy = 0; p.vx *= 0.5; p.vz *= 0.5; } pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z; pCol[i * 3] = p.c.r; pCol[i * 3 + 1] = p.c.g; pCol[i * 3 + 2] = p.c.b; const fly = p.y > -0.5 ? 1 : 0; pV[i * 3] = p.vx * fly; pV[i * 3 + 1] = p.vy * fly; pV[i * 3 + 2] = p.vz * fly; pA[i] = Math.min(1, p.life / p.max * 1.6) * 0.85; pS[i] = p.s; }
    else { pA[i] = 0; pPos[i * 3 + 1] = -50; }
  }
  for (const k of ['position', 'aColor', 'aAlpha', 'aSize', 'aVel']) pGeo.attributes[k].needsUpdate = true;
  terrainU.uSweepOn.value = G && !G.over && !(G.sweepHold > 0) ? 1 : 0;
  if (!G) { [bodies, outlines, hats, eyes, feet, shadows, spears, tips, links].forEach((m) => { m.count = 0; }); uploadTerritory(); return; }
  // the board moves with the music: a pulse on every beat, stronger while the hand flows (still, with reduced motion)
  const bp = CALM ? null : AU.beatPhase(), beatUp = bp === null ? 0 : Math.exp(-bp * 3.2);
  terrainU.uBeat.value = beatUp; terrainU.uFlow.value += ((CALM ? 0 : AU.flow) - terrainU.uFlow.value) * 0.06;
  terrainU.uSweep.value = toX(G.sweepX || 0); terrainU.uSweepDir.value = G && G.sente ? -1 : 1;
  uploadTerritory();

  let i = 0, nl = 0;
  const cmdOn = [G.cmds[0], G.cmds[1]];
  for (const s of G.soldiers) {
    if (i >= MAXS) break;
    const sc = Math.min(1, s.born * 4) * US, moving = Math.hypot(s.vx, s.vy) > 4;
    const w = G.time * 13 + s.ph, sq = Math.sin(w) * 0.1, hop = moving ? Math.abs(Math.sin(w * 0.5)) * 0.25 : bp === null ? Math.abs(Math.sin(w * 0.25)) * 0.05 : 0.02 + 0.10 * Math.abs(Math.sin((bp + s.ph * 0.012) * Math.PI)); // at rest they nod in time
    const gy = groundY(s.x, s.y), X = toX(s.x), Z = toZ(s.y);
    q4.setFromEuler(e3.set(s.engaged > 0 ? Math.sin(w) * 0.15 : 0, s.yaw, moving ? Math.sin(w * 0.5) * 0.1 : 0));
    s3.set(sc * (1 + sq), sc * (1 - sq), sc * (1 + sq));
    m4.compose(p3.set(X, gy + hop, Z), q4, s3); bodies.setMatrixAt(i, m4);
    m4.compose(p3.set(X, gy + hop - 0.05 * sc, Z), q4, s3.multiplyScalar(1.1)); outlines.setMatrixAt(i, m4);
    tmpC.copy(TEAMS[s.team].col);
    if (s.flash > 0) tmpC.lerp(WHITE, 0.6); else if (s.sel) tmpC.lerp(WHITE, 0.45 + 0.2 * Math.sin(t * 7));
    else if (s.fixAt !== undefined && G.time - s.fixAt < PICK_FX) tmpC.lerp(FIXED, 0.7 * (1 - (G.time - s.fixAt) / PICK_FX));
    if (s.atari > 0) tmpC.lerp(INK, 0.25 + 0.25 * Math.sin(t * 12));
    bodies.setColorAt(i, tmpC);
    off.set(0, 1.42 * (1 - sq), 0).multiplyScalar(sc).applyQuaternion(q4);
    m4.compose(p3.set(X + off.x, gy + hop + off.y, Z + off.z), q4, s3.set(sc, sc, sc)); hats.setMatrixAt(i, m4); hats.setColorAt(i, TEAMS[s.team].dark);
    for (const k of [-1, 1]) {
      off.set(k * 0.3, 1.12 * (1 - sq), 0.72).multiplyScalar(sc).applyQuaternion(q4);
      m4.compose(p3.set(X + off.x, gy + hop + off.y, Z + off.z), q4, s3.set(sc, sc * (s.engaged > 0 ? 0.5 : 1), sc)); eyes.setMatrixAt(i * 2 + (k > 0 ? 1 : 0), m4);
      const stepZ = moving ? Math.sin(w * 0.5 + (k > 0 ? Math.PI : 0)) * 0.25 : 0;
      off.set(k * 0.4, 0.1, stepZ * 1.3).multiplyScalar(sc).applyQuaternion(q4);
      m4.compose(p3.set(X + off.x, gy + off.y, Z + off.z), q4, s3.set(sc, sc * 0.7, sc * 1.2)); feet.setMatrixAt(i * 2 + (k > 0 ? 1 : 0), m4);
    }
    if (onLine(s)) {
      off.set(0.95, 0, 0.25).multiplyScalar(sc).applyQuaternion(q4); m4.compose(p3.set(X + off.x, gy, Z + off.z), q4.identity(), s3.set(sc, sc, sc));
      spears.setMatrixAt(nl, m4); tips.setMatrixAt(nl, m4); tips.setColorAt(nl, TEAMS[s.team].dark); nl++;
    }
    m4.compose(p3.set(X, gy + 0.05, Z), q4.identity(), s3.set(sc, 1, sc)); shadows.setMatrixAt(i, m4);
    i++;
  }
  bodies.count = outlines.count = hats.count = shadows.count = i; eyes.count = feet.count = i * 2; spears.count = tips.count = nl;
  findLinks(t); let nk = 0;
  for (const [a, b] of linkPairs) {
    if (nk >= MAXS * 2) break; const ax = toX(a.x), az = toZ(a.y), bx = toX(b.x), bz = toZ(b.y), l = Math.hypot(bx - ax, bz - az); if (l > LINK_R / 5) continue;
    m4.compose(p3.set((ax + bx) / 2, (groundY(a.x, a.y) + groundY(b.x, b.y)) / 2 + 0.16, (az + bz) / 2), q4.setFromEuler(e3.set(0, -Math.atan2(bz - az, bx - ax), 0)), s3.set(l + 0.5, 1, 0.8)); links.setMatrixAt(nk++, m4);
  }
  links.count = nk;
  [bodies, outlines, hats, eyes, feet, shadows, spears, tips, links].forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });

  for (const sd of G.sides) {
    const k = sd.king, km = k.mesh, gy = groundY(k.x, k.y), sp = Math.hypot(k.vx, k.vy);
    if (sp > 3) k.yaw = Math.atan2(k.vx, k.vy); else k.yaw += Math.sin(t * 0.8 + k.ph) * 0.01;
    km.position.set(toX(k.x), gy, toZ(k.y)); km.rotation.y = k.yaw;
    const inner = km.userData.inner; inner.position.y = Math.abs(Math.sin(t * (sp > 3 ? 9 : 2.5) + k.ph)) * (sp > 3 ? 0.45 : 0.12); inner.rotation.x = sp > 3 ? 0.18 : 0;
    km.userData.body.material.color.copy(TEAMS[sd.team].col).lerp(WHITE, k.hitT > 0 ? 0.4 * (0.5 + 0.5 * Math.sin(t * 40)) : 0);
    waveCloth(km.userData.cloth, t + sd.team, 1);
    const ru = k.ring.material.uniforms; k.ring.position.set(toX(k.x), gy + 0.25, toZ(k.y)); ru.mask.value = k.mask; ru.pulse.value = (k.blocked || 0) >= 6 ? 0.6 * (0.5 + 0.5 * Math.sin(t * 12)) : 0;
    // HP bar above the king
    // straight above the king's head: x from the king's feet (a raised point drifts sideways under the tilted camera), height from a point over the head
    const el = $('hpOver' + sd.team); p3.set(toX(k.x), gy, toZ(k.y)).project(camera); const bx = (p3.x + 1) / 2 * innerWidth;
    p3.set(toX(k.x), gy + 10, toZ(k.y)).project(camera);
    el.style.display = 'block'; el.style.left = bx / UIZ + 'px'; el.style.top = ((1 - p3.y) / 2 * innerHeight) / UIZ + 'px';
    const bar = el.firstChild; bar.style.width = (k.hp / CFG.kingHP * 100) + '%'; bar.style.background = k.hp < 35 ? '#a5281c' : TEAMS[sd.team].css;
  }
  for (const fl of G.flags) { fl.mesh.scale.set(1, Math.max(0.01, smooth(0, 1, fl.rise)), 1); waveCloth(fl.mesh.userData.cloth, t, 0.8); }
  for (const b of G.barracks) {
    if (b.mesh.material && b.mesh.material.uniforms) { const u = b.mesh.material.uniforms; u.total.value = b.total; u.filled.value = b.total - b.queue; u.t.value = t; u.alpha.value = 1 - clamp(b.fade / 2.5, 0, 1); b.mesh.scale.setScalar(2.4 + Math.sqrt(b.total) * 0.5); }
    if (b.stroke) b.stroke.material.uniforms.alpha.value = 0.85 * (1 - clamp(b.fade / 2.5, 0, 1));
  }
  const lab = $('holdLabel'); let shown = false;
  for (const h of G.holds.values()) {
    const u = h.mesh.material.uniforms; u.total.value = Math.max(1, h.count); u.filled.value = h.count; u.t.value = t; u.alpha.value = h.line ? 0.5 : 1;
    h.mesh.scale.setScalar((2.4 + Math.sqrt(Math.max(1, h.count)) * 0.5) * (1 + Math.sin(t * 16) * 0.03));
    if (!shown && (h.team === ME || G.mode === '2p')) { const last = h.path[h.path.length - 1]; p3.set(toX(last[0]), groundY(last[0], last[1]) + 2.5, toZ(last[1])).project(camera); lab.style.left = ((p3.x + 1) / 2 * innerWidth) / UIZ + 'px'; lab.style.top = ((1 - p3.y) / 2 * innerHeight) / UIZ + 'px'; lab.innerHTML = h.count + (h.lim ? `<small>${tr('hold.' + h.lim)}</small>` : ''); lab.style.color = TEAMS[h.team].css; lab.style.display = 'block'; shown = true; }
  }
  if (!shown) lab.style.display = 'none';
  for (const tm of [0, 1]) { const c = cmdOn[tm]; if (!c) continue; if (c.grow < 1) { c.grow = Math.min(1, c.grow + dt * 4); c.ring.scale.setScalar(c.r / 10 * 2.2 * (1 - (1 - c.grow) ** 2)); c.dot.scale.setScalar(2.8 / c.ring.scale.x); } c.ring.position.set(toX(c.x), groundY(c.x, c.y) + 0.3, toZ(c.y)); c.ring.material.uniforms.alpha.value = c.ai ? 0.28 : 0.55 + 0.25 * Math.sin(t * 6); }
  if (G.pickFx) drawPickFx(); if (G.sel) drawSel(t);
  // atari rings close around groups with no way out
  while (atariPool.length < G.ataris.length) { const r = ensoMesh(INK, 0.05); scene.add(r); atariPool.push(r); }
  atariPool.forEach((r, j) => {
    const a = G.ataris[j]; r.visible = !!a; if (!a) return;
    r.position.set(toX(a.x), groundY(a.x, a.y) + 0.35, toZ(a.y)); r.scale.setScalar(a.r / 10 * 2.3);
    const u = r.material.uniforms; u.col.value.copy(TEAMS[1 - a.team].dark); u.prog.value = clamp(a.prog, 0.05, 1); u.alpha.value = 0.7 + 0.3 * Math.sin(t * 14);
  });
}

// ===================================================================== ink pass: outlines, brush wobble, bleed, granulation
const FX = !Q.has('lowfx');
let rt = null;
const fxCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fxScene = new THREE.Scene();
const fxU = { uNoise: { value: NOISE_TEX }, tCol: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: camera.near }, uFar: { value: camera.far }, uInk: { value: INK }, uPaper: { value: PAPER }, uLw: { value: 1 } };
const fxMat = new THREE.ShaderMaterial({
  uniforms: fxU, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D tCol; uniform sampler2D tDepth; uniform vec2 uRes; uniform float uNear; uniform float uFar; uniform vec3 uInk; uniform vec3 uPaper; uniform float uLw; varying vec2 vUv;
    ${TN_GLSL}
    float lin(float d){ float z = d*2.0 - 1.0; return 2.0*uNear*uFar/(uFar + uNear - z*(uFar - uNear)); }
    void main(){
      vec2 px = uLw/uRes;
      vec2 q = vUv*uRes/uLw;
      vec2 uv = vUv + (tn(q*0.045).rg - 0.5)*px*2.4;
      vec3 c = texture2D(tCol, uv).rgb;
      float r0 = texture2D(tDepth, uv).r;
      float rl = texture2D(tDepth, uv - vec2(px.x, 0.0)).r, rr = texture2D(tDepth, uv + vec2(px.x, 0.0)).r;
      float ru = texture2D(tDepth, uv + vec2(0.0, px.y)).r, rd = texture2D(tDepth, uv - vec2(0.0, px.y)).r;
      float edge = 0.0;
      if (max(max(r0, rl), max(max(rr, ru), rd)) < 0.99999) {
        float d0 = lin(r0);
        float lap = abs(lin(rl) + lin(rr) + lin(ru) + lin(rd) - 4.0*d0) / d0;
        edge = smoothstep(0.006, 0.02, lap);
      }
      float press = 0.45 + 0.55*smoothstep(0.2, 0.8, tn(q*0.03).b);
      // ink spreads a little into the paper around dark strokes
      vec3 mn = min(min(texture2D(tCol, uv + vec2(px.x*1.6, 0.0)).rgb, texture2D(tCol, uv - vec2(px.x*1.6, 0.0)).rgb), min(texture2D(tCol, uv + vec2(0.0, px.y*1.6)).rgb, texture2D(tCol, uv - vec2(0.0, px.y*1.6)).rgb));
      c = mix(c, min(c, mn), 0.3);
      // pigment granulates in the grain of the paper
      float gran = tn(gl_FragCoord.xy*0.8).a*0.6 + tn(gl_FragCoord.xy*0.21).r*0.4;
      float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
      c *= 1.0 - (gran - 0.5)*0.14*(0.35 + sat*2.5);
      c = mix(c, uInk, edge*press*0.8);
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`
});
fxScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fxMat));
function makeTarget() {
  if (!FX || !renderer.capabilities.isWebGL2) return;
  if (rt) { rt.depthTexture.dispose(); rt.dispose(); }
  const pr = renderer.getPixelRatio(), w = Math.floor(innerWidth * pr), h = Math.floor(innerHeight * pr);
  rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, type: THREE.HalfFloatType });
  rt.depthTexture = new THREE.DepthTexture(w, h); rt.depthTexture.type = THREE.UnsignedIntType;
  fxU.tCol.value = rt.texture; fxU.tDepth.value = rt.depthTexture; fxU.uRes.value.set(w, h); fxU.uLw.value = Math.max(1, pr * 0.85);
}
function renderFrame() {
  if (NORENDER) return; // tests of the controls: the game runs, the 3D picture is skipped so timing stays true
  if (rt) { renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(fxScene, fxCam); }
  else renderer.render(scene, camera);
}

function fitCamera() {
  renderer.setSize(innerWidth, innerHeight, false);
  makeTarget();
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  pMat.uniforms.uScale.value = innerHeight * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
  const el = 56 * Math.PI / 180, dir = new THREE.Vector3(0, Math.sin(el), Math.cos(el));
  let lo = 30, hi = 900;
  const corners = [[-W / 20, 0, -H / 20], [W / 20, 0, -H / 20], [-W / 20, 0, H / 20], [W / 20, 0, H / 20]].map((c) => new THREE.Vector3(...c));
  for (let it = 0; it < 30; it++) {
    const mid = (lo + hi) / 2; camera.position.copy(camTarget).addScaledVector(dir, mid); camera.lookAt(camTarget); camera.updateMatrixWorld();
    const ok = corners.every((c) => { const v = c.clone().project(camera); return Math.abs(v.x) <= 1.0 && v.y <= 0.8 && v.y >= -1.0; });
    if (ok) hi = mid; else lo = mid;
  }
  camera.position.copy(camTarget).addScaledVector(dir, hi); camera.lookAt(camTarget);
  camera.userData.base = camera.position.clone();
}

// ===================================================================== HUD, menu, input
let toastT = null;
function toast(msg) { const el = $('toast'); el.textContent = msg; el.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => { el.style.opacity = 0; }, Math.min(4200, 1400 + Math.max(0, String(msg).length - 16) * 70)); } // a longer reason stays long enough to read
// the note that nothing will be kept waits until there is a screen to read it on: before that the ident covers everything
let onStage = false;
const sayStoreOff = () => { if (onStage && storeFailed()) setTimeout(() => toast(t('store.off')), 600); };
onStoreFail(sayStoreOff); probeStore();
onStoreChange((k) => { if (curScreen === 'title') refreshTitle(); if (!k || k === 'sudam.opts') applyOpts(); }); // played in another window
// PC: a small card of the five mouse controls during play (click to fold)
const MOUSE_SVG = (r) => `<svg viewBox="0 0 14 18"><rect x="1" y="1" width="12" height="16" rx="6" fill="none" stroke="#201f23" stroke-width="1.2"/><path d="M7 1 V7 M1 7 H13" stroke="#201f23" stroke-width="1"/>${r === 'l' ? '<path d="M7 1.6 V7 H1.6 A6 6 0 0 1 7 1.6Z" fill="#b3352a"/>' : r === 'r' ? '<path d="M7 1.6 V7 H12.4 A6 6 0 0 0 7 1.6Z" fill="#b3352a"/>' : ''}</svg>`;
let pcKeysLang = '';
function updatePcKeys() {
  // controls are learned in 익히기; nothing covers the board during a game
  const el = $('pcKeys'), show = false;
  el.style.display = show ? 'block' : 'none'; if (!show) return;
  if (pcKeysLang !== getLang()) {
    pcKeysLang = getLang();
    const row = (k, m) => `<tr><td>${m ? MOUSE_SVG(m) + ' ' : ''}${t('pc.' + k)}</td><td>${t('pc.' + k + 'D')}</td></tr>`;
    el.innerHTML = `<div class="hd">${MOUSE_SVG('')}${t('pc.title')}</div><table>${row('l', 'l')}${row('r', 'l')}${row('drag', 'l')}${row('hold', 'l')}${row('dbl', 'l')}</table>`;
  }
}
$('pcKeys').onclick = () => { $('pcKeys').classList.toggle('small'); put('sudam.pckeys', $('pcKeys').classList.contains('small') ? '0' : '1'); };
try { if (localStorage.getItem('sudam.pckeys') === '0') $('pcKeys').classList.add('small'); } catch (_) { /* ignore */ }
function updateHud() {
  updatePcKeys();
  for (const tm of [0, 1]) {
    const sx = tm ? 'R' : 'L', sd = G.sides[tm];
    // 둘이서: my own army is marked, so each player knows which side is theirs
    const mine = !!NET.role && tm === ME, nm = $('name' + sx), side = $('side' + sx), key = TEAMS[tm].name + (mine ? '|' + t('hud.me') : '');
    if (nm.dataset.k !== key) { nm.dataset.k = key; nm.textContent = TEAMS[tm].name; if (mine) { const b = document.createElement('small'); b.className = 'me'; b.textContent = t('hud.me'); nm.appendChild(b); } }
    if (side.classList.contains('mine') !== mine) side.classList.toggle('mine', mine);
    if (mine) side.style.setProperty('--mc', TEAMS[tm].css); // who moves first is not shown: measured, it gives no edge worth a word $('name' + sx).style.color = TEAMS[tm].css;
    $('score' + sx).innerHTML = `${G.terr[tm]}<small>${t('hud.terr')}</small>`; // the land itself; prisoners are counted on the line below and both are added up at the end
    $('ki' + sx).style.width = (sd.ki / CFG.kiMax * 100) + '%'; $('ki' + sx).style.background = TEAMS[tm].css;
    $('hp' + sx).style.width = (sd.king.hp / CFG.kingHP * 100) + '%'; $('hp' + sx).style.background = sd.king.hp < 35 ? '#a5281c' : '#3b3833';
    $('meta' + sx).textContent = t('hud.meta', { n: Math.min(used(tm), CFG.cap), cap: CFG.cap }) + (used(tm) >= CFG.cap - 2 && RELIEF && G.resv ? ' · ' + t('hud.relief', { n: Math.max(0, capOf(tm) - used(tm)) }) : '') + (G.prisoners[tm] ? ' · ' + t('hud.pri', { n: G.prisoners[tm] }) : '') + ' · ' + t('hud.kiRate', { r: (kiRate(sd) * (G.scen && G.scen.kiMul ? G.scen.kiMul[tm] : 1)).toFixed(1) }); // how fast ki fills, always shown: it grows with the land, which is why land matters
  }
  const s = Math.max(0, Math.ceil(G.timeLeft)); $('timer').textContent = fmtTime(s); $('timer').classList.toggle('hot', s <= 30);
  // the last ten seconds: a big brush numeral each second, the timer throbs and the edges of the board flush red
  if (!G.over && s <= 10 && s > 0 && G.cdLast !== s) {
    G.cdLast = s; AU.count(s);
    const cd = $('cd'); cd.textContent = s; cd.classList.remove('go'); void cd.offsetWidth; cd.classList.add('go');
    const v = $('vign'); v.style.setProperty('--v', ((11 - s) / 10).toFixed(2)); v.classList.remove('beat'); void v.offsetWidth; v.classList.add('beat');
  }
  $('timer').classList.toggle('cdn', !G.over && s <= 10);
  if (s > 10 && G.cdLast) countdownOff();
  updateLead();
}
// the count at the end: dead stones taken off, as at the end of a Go game (soldiers left inside the opponent's territory
// become its prisoners), then land and prisoners decide; 'score' when the time runs out, 'kings' when both kings fell at once
function endByCount(how) {
  G.dead = [0, 0];
  if (!G.scen || G.scen.dead) for (const s of G.soldiers) if (G.settled[tIndex(s.x, s.y)] === 1 - s.team) { G.dead[1 - s.team]++; G.prisoners[1 - s.team]++; splash(s.x, s.y, INK, 3, 2, 0.8); }
  if (!G.scen || G.scen.dead) G.soldiers = G.soldiers.filter((s) => G.settled[tIndex(s.x, s.y)] !== 1 - s.team);
  G.score = scoreNow();
  AU.countEnd();
  if (G.scen) { const A = scenarioAPI(); if (G.scen.mission && !G.scState.ms && G.scen.kept && G.scen.kept(A)) G.scState.ms = 'win'; endScenario(G.scen.timeout(A)); }
  else endGame(G.score[0] === G.score[1] ? -1 : G.score[0] > G.score[1] ? 0 : 1, how);
}
// ===================================================================== captures, shown by their size
// a few stones: the clatter and a line at the bottom; four or more: the count stamped where they stood; ten or more: 대포획
// in a big brush with the drum; twenty or more: 대포위 across the board with what it did to the game (and in a game against
// the computer, a moment of slow motion); a capture of the player's that beats their best is kept as a record
const leadDiff = () => { const { sc } = leadNow(); return Math.round(sc[0] - sc[1]); };
function captureFx(cap, n, x, y, d0, d1) {
  if (NET.role === 'host') NET.ev.push(['cap', cap, n, Math.round(x), Math.round(y), d0, d1]);
  if (!G) return;
  const two = G.mode === '2p' && !NET.role, mine = two || cap === ME;
  if (n < 20) toast(t(n < 4 ? 'capturedFew' : 'captured', { team: TEAMS[cap].name, n }));
  if (n >= 4) for (let i = 0; i < Math.min(14, n); i++) splash(x + (Math.random() - 0.5) * 60, y + (Math.random() - 0.5) * 60, INK, 3, 3, 1.2);
  if (n >= 4 && n < 20) { // (twenty and more: the banner says it)
    const [sx, sy] = scr(x, y), el = document.createElement('div');
    el.className = 'capfx brush' + (n >= 10 ? ' big' : ''); el.style.left = sx + 'px'; el.style.top = sy + 'px'; el.style.color = TEAMS[cap].css;
    el.textContent = t(n >= 10 ? 'cap.big' : 'cap.n', { n }); document.body.appendChild(el); setTimeout(() => el.remove(), 1600);
  }
  if (n >= 4) { const big = Math.sqrt(Math.min(n, 60)); impact(BURST, x, y, 9 + big * 3.2, TEAMS[1 - cap].dark); impact(WAVE, x, y, 14 + big * 4.5, TEAMS[cap].dark); if (n >= 20) G.life.later(() => impact(WAVE, x, y, 26 + big * 6, INK), 170); }
  if (n >= 4) { brushRing(x, y, 34 + Math.sqrt(n) * 11, cap); for (let i = 0; i < Math.min(16, n); i++) { const a = i * 2.4, r = Math.sqrt(i) * 9; if (walkable(x + Math.cos(a) * r, y + Math.sin(a) * r)) inkMark(0, x + Math.cos(a) * r, y + Math.sin(a) * r, 2.6 + Math.random() * 1.8, a, TEAMS[1 - cap].dark); } }
  if (n >= 10) { AU.bigCapture(n); shake(n >= 20 ? 1.5 : 0.8); }
  if (!two && cap !== ME) { // for the reasons after a loss (lossWhy): when, where, the ki in hand, and where the rest of ours stood
    const band = [0, 0, 0]; for (const s of G.soldiers) if (s.team === ME) band[thirdOf(s.y)]++;
    (G.lostLog || (G.lostLog = [])).push({ left: G.timeLeft, at: G.time, n, x, y, ki: Math.round(G.sides[ME].ki), band, moving: !!G.cmds[ME] });
  }
  if (n >= 20) {
    const me = two ? cap : ME, sign = me === 0 ? 1 : -1, a = d0 * sign, b = d1 * sign, word = (v) => v > 0 ? t('lead.ahead', { n: v }) : v < 0 ? t('lead.behind', { n: -v }) : t('lead.even');
    let best = false;
    if (mine && !two && !G.replay) { const B = loadRecord('sudam.best'); if (n > (B.cap || 0)) { best = (B.cap || 0) > 0; B.cap = n; saveRecord('sudam.best', B); } }
    $('bcTitle').textContent = mine && !two ? t('cap.huge') : t('cap.hugeOf', { team: TEAMS[cap].name });
    $('bcLine').textContent = t(mine ? 'cap.took' : 'cap.lost', { n });
    $('bcSwing').textContent = OPTS.lead && !NET.role && a !== b ? word(a) + ' → ' + word(b) : ''; // the count only where it is shown (updateLead)
    $('bcBest').textContent = best ? t('cap.best') : '';
    const el = $('bigCap'); el.style.setProperty('--c', TEAMS[cap].css); el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
    // against the computer, the moment is held for a breath (never online, where the clock is shared)
    if (mine && !NET.role && G.mode === 'ai' && !(G.slow < 1)) { setSlow(true); G.life.later(() => { if (G.slow < 1) setSlow(false); }, 650); }
  }
}
// after a loss, in plain words, what cost the game: the biggest band of ours taken (when and on which side), and ki left
// full for a long time; shown under the turning point, whose moment can be played again
// the result comes up a moment after the end; not if the game was left in the meantime (back to the lobby, say)
// The result is read whole, without scrolling: a panel taller than the window is set closer, a step at a time. Measured,
// not guessed from what it holds, so a win with stars, a long reason or another language is treated the same.
function fitResult() {
  if (HEADLESS) return;
  const el = $('over').firstElementChild; el.classList.remove('close', 'closer');
  for (const c of ['close', 'closer']) if (el.scrollHeight > el.clientHeight + 1) el.classList.add(c);
}
function showOverIn(ms) {
  if (G.over && !G.scen) G.life.later(() => { $('finSeal').classList.add('go'); AU.finished(); }, 700); // the picture is done: its red seal goes on
  G.life.later(() => { if (G.over) { takePicture(); showScreen('over'); } }, ms);
}
// 수담도(手談圖): every finished game is a painting nobody else has. The last board is mounted on a scroll with its season,
// its place, the count and the day, shown small on the result and large on a touch, to be kept or sent to someone
let PICTURE = null;
function takePicture() {
  PICTURE = null; const b = $('rPic'); b.style.display = 'none';
  if (HEADLESS || NORENDER || !G || G.scen || !G.over || ['void', 'cut', 'recorded', 'recordedVoid'].includes(G.over.how)) return;
  try {
    drawFrame(0); renderFrame(); // (read in the same breath as it is drawn: the board is not kept after the frame is shown)
    const cw = canvas.width, ch = canvas.height, sy = ch * 0.13, sh = ch * 0.82, w = 1360, h = Math.round(w * sh / cw), side = 212, m = 46, [c, x] = mkCanvas(w + side + m * 3, h + m * 2);
    const r = mulberry32(3), W2 = c.width, H2 = c.height, brush = (px) => `${px}px "Nanum Brush Script", "Gowun Batang", serif`, text = (px) => `${px}px ${getComputedStyle(document.body).fontFamily}`;
    x.fillStyle = '#b9a888'; x.fillRect(0, 0, W2, H2); for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '255,248,230' : '70,50,30'},${0.03 + r() * 0.04})`; const v = r() < 0.5; x.fillRect(r() * W2, r() * H2, v ? 1 : 26, v ? 26 : 1); } // the silk of the mounting
    const px0 = m, py0 = m, pw = W2 - m * 2; x.fillStyle = 'rgba(60,40,20,.22)'; x.fillRect(px0 + 3, py0 + 4, pw, h); x.fillStyle = '#efe7d6'; x.fillRect(px0, py0, pw, h);
    x.drawImage(canvas, 0, sy, cw, sh, px0, py0, w, h);
    // the right edge of the painting melts into the blank paper the words stand on
    const g = x.createLinearGradient(px0 + w - 130, 0, px0 + w, 0); g.addColorStop(0, 'rgba(239,231,214,0)'); g.addColorStop(1, 'rgba(239,231,214,1)'); x.fillStyle = g; x.fillRect(px0 + w - 130, py0, 130, h); x.fillStyle = '#efe7d6'; x.fillRect(px0 + w, py0, pw - w, h);
    const cx = px0 + w + (pw - w) / 2 - 18; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#201f23';
    x.font = '104px "Nanum Brush Script", serif'; x.fillText('수', cx, py0 + 100); x.fillText('담', cx + 4, py0 + 190); // (the game's own name, in the face its logo wears in every language)
    x.fillStyle = '#57524a'; x.font = text(19); let y = py0 + 246; const line = (tx0, f, col, gap) => { x.font = f; x.fillStyle = col; x.fillText(tx0, cx, y, pw - w + 40); y += gap; };
    line([t('pic.title', { s: t('season.' + SEASON) }), G.place].filter(Boolean).join(' · '), text(19), '#57524a', 44);
    for (const tm of [0, 1]) line(`${TEAMS[tm].name} ${G.score[tm]}`, brush(40), TEAMS[tm].css, 42);
    y += 2; if (G.opp) line(on(G.opp, 'name') + (G.over.winner === 0 ? ' 勝' : G.over.winner === 1 ? ' 敗' : ' 和'), '24px "Nanum Brush Script", "Sudam Hanja", serif', '#201f23', 30);
    line(new Date().toLocaleDateString(getLang(), { year: 'numeric', month: 'long', day: 'numeric' }), text(15), '#8d857a', 26);
    const s = 50, sx = cx - s / 2, sy2 = Math.min(y + 4, py0 + h - s - 16); x.save(); x.translate(sx + s / 2, sy2 + s / 2); x.rotate(-0.05); x.fillStyle = '#b3352a'; x.fillRect(-s / 2, -s / 2, s, s); x.fillStyle = '#f7f1e4'; x.beginPath(); x.arc(-5, -4, 10.5, 0, 7); x.fill(); x.strokeStyle = '#f7f1e4'; x.lineWidth = 3.2; x.beginPath(); x.arc(7, 8, 9.5, 0, 7); x.stroke(); x.restore();
    PICTURE = c; const th = $('rPicCv'); th.width = 300; th.height = Math.round(300 * H2 / W2); th.getContext('2d').drawImage(c, 0, 0, th.width, th.height); b.style.display = '';
  } catch (_) { PICTURE = null; } // a phone out of memory still shows its result
}
const pictureFile = () => new Promise((ok) => PICTURE.toBlob((b) => ok(new File([b], 'sudam-scroll.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.93));
// how the scroll goes to someone else, or null where it cannot: the phone's own share sheet, through the app's plugins (its web
// view has no navigator.share) or the browser. It always goes as a JPEG, which every messenger shows at once
function sender() {
  const P = PLATFORM !== 'web' && window.Capacitor?.Plugins;
  if (P && P.Share && P.Filesystem) return async (f) => {
    const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(f); });
    const { uri } = await P.Filesystem.writeFile({ path: f.name, data, directory: 'CACHE' }); await P.Share.share({ files: [uri] });
  };
  try { if (!isPC() && navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'sudam-scroll.jpg', { type: 'image/jpeg' })] })) return (f) => navigator.share({ files: [f], title: 'SUDAM' }); } catch (_) { /* none */ }
  return null;
}
function openPicture() {
  if (!PICTURE) return; const v = $('picCv'); v.width = PICTURE.width; v.height = PICTURE.height; v.getContext('2d').drawImage(PICTURE, 0, 0);
  $('picSave').textContent = t(sender() ? 'pic.send' : 'pic.save'); $('picSave').style.display = PLATFORM === 'web' || sender() ? '' : 'none'; go('picture');
}
async function keepPicture() {
  if (!PICTURE) return; const f = await pictureFile();
  const send = sender(); if (send) { try { await send(f); } catch (_) { /* put away without sending */ } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = `sudam-${new Date().toISOString().slice(0, 10)}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const THIRDS = ['top', 'mid', 'bot'], thirdOf = (y) => y < H / 3 ? 0 : y > H * 2 / 3 ? 2 : 1;
const bigLoss = () => (G.lostLog || []).slice().sort((a, b) => b.n - a.n)[0];
function lossWhy() {
  const out = [], L = bigLoss();
  if (L && L.n >= 6) {
    const i = thirdOf(L.y), side = t('why.' + THIRDS[i]);
    out.push(t('why.lost', { t: fmtTime(Math.max(0, Math.ceil(L.left))), n: L.n, side }) + (L.ki !== undefined ? ' ' + t('why.kiThen', { k: L.ki }) : ''));
    // what to try: with ki in hand, a line across the ring; with ours massed elsewhere, a pause there first
    const b = L.band || [0, 0, 0]; let o = -1; for (let j = 0; j < 3; j++) if (j !== i && b[j] >= 12 && b[j] > b[i] * 1.5 && (o < 0 || b[j] > b[o])) o = j;
    if (o >= 0 && L.ki >= 25) out.push(t(L.moving ? 'why.fixBusy' : 'why.fixMass', { other: t('why.' + THIRDS[o]), side }));
    else if (L.ki >= 25) out.push(t('why.fixKi', { side }));
    else out.push(t('why.fixLow', { side }));
  }
  if ((G.kiIdle || 0) >= 20) out.push(t('why.ki', { s: Math.round(G.kiIdle) }));
  return out.join('\n');
}
// 형세 under the clock: the score as it would stand if the game ended now (land, prisoners and komi, with the soldiers left
// in the other side's land taken as dead stones, as the end of the game does), said from the player's side. In the last
// thirty seconds it says the result outright and how many of ours would be lost that way. Counting the board is part of
// the game, so this is shown only when asked for in the settings, and only against the computer (never online); a king in
// danger is always said.
function leadNow() {
  const sc = [0, 1].map((tm) => G.terr[tm] + G.prisoners[tm] + (G.komi ? G.komi[tm] : 0)), trap = [0, 0];
  for (const s of G.soldiers) if (G.settled[tIndex(s.x, s.y)] === 1 - s.team) { trap[s.team]++; sc[1 - s.team]++; }
  return { sc, trap };
}
function updateLead() {
  const el = $('lead');
  if (!G || G.over || G.scen || (G.mode !== 'ai' && G.mode !== '2p')) { el.style.display = 'none'; return; }
  if (performance.now() - (G.leadAt || 0) < 250) return; G.leadAt = performance.now();
  if (G.mode === 'ai' && G.sides[ME].ki >= CFG.kiMax - 0.5) G.kiIdle = (G.kiIdle || 0) + 0.25; // ki left full and unused (lossWhy)
  const { sc, trap } = leadNow(), two = G.mode === '2p' && !NET.role, me = two ? (sc[0] >= sc[1] ? 0 : 1) : ME, d = Math.round(sc[me] - sc[1 - me]);
  const end = G.timeLeft <= 30, king = two ? -1 : G.sides[me].king.hp < 35 ? me : -1;
  let txt, cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
  if (king >= 0) { txt = t('lead.king'); cls = 'warn'; }
  else if (!OPTS.lead || NET.role) { el.style.display = 'none'; return; }
  else if (two) txt = d === 0 ? t('lead.even') : t('lead.side', { team: TEAMS[me].name, n: d });
  else if (end) txt = t(d > 0 ? 'lead.endWin' : d < 0 ? 'lead.endLoss' : 'lead.endDraw', { n: Math.abs(d) }) + (trap[me] ? ' · ' + t('lead.trap', { n: trap[me] }) : '');
  else txt = d === 0 ? t('lead.even') : t(d > 0 ? 'lead.ahead' : 'lead.behind', { n: Math.abs(d) });
  el.style.display = 'block'; el.className = cls + (end ? ' end' : ''); if (two && cls !== 'warn') el.style.color = d ? TEAMS[me].css : ''; else el.style.color = '';
  el.textContent = txt;
}
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ===================================================================== saved preferences
// Progress and preference stores are records. An array silently drops named
// properties on save, and writing a property on a primitive can stop a game.
const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v);
// Everything this game keeps on the device under sudam.* is one of two kinds. What the player did or was shown (progress,
// records, what the rivals remember, the hints and scenes already seen) is erased by 기록 지우기; what belongs to the
// device (language, options, team colours, the chosen and drafted board, the PC key help, the test id, the sign-in, the maker's mark
// this session) stays. A key in neither list fails the storage test, so a new record cannot be forgotten.
const PLAYER_DATA = ['sudam.scen', 'sudam.opp', 'sudam.fails', 'sudam.skip', 'sudam.learn', 'sudam.mind', 'sudam.best', 'sudam.hints', 'sudam.scenes', 'sudam.prologue'];
const DEVICE_DATA = ['sudam.lang', 'sudam.opts', 'sudam.colors2', 'sudam.map', 'sudam.mapdraft', 'sudam.pckeys', 'sudam.devid', 'sudam.session', 'sudam.ident', 'sudam.seat', 'sudam.board', 'sudam.sync'];
function erasePlayerData() { for (const k of PLAYER_DATA) eraseRecord(k); }
// Progress counters were written as numbers. Accept a recoverable decimal
// string too, but never let an invalid value hide a win or poison arithmetic.
function loadCounts(k) {
  const record = loadRecord(k);
  for (const key of Object.keys(record)) {
    const v = record[key], n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
    if (Number.isSafeInteger(n) && n >= 0) record[key] = n;
    else delete record[key];
  }
  return record;
}
const SCEN = loadCounts('sudam.scen');
const OPP = loadRecord('sudam.opp');
// Older / partial saves can lack one counter. Keep the other rivals and
// valid fields intact, and persist the repair only on a normal result save.
const savedCount = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
for (const { id } of OPPONENTS) {
  const r = OPP[id];
  if (!isRecord(r)) { delete OPP[id]; continue; }
  r.w = savedCount(r.w);
  r.l = savedCount(r.l);
  r.s = Math.min(3, savedCount(r.s));
}
const HINTS = loadCounts('sudam.hints');
function saveScen() { saveRecord('sudam.scen', SCEN); }
// misses per step (after two, the next try shows the hint from the start; after three, the step may be skipped) and skipped steps
const FAILS = loadCounts('sudam.fails'), SKIP = loadRecord('sudam.skip');
// gestures the hand has shown it knows: after three good ones the word under the mark ("꾹 눌렀다 떼기") is left out, and a
// tap that misses a seal brings it back
const LEARN = loadCounts('sudam.learn'), LEARNED = 3;
function learn(k, n) { if (G.mode === '2p') return; LEARN[k] = n === 0 ? 0 : Math.min(9, (LEARN[k] || 0) + 1); saveRecord('sudam.learn', LEARN); }
function saveFails() { saveRecord('sudam.fails', FAILS); saveRecord('sudam.skip', SKIP); }
function saveOpp() { saveRecord('sudam.opp', OPP); }
// (not in a drill, where 박 훈장 is teaching that very gesture: the count is kept for a later game)
function hintOnce(key, text, times) { if (G && G.scen && G.scen.drill) return; if ((HINTS[key] || 0) >= (times || 1)) return; HINTS[key] = (HINTS[key] || 0) + 1; saveRecord('sudam.hints', HINTS); toast(text); }
const oppOpen = (i) => i === 0 || (OPP[OPPONENTS[i - 1].id] || {}).w > 0;

// ===================================================================== screens
const SCREENS = ['title', 'reveal', 'maps', 'roster', 'setup', 'scen', 'rules', 'pause', 'over', 'ending', 'opts', 'prologue', 'online', 'picture'];
const back = {};
let cancelScene;
// the screen on view is a scope too: what it schedules ends when another screen takes its place
let SCREEN = ENDED, screenAt = 0;
let curScreen = null, lastStart = null, nextScen = null, backAt = null, resetArmed = null;
function showScreen(id) {
  if (id !== curScreen) { backAt = null; SCREEN.end(); SCREEN = new Scope(id || 'board'); screenAt = performance.now(); }
  if (curScreen === 'opts' && id !== 'opts') resetArmed = null;
  if (curScreen === 'prologue' && id !== 'prologue') cancelScene?.();
  if (curScreen === 'setup' && id === 'over' && G?.over) mapForce = MAPSPEC[G.opp?.map] || null;
  // Screen button, Android Back and Escape must all cancel a pending match.
  // Practice deliberately leaves the lobby without leaving the queue.
  if (curScreen === 'online' && id !== 'online') {
    delArmed = null; LOBBY.end();
    if (!NET.role && !NET.practice) { PENDING_ROOM = ''; netLeave(); }
  }
  if (id === 'pause' && G && !G.over) {
    if (!NET.role) G.audioAt = null;
    // The other device keeps playing while our menu is open.
    $('pRestart').style.display = NET.role ? 'none' : '';
    for (const key of ['k156', 'k157', 'k161']) {
      const el = $('pause').querySelector('[data-t="' + key + '"]');
      el.dataset.live = NET.role ? '1' : '0';
      applyText(el);
      if (key === 'k156' && NET.role && NET.peerName) el.textContent += ' · ' + t('n.peer', { nick: NET.peerName });
    }
    cancelLocalInput();
  }
  for (const k of SCREENS) $(k).classList.add('hidden');
  if (id) $(id).classList.remove('hidden');
  curScreen = id;
  document.body.classList.toggle('ingame', !!G && (id === null || id === 'pause' || id === 'over' || (id === 'rules' && back.rules === 'pause')));
  if (id === 'title') refreshTitle();
  if (id === 'over') fitResult();
  if (id === 'roster') maybeReveal();
  AU.setMenu(!G || !!G.over); // menus and results: the calm loop; a game in progress: its own music
  AU.muffle(!!G && !G.over && id !== null); // a menu over a game in progress (pause, settings, the rulebook from pause)
}
function go(id) { back[id] = curScreen; showScreen(id); }
const uiOpen = () => curScreen !== null;
// One rule for every control instead of a check in each handler: a button acts only for the screen it sits on, and only
// for a hand that touched it after that screen appeared. A tap queued behind a slow frame, the second half of a gesture
// that opened this screen, or a click left over from a screen that has since gone would otherwise land on whatever
// replaced the screen the player was looking at.
const CONTROL = 'button, [role=button], .card, input, select';
const activeControl = (el, e) => {
  const sc = el.closest('.screen'), board = el.closest('#hud, #tutor');
  if (!sc && !board) return true;
  // Board controls stay mounted behind pause, rules and results. They
  // belong to the live board, not to the browser's retained focus.
  const since = board ? Math.max(screenAt, G?.readyAt || 0) : screenAt;
  const early = e.isTrusted && e.timeStamp > 0 && e.timeStamp < since;
  const active = sc ? sc.id === curScreen : !!G && !G.over && curScreen === null;
  // A lobby subpanel (or a board control) can disappear within its view.
  return active && !early && el.getClientRects().length > 0;
};
const rejectControl = (e) => { e.stopImmediatePropagation(); e.preventDefault(); };
const checkControl = (e) => {
  const el = e.target?.closest?.(CONTROL);
  if (el && !activeControl(el, e)) rejectControl(e);
};
document.addEventListener('click', checkControl, true);
document.addEventListener('pointerdown', checkControl, true);
// Native buttons and text fields with an explicit Enter action share
// the same activation rule. A held key is not another choice.
document.addEventListener('keydown', (e) => {
  const el = e.target?.closest?.(CONTROL);
  const activation = e.key === 'Enter' || e.key === ' ';
  // The tutorial shortcut is a fallback, not a second action for a focused
  // control. Route it through the same active-screen check as native buttons.
  const next = $('tutorNext');
  if (activation && !e.repeat && !e.isComposing && (!el || el === next) && activeControl(next, e)) {
    rejectControl(e); G.tutorNextAt = performance.now(); return;
  }
  if (!el) return;
  const action = el.dataset.enter, textField = el.matches('input[data-enter], input[type=email]');
  if (activation && !activeControl(el, e)) { rejectControl(e); return; }
  if (e.key === 'Enter' && action) {
    if (e.isComposing || e.keyCode === 229) { e.stopPropagation(); return; }
    const button = $(action);
    if (e.repeat || !activeControl(el, e) || !button || !activeControl(button, e)) { rejectControl(e); return; }
    rejectControl(e); button.click(); return;
  }
  if (e.repeat && activation && el.matches('button, [role=button]')) { rejectControl(e); return; }
  // Text entry must not become a board or Back shortcut.
  if (textField) e.stopPropagation();
}, true);
document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => { const id = b.closest('.screen').id; showScreen(back[id] === undefined ? 'title' : back[id]); }; });
function refreshTitle() {
  $('mOpt').textContent = t('opt.title'); $('pOpt').textContent = t('opt.title');
  const beat = OPPONENTS.filter((o) => (OPP[o.id] || {}).w > 0).length;
  const visible = OPPONENTS.filter((o) => !o.hidden || OPP._revealed).length;
  $('mPlaySub').textContent = t(beat ? 'title.playBeat' : 'title.play', { total: visible, beat });
  $('mScenSub').textContent = t('title.learn', { n: SCENARIOS.filter((sc) => (SCEN[sc.id] || 0) > 0).length, total: SCENARIOS.length });
  // new players are pointed at 익히기 until they have cleared command and charge; then 혼자서 takes the lead
}

// title
$('mPlay').onclick = () => { renderRoster(); go('roster'); };
$('m2P').onclick = () => { if (ONLINE_API) openOnline(); else openSetup('2p'); };
// two players will come back as online play; until then the button is shown but cannot be pressed (?2p opens it for testing)
if (!Q.has('2p') && !ONLINE_API) $('m2P').disabled = true;
if (ONLINE_API) { const b = $('m2P'); b.dataset.t = 'k013on'; b.dataset.ko = '<b>둘이서</b><small>다른 기사와 온라인 대국</small>'; applyDom(); }
// a brand-new player (no step cleared or skipped yet) goes straight into the first game; the list comes after
$('mScen').onclick = () => { if (!SCENARIOS.some((sc) => SCEN[sc.id] > 0 || SKIP[sc.id])) { startScenario(0); return; } renderScen(); go('scen'); };
$('mRules').onclick = () => openRules(0);
$('mOpt').onclick = () => openOpts();

// settings: sound, the two volumes and vibration, kept on this device; erasing progress asks twice
// lead: the count shown under the clock (off by default: counting the board yourself is part of the game; never online)
const OPTS = { sound: true, music: 100, sfx: 100, vib: true, lead: false };
{
  const saved = loadRecord('sudam.opts');
  for (const key of ['sound', 'vib', 'lead']) if (typeof saved[key] === 'boolean') OPTS[key] = saved[key];
  for (const key of ['music', 'sfx']) if (Number.isFinite(saved[key])) OPTS[key] = clamp(saved[key], 0, 100);
  shareRecord('sudam.opts', OPTS, saved);
}
function saveOpts() { saveRecord('sudam.opts', OPTS); }
function applyOpts() {
  AU.on = OPTS.sound; if (AU.ctx) AU.setOn(OPTS.sound); AU.setVolumes(OPTS.music / 100, OPTS.sfx / 100);
  $('btnSound').classList.toggle('muted', !AU.on); $('btnSound').setAttribute('aria-label', AU.on ? t('snd.off') : t('snd.on'));
}
applyOpts();
function openOpts() {
  $('oTitle').textContent = t('opt.title'); $('oSoundL').textContent = t('opt.sound'); $('oMusicL').textContent = t('opt.music'); $('oSfxL').textContent = t('opt.sfx'); $('oVibL').textContent = t('opt.vib'); $('oLeadL').textContent = t('opt.lead');
  const tg = () => { $('oSound').textContent = t(OPTS.sound ? 'opt.on' : 'opt.off'); $('oVib').textContent = t(OPTS.vib ? 'opt.on' : 'opt.off'); $('oLead').textContent = t(OPTS.lead ? 'opt.on' : 'opt.off'); $('oMusic').disabled = $('oSfx').disabled = !OPTS.sound; };
  tg(); $('oMusic').value = OPTS.music; $('oSfx').value = OPTS.sfx;
  $('oSound').onclick = () => { AU.init(); OPTS.sound = !OPTS.sound; saveOpts(); applyOpts(); tg(); };
  $('oVib').onclick = () => { OPTS.vib = !OPTS.vib; saveOpts(); tg(); if (OPTS.vib && navigator.vibrate) try { navigator.vibrate(20); } catch (_) { /* no vibration */ } };
  $('oLead').onclick = () => { OPTS.lead = !OPTS.lead; saveOpts(); tg(); };
  $('oMusic').oninput = () => { OPTS.music = +$('oMusic').value; saveOpts(); applyOpts(); };
  $('oSfx').oninput = () => { OPTS.sfx = +$('oSfx').value; saveOpts(); applyOpts(); AU.init(); if (AU.ctx && AU.on) AU.stone(false); };
  resetArmed = null; $('oReset').textContent = t('opt.reset'); $('oResetNote').textContent = '';
  $('oReset').onclick = () => {
    // always two presses: the first only arms it (before, within five seconds of opening the page one press erased at once)
    if (curScreen !== 'opts') { resetArmed = null; return; }
    const now = performance.now();
    if (resetArmed === null || now - resetArmed > 5000 || $('oResetNote').textContent !== t('opt.resetAsk')) {
      resetArmed = now; $('oResetNote').textContent = t('opt.resetAsk'); return;
    }
    // all of the player's data (PLAYER_DATA): the game then starts again as on a new device, prologue and hints included
    erasePlayerData();
    resetArmed = null; $('oResetNote').textContent = t('opt.resetDone'); refreshTitle();
  };
  $('oAbout').textContent = t('opt.about'); $('oPrivacy').textContent = t('opt.privacy'); $('oVer').textContent = t('opt.ver', { v: VERSION }); $('oOss').textContent = t('opt.oss'); $('oPpol').textContent = t('opt.ppol');
  go('opts');
}

// leaving the app (home button, another app, screen off): the game stops on the pause screen and the sound goes quiet
window.addEventListener('pagehide', keepSeat);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) keepSeat();
  if (document.hidden) { if (G && !G.over && curScreen === null && !AUTOPLAY) go('pause'); if (AU.ctx && AU.ctx.state === 'running') AU.ctx.suspend(); }
  else if (AU.ctx && AU.on && AU.ctx.state === 'suspended') AU.ctx.resume();
});
// the phone's back button (in the Android app): pause a running game, close the screen that is open, or, on the title,
// leave the app after a second press
function onBack() {
  if (curScreen === null && G && !G.over) { go('pause'); return; }
  if (curScreen === 'pause') { showScreen(null); return; }
  if (curScreen && curScreen !== 'title') { if (curScreen === 'over') { quitResult(); return; } if (curScreen === 'ending' || curScreen === 'reveal') { clearGame(); go('title'); refreshTitle(); return; } showScreen(back[curScreen] === undefined ? 'title' : back[curScreen]); return; }
  // No screen is active between the final move and the result panel.
  if (curScreen !== 'title') return;
  const now = performance.now(); const app = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (backAt !== null && now - backAt < 2000 && app) { backAt = null; app.exitApp(); return; }
  backAt = now; toast(t('back.exit'));
}
try { const app = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App; if (app) app.addListener('backButton', onBack); } catch (_) { /* not in the app */ }

// build label (shown in the settings), offline play and fresh updates (service worker), and one interface scale for every screen size
const VERSION = 'v7';
// in the Android app, a newer build on the releases page is offered on the title screen (one look per start, quietly
// nothing when offline); the button opens the download in the phone's browser, and the new APK installs over this one
const APK_URL = 'https://github.com/hyoungshick/sudam/releases/latest/download/sudam.apk';
async function checkUpdate() {
  const mine = /^v7\.(\d+)$/.exec(VERSION); if (PLATFORM !== 'android' || !mine) return;
  try {
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 6000);
    const r = await fetch('https://api.github.com/repos/hyoungshick/sudam/releases/latest', { signal: ctl.signal, headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return; const j = await r.json(), m = /^android-v7\.(\d+)$/.exec(j.tag_name || '');
    if (!m || +m[1] <= +mine[1] || !(j.assets || []).some((a) => a.name === 'sudam.apk')) return;
    const b = $('mUpd'); b.textContent = t('upd.new', { v: 'v7.' + m[1] }); b.style.display = ''; b.onclick = () => { location.href = APK_URL; };
  } catch (_) { /* offline or the releases page unreachable: try again next start */ }
}
checkUpdate();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && !Q.has('nosw')) {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* plain page still works */ });
  // a newer version is not forced on a running game: the page is never reloaded for it (a reload on the way back to the
  // title showed the HERSOFT ident again, as the page opened anew). The code is fetched network-first, so the next time
  // the game is opened it is the new version
}
// the HUD is CSS-zoomed by --ui, so anything placed over the board inside it divides screen pixels by that zoom
let UIZ = 1;
function uiScale() {
  // phones in landscape are the design size (844 x 390); bigger screens scale the panels up, very small ones down a little
  const v = clamp(Math.min(innerWidth / 844, innerHeight / 390), 0.86, 1.9);
  document.documentElement.style.setProperty('--ui', v.toFixed(3)); UIZ = +v.toFixed(3);
  if (curScreen === 'over') fitResult();
}
uiScale(); addEventListener('resize', uiScale);

// language: page text, then the buttons on the title screen
applyDom(); // call-outs speak in every language that has its recordings (assets/voice/<key>-<lang>.wav)
function buildLangs() {
  const box = $('langs'); box.innerHTML = '';
  for (const [c, name] of LANGS) {
    const b = document.createElement('button'); b.textContent = name; b.lang = c; if (c === getLang()) b.classList.add('on');
    b.onclick = () => {
      setLang(c); if (AU.ctx) AU.loadVoices(c); setTeams(); buildTeamTextures(); buildLangs(); refreshTitle();
      setPage(page);
    };
    box.appendChild(b);
  }
}
buildLangs();

// opponents
inkDefs();
// best stars against a rival: a win ★, by 30 points ★★, by 80 points or by toppling the king ★★★
const oppStars = (o) => (OPP[o.id] || {}).s || ((OPP[o.id] || {}).w ? 1 : 0);
const starStr = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
function renderRoster() {
  const box = $('oppCards'); box.innerHTML = ''; let beat = 0, shown = 0, stars = 0;
  OPPONENTS.forEach((o, i) => {
    const r = OPP[o.id] || { w: 0, l: 0 }, open = oppOpen(i);
    if (o.hidden && !(open && OPP._revealed)) return; // the last rival is not even hinted at until the four are beaten
    shown++; if (r.w) beat++; stars += oppStars(o);
    const b = document.createElement('button'); b.className = 'ocard' + (open ? '' : ' locked') + (o.hidden ? ' divine' : '');
    b.innerHTML = portrait(o.id) + `<span class="nm">${open ? on(o, 'name') : '???'}</span><span class="rl">${open ? on(o, 'role') : t('ros.lockRole')}</span>`
      + `<span class="lv">${t('lv' + (o.label || o.level))}</span>` + (open ? `<span class="ost">${starStr(oppStars(o))}</span>` : '<span class="lock"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M7.5 11V8a4.5 4.5 0 0 1 9 0v3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><rect x="5" y="10.6" width="14" height="10" rx="2" fill="currentColor"/></svg></span>');
    const about = () => { $('oppAbout').textContent = open ? t('ros.about', { name: on(o, 'name'), role: on(o, 'role'), about: on(o, 'about'), w: r.w, l: r.l }) : t('ros.lockAbout', { name: on(OPPONENTS[i - 1], 'name') }); };
    b.onmouseenter = about; b.onfocus = about;
    if (open) b.onclick = () => openSetup('ai', o); else b.onclick = about;
    box.appendChild(b);
  });
  $('rosterWins').textContent = t('ros.wins', { beat, total: shown }) + `  ·  ★ ${stars} / ${shown * 3}`;
  const cleared = OPPONENTS.some((o) => o.hidden && (OPP[o.id] || {}).w); $('rosterEnd').style.display = cleared ? '' : 'none'; $('rosterEnd').textContent = t('end.again');
  box.style.gridTemplateColumns = `repeat(${shown}, 1fr)`;
  const first = OPPONENTS.findIndex((o, i) => oppOpen(i) && !(OPP[o.id] || {}).w && (!o.hidden || OPP._revealed)); const o = OPPONENTS[first < 0 ? 0 : first];
  $('oppAbout').textContent = t('ros.aboutNew', { name: on(o, 'name'), role: on(o, 'role'), about: on(o, 'about') });
  if (beat >= 3 && !OPP._revealed) new Image().src = 'assets/art/reveal-landscape.webp'; // ready before the scene is needed
  // the four are beaten but the fifth has not appeared yet: the scene plays now
  maybeReveal();
}
// (scheduled on the list's own screen, so leaving the list takes it back)
function maybeReveal() {
  if (curScreen !== 'roster' || SCREEN.reveal || OPP._revealed || !OPPONENTS.some((x, k) => x.hidden && oppOpen(k))) return;
  SCREEN.reveal = SCREEN.later(() => { if (!OPP._revealed) showReveal(); }, 300);
}

// the fifth rival appears: an ink landscape spreads layer by layer, and 기신 steps out of the mist
function landscapeSVG() {
  const rnd = mulberry32(808), f = (v) => v.toFixed(0);
  // a peak: many points, a little lean, ink gathered at the top and washing out toward the base
  const peakPts = (cx, base, h, w, lean) => { const n = 26, pts = [[cx - w, base]]; for (let i = 1; i < n; i++) { const u = i / n, top = Math.sin(Math.PI * Math.pow(u, 1 + lean)) ** 1.35; pts.push([cx - w + u * 2 * w + (rnd() - 0.5) * 10, base - h * top * (0.9 + rnd() * 0.16)]); } pts.push([cx + w, base]); return pts; };
  const dPts = (pts) => 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L') + ' Z';
  // hemp-fibre strokes inside a peak: short, curved, thicker near the ridge
  const cun = (pts, base, h, n) => { let d = ''; for (let i = 0; i < n; i++) { const k = 2 + Math.floor(rnd() * (pts.length - 4)), [x, y] = pts[k], len = 14 + rnd() * 34, dx = (rnd() - 0.5) * 10; d += `M${f(x + (rnd() - 0.5) * 8)} ${f(y + 4 + rnd() * (base - y) * 0.45)} q${f(dx)} ${f(len * 0.5)} ${f(dx * 0.4 + (rnd() - 0.5) * 6)} ${f(len)} `; } return d; };
  const P = [[400, 580, 380, 190, 0.15, 0.62], [640, 590, 250, 150, -0.1, 0.5], [1100, 585, 330, 210, 0.05, 0.58], [1330, 600, 200, 140, -0.12, 0.42]].map(([cx, b, h, w, l, o]) => ({ pts: peakPts(cx, b, h, w, l), b, h, o }));
  const far = (() => { let d = 'M0 700 L0 440'; for (let i = 0; i <= 40; i++) d += ` L${f(i * 40)} ${f(440 - Math.abs(Math.sin(i * 0.55 + 1)) * 70 - rnd() * 30)}`; return d + ' L1600 700 Z'; })();
  const pine = (x, y, s, flip) => `<g transform="translate(${x} ${y}) scale(${flip ? -s : s} ${s})"><path d="M0 0 C-6 -40 12 -80 -2 -132 M-2 -132 C-22 -150 -58 -144 -84 -160 M0 -100 C22 -110 58 -102 86 -122 M-1 -116 C-14 -122 -34 -118 -46 -126" stroke="#201f23" stroke-width="6" fill="none" stroke-linecap="round"/>${[[-84, -162, 36], [-54, -150, 28], [86, -126, 34], [54, -112, 26], [-2, -140, 30], [-46, -128, 22]].map(([a, b, r]) => `<ellipse cx="${a}" cy="${b}" rx="${r}" ry="${(r * 0.3).toFixed(0)}" fill="#26252a" opacity=".82"/>`).join('')}</g>`;
  return `<svg viewBox="0 0 1600 700" preserveAspectRatio="xMidYMid slice" class="rv-art">
    <defs><linearGradient id="rvSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7ddc6"/><stop offset="1" stop-color="#f3ecdc"/></linearGradient>
      <linearGradient id="rvPeak" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f2e30"/><stop offset=".45" stop-color="#5b5955" stop-opacity=".75"/><stop offset="1" stop-color="#8a8780" stop-opacity="0"/></linearGradient>
      <linearGradient id="rvFall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7f2e7" stop-opacity="0"/><stop offset=".2" stop-color="#f7f2e7"/><stop offset="1" stop-color="#f7f2e7" stop-opacity="0"/></linearGradient>
      <filter id="rvWash" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.014 0.04" numOctaves="3" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="18"/><feGaussianBlur stdDeviation="1.4"/></filter>
      <filter id="rvMist"><feGaussianBlur stdDeviation="22"/></filter>
      ${P.map((p, i) => `<clipPath id="rvC${i}"><path d="${dPts(p.pts)}"/></clipPath>`).join('')}</defs>
    <rect width="1600" height="700" fill="url(#rvSky)"/>
    <circle class="rv-l rv-l0" cx="1250" cy="140" r="52" fill="#dcb56f" opacity=".5"/>
    <path class="rv-l rv-l1" d="${far}" fill="#9a968e" opacity=".22" filter="url(#rvWash)"/>
    <g class="rv-l rv-l2" filter="url(#rvWash)">${P.map((p) => `<path d="${dPts(p.pts)}" fill="url(#rvPeak)" opacity="${p.o}"/>`).join('')}</g>
    <g class="rv-l rv-l3" stroke="#201f23" fill="none" stroke-linecap="round">${P.map((p, i) => `<g clip-path="url(#rvC${i})"><path d="${cun(p.pts, p.b, p.h, 34)}" stroke-width="2.2" opacity=".5"/><path d="${cun(p.pts, p.b, p.h, 18)}" stroke-width="4" opacity=".28"/></g>`).join('')}</g>
    <path class="rv-l rv-l4" d="M774 300 C768 390 786 470 778 600" stroke="url(#rvFall)" stroke-width="14" fill="none"/>
    <g class="rv-l rv-l5" filter="url(#rvWash)"><path d="M0 700 L0 470 C60 430 120 370 190 384 C250 400 270 470 330 520 C360 560 380 640 400 700 Z" fill="#2c2b2d" opacity=".88"/><path d="M1600 700 L1600 520 C1540 500 1470 540 1420 600 C1400 640 1390 680 1380 700 Z" fill="#2c2b2d" opacity=".8"/></g>
    <g class="rv-l rv-l6">${pine(196, 392, 1, false)}${pine(1490, 566, 0.7, true)}</g>
    <g class="rv-mist" filter="url(#rvMist)"><ellipse cx="500" cy="580" rx="440" ry="46" fill="#f6f1e6" opacity=".88"/><ellipse cx="1150" cy="610" rx="480" ry="50" fill="#f6f1e6" opacity=".84"/><ellipse cx="820" cy="500" rx="360" ry="30" fill="#f6f1e6" opacity=".55"/></g>
  </svg>`;
}
function showReveal() {
  const g = OPPONENTS.find((o) => o.hidden);
  OPP._revealed = true; saveOpp();
  // the painted landscape spreads like ink on wet paper; the drawn one stays as a fallback
  $('rvArtBox').innerHTML = `<img class="rv-img" src="assets/art/reveal-landscape.webp" alt=""><svg viewBox="0 0 1600 700" preserveAspectRatio="xMidYMid slice" class="rv-art"><defs><filter id="rvMist"><feGaussianBlur stdDeviation="22"/></filter></defs><g class="rv-mist" filter="url(#rvMist)"><ellipse cx="420" cy="600" rx="460" ry="50" fill="#f3ecdc" opacity=".8"/><ellipse cx="1180" cy="630" rx="480" ry="54" fill="#f3ecdc" opacity=".75"/><ellipse cx="800" cy="520" rx="380" ry="34" fill="#f3ecdc" opacity=".5"/></g></svg>`;
  $('rvArtBox').querySelector('.rv-img').onerror = () => { $('rvArtBox').innerHTML = landscapeSVG(); };
  $('rvPor').innerHTML = portrait(g.id);
  $('rv1').textContent = t('rv.1'); $('rv2').textContent = t('rv.2'); $('rv3').textContent = on(g, 'name'); $('rv3s').textContent = on(g, 'role'); $('rv4').textContent = `“${on(g, 'hello')}”`;
  $('rvGo').textContent = t('rv.go'); $('rvLater').textContent = t('rv.later');
  $('reveal').classList.remove('play'); void $('reveal').offsetWidth; $('reveal').classList.add('play');
  showScreen('reveal');
  if (AU.ctx && AU.on) { const c = AU.ctx.currentTime; AU.gong(c + 0.2, 0.09, 55); AU.gong(c + 5.2, 0.07, 73); }
  $('rvGo').onclick = () => openSetup('ai', g);
  $('rvLater').onclick = () => { renderRoster(); showScreen('roster'); };
}

// the ending, after 기신 falls: the landscape spreads, 기신 speaks, the five rivals line up, 박 훈장 hands it on,
// and the title stays with the player's record. A tap on 건너뛰기 goes straight to the title card.
function showEnding() {
  const g = OPPONENTS.find((o) => o.hidden), h = OPPONENTS.find((o) => o.id === 'hunjang') || OPPONENTS[0];
  $('en1').textContent = t('end.1');
  $('en2p').innerHTML = portrait(g.id); $('en2t').textContent = `${on(g, 'name')}: “${on(g, 'lose')}”`;
  $('en3').textContent = t('end.3');
  $('enCast').innerHTML = OPPONENTS.map((o, i) => `<div style="animation-delay:${(21.4 + i * 0.7).toFixed(1)}s">${portrait(o.id)}<b>${on(o, 'name')}</b><small>${on(o, 'role')}</small></div>`).join('');
  $('en4p').innerHTML = portrait(h.id); $('en4t').textContent = `${on(h, 'name')}: “${t('end.4')}”`;
  $('en5').textContent = t('end.5');
  const w = OPPONENTS.reduce((n, o) => n + ((OPP[o.id] || {}).w || 0), 0), st = OPPONENTS.reduce((n, o) => n + oppStars(o), 0);
  $('enRec').textContent = t('end.rec', { w, s: st });
  $('enHome').textContent = t('end.home'); $('enSkip').textContent = t('end.skip');
  const el = $('ending'); el.classList.remove('play', 'fin'); void el.offsetWidth; el.classList.add('play');
  showScreen('ending');
  const gongs = []; if (AU.ctx && AU.on) { const c = AU.ctx.currentTime; for (const [d, v, f] of [[0.2, 0.09, 55], [7.4, 0.06, 73], [21.4, 0.07, 55], [31, 0.06, 73], [36.8, 0.09, 55]]) gongs.push(AU.gong(c + d, v, f)); }
  const fin = () => { el.classList.add('fin'); };
  $('enSkip').onclick = fin; clearTimeout(el._t); el._t = setTimeout(fin, 39500);
  $('enHome').onclick = () => { clearTimeout(el._t); go('title'); refreshTitle(); };
}
$('rosterEnd').onclick = () => showEnding();

// match setup
let setupMode = 'ai', setupOpp = null, nextSente = -1; // 2p: who moves first next game (the last loser)
function openSetup(mode, opp) {
  setupMode = mode; setupOpp = opp || null;
  $('setupEye').textContent = t(mode === 'ai' ? 'set.eyeAi' : 'set.eye2p');
  $('setupTitle').textContent = t(mode === 'ai' ? 'set.titleAi' : 'set.title2p');
  $('pickALabel').textContent = t(mode === 'ai' ? 'set.me' : 'set.left');
  $('pickBLabel').textContent = t(mode === 'ai' ? 'set.opp' : 'set.right');
  $('rowOpp').style.display = mode === 'ai' ? '' : 'none';
  if (setupOpp) { $('oppMini').innerHTML = portrait(setupOpp.id); $('oppName').textContent = on(setupOpp, 'name'); $('oppRole').textContent = `${on(setupOpp, 'role')} · ${t('lv' + (setupOpp.label || setupOpp.level))}`; $('oppHello').textContent = on(setupOpp, 'hello'); $('setupTitle').textContent = t('set.vs', { name: on(setupOpp, 'name') }); }
  mapForce = mode === 'ai' && opp && opp.map && MAPSPEC[opp.map] ? MAPSPEC[opp.map] : null; $('btnNewMap').style.display = mapForce ? 'none' : '';
  previewSetupMap();
  $('btnNewMap').style.display = mapForce || !MAPS.length ? 'none' : ''; // without the map list there is nothing to choose
  buildPicker(); showMapLine();
  go('setup');
}
function buildPicker() {
  for (const [who, el] of [[0, $('pickA')], [1, $('pickB')]]) {
    el.innerHTML = '';
    PIGMENTS.forEach((P, i) => {
      const b = document.createElement('button'); b.className = 'chip'; b.style.background = P.hex; b.title = t('tn' + i); b.setAttribute('aria-label', t('tn' + i));
      const other = pick[1 - who];
      if (i === pick[who]) b.classList.add('on'); else if (tooSimilar(i, other)) { b.classList.add('off'); b.disabled = true; b.title = t('set.similar', { a: t('tn' + i), b: t('tn' + other) }); }
      b.onclick = () => { pick[who] = i; putJSON('sudam.colors2', pick); setTeams(); buildPicker(); };
      el.appendChild(b);
    });
  }
  $('pickAName').textContent = t('tn' + pick[0]); $('pickAName').style.color = PIGMENTS[pick[0]].hex;
  $('pickBName').textContent = t('tn' + pick[1]); $('pickBName').style.color = PIGMENTS[pick[1]].hex;
}
// map picker: hand-made maps (maps/index.json) shown as small ink minimaps; the choice is remembered
let MAPS = [], MAPSPEC = Object.create(null);
// Every localized catalog string uses the validated Korean value as its fallback.
const mapLabel = field => { const v = field[getLang()]; return typeof v === 'string' && v ? v : field.ko; };
const mapName = e => e ? mapLabel(e.name) : '';
async function loadMaps(scope, getSpec) {
  const entry = e => e && typeof e.id === 'string' && /^[a-z0-9-]+$/.test(e.id) &&
    typeof e.name?.ko === 'string' && typeof e.about?.ko === 'string';
  // The lesson/rival maps are known without the catalog. Start those
  // requests immediately so a stalled catalog cannot starve their load.
  const load = async id => { const spec = await getSpec(id); if (spec) MAPSPEC[id] = { ...spec, id }; };
  const known = new Set([...SCENARIOS.map(sc => sc.map), ...OPPONENTS.map(o => o.map)].filter(Boolean));
  const required = [...known].map(load);
  const catalog = await fetchMapJSON('./maps/index.json', scope);
  MAPS = Array.isArray(catalog) ? catalog.filter(entry) : [];
  const listed = [...new Set(MAPS.map(e => e.id))].filter(id => !known.has(id));
  await Promise.all([...required, ...listed.map(load)]);
  MAPS = MAPS.filter(e => MAPSPEC[e.id]);
  let id = null; try { id = localStorage.getItem('sudam.map'); } catch (_) { /* ignore */ }
  const e = MAPS.find((x) => x.id === id) || MAPS[0];
  if (e && !Q.has('seed') && !Q.get('map')) { mapChoice = MAPSPEC[e.id]; mapChoice.id = e.id; }
}
function drawMini(cv, spec) {
  const m = Object.assign({}, spec); fillGrid(m);
  const x = cv.getContext('2d'), img = x.createImageData(GW, GH), C = { [T.GRASS]: [238, 231, 214], [T.MOUNT]: [92, 86, 80], [T.RIVER]: [128, 150, 166], [T.BRIDGE]: [120, 92, 68], [T.STONE]: [170, 164, 152], [T.FOREST]: [124, 146, 112], [T.FORD]: [170, 190, 198], [T.EDGE]: [214, 205, 186] };
  for (let i = 0; i < GW * GH; i++) { const c = C[m.grid[i]] || C[T.GRASS]; img.data.set([c[0], c[1], c[2], 255], i * 4); }
  cv.width = GW; cv.height = GH; x.putImageData(img, 0, 0);
  spec.home.forEach((k, tm) => { x.fillStyle = TEAMS[tm].css; x.beginPath(); x.arc(k.x / CELL, k.y / CELL, 4, 0, 7); x.fill(); x.strokeStyle = '#201f23'; x.lineWidth = 1; x.stroke(); });
}
function previewSetupMap() {
  rerollMap();
  // The result screen still needs its game and terrain if setup is cancelled.
  // Preview the next terrain on the minimap until Start commits the change.
  if (!G?.over) { SEASON = drawnSeason(); if (!MAP || MAP.key !== mapKey()) { clearGame(); MAP = makeMap(); buildWorld(); } else if (world.season !== SEASON) dressWorld(); }
}
function showMapLine() {
  const c = mapForce || mapChoice, e = c && MAPS.find((x) => x.id === c.id);
  $('mapName').textContent = e ? mapName(e) : mapForce ? t('map.' + mapForce.id) : mapChoice ? mapChoice.name || '' : t('mapn.' + (mapSeed % 8));
  if (MAP && MAP.spec && MAP.key === mapKey()) drawMini($('mapMini'), MAP.spec); else if (c) drawMini($('mapMini'), c.id ? varySpec(c, mapVar) : c); else { const m = genMap(mapSeed); drawMini($('mapMini'), m.spec); }
}
// picking a map: a tap selects a card and shows what the map is like; the choice is made with the button
function openMaps() {
  $('mapsEye').textContent = t('map.eye'); $('mapsTitle').textContent = t('map.title'); $('mapUse').textContent = t('map.use');
  const box = $('mapCards'); box.innerHTML = '';
  let sel = MAPS.find((x) => mapChoice && x.id === mapChoice.id) || MAPS[0];
  const pick = (e) => { sel = e; for (const c of box.children) c.classList.toggle('on', c.dataset.id === e.id); $('mapAbout').textContent = `${mapName(e)} · ${mapLabel(e.about)}`; };
  for (const e of MAPS) {
    const b = document.createElement('button'); b.className = 'mcard'; b.dataset.id = e.id;
    const cv = document.createElement('canvas'); drawMini(cv, MAPSPEC[e.id]);
    const nm = document.createElement('span'); nm.className = 'brush'; nm.textContent = mapName(e);
    b.append(cv, nm); b.onclick = () => pick(e); b.ondblclick = () => { pick(e); $('mapUse').click(); };
    box.appendChild(b);
  }
  $('mapUse').onclick = () => {
    if (!sel) return;
    if (!(mapChoice && mapChoice.id === sel.id)) { mapChoice = MAPSPEC[sel.id]; mapChoice.id = sel.id; put('sudam.map', sel.id); previewSetupMap(); }
    showMapLine(); showScreen('setup');
  };
  if (sel) pick(sel);
  go('maps');
}
$('btnNewMap').onclick = () => openMaps();
$('btnStart').onclick = () => startMatch(setupMode);
function startMatch(mode) {
  AU.init(); AU.startMusic();
  const opts = mode === 'ai' ? { opp: setupOpp || OPPONENTS[0] } : {};
  lastStart = { mode, opts };
  newGame(mode, true, opts);
}

// scenarios
function renderScen() {
  const box = $('scenCards'); box.innerHTML = ''; let total = 0;
  SCENARIOS.forEach((sc, i) => {
    const st = SCEN[sc.id] || 0; if (st > 0) total++;
    // a step opens once the one before it is cleared, and stays open once cleared itself (old progress survives new steps)
    const prev = i > 0 ? SCENARIOS[i - 1].id : null, locked = i > 0 && !(SCEN[prev] > 0) && !SKIP[prev] && !(st > 0) && !SKIP[sc.id];
    const nextUp = !locked && !(st > 0) && !SKIP[sc.id] && !SCENARIOS.slice(0, i).some((p) => !(SCEN[p.id] > 0) && !SKIP[p.id]);
    const b = document.createElement('button'); b.className = 'card' + (locked ? ' locked' : '') + (nextUp ? ' next' : ''); b.dataset.lesson = sc.id;
    if (sc.part !== SCENARIOS[i - 1]?.part) { const h = document.createElement('div'); h.className = 'part'; h.textContent = t('part.' + sc.part); box.appendChild(h); }
    // the kind of a lesson is shown only where it says more than its part's heading (잡기, 살리기, 수비, 대국, 반격)
    const tag = sn(sc, 'tag'); b.innerHTML = `<span class="tg"${tag === t('part.' + sc.part) ? ' hidden' : ''}>${tag}</span><span class="no">${i + 1}</span><span class="nm">${sn(sc, 'title')}</span><span class="gl">${locked ? t('scen.locked') : sc.scene2 ? sn(sc, 'scene2') : sc.sum ? sn(sc, 'sum') : ''}</span><span class="st">${st > 0 ? '<i class="stamp hz">勝</i>' : SKIP[sc.id] ? t('scen.skipped') : '<i class="stamp todo"></i>'}</span>${nextUp ? `<span class="up">${t('scen.nextUp')}</span>` : ''}`;
    if (locked) b.disabled = true; else b.onclick = () => startScenario(i);
    box.appendChild(b);
  });
  // the last card: leaving the school. It opens when every lesson is done (or passed over) and leads on to 혼자서
  const done = SCENARIOS.every((sc) => (SCEN[sc.id] || 0) > 0 || SKIP[sc.id]), g = document.createElement('button');
  g.className = 'card leave' + (done ? '' : ' locked') + (done && !SEEN.grad ? ' next' : '');
  g.innerHTML = `<span class="tg">${t('grad.tag')}</span><span class="no">${t('grad.no')}</span><span class="nm">${t('grad.day')}</span><span class="gl">${t(done ? 'grad.card' : 'grad.locked')}</span><span class="st">${t('title.learn', { n: total, total: SCENARIOS.length })}</span>`;
  if (!done) g.disabled = true; else g.onclick = () => showGraduation(toSolo);
  box.appendChild(g);
  $('scenStars').textContent = t('title.learn', { n: SCENARIOS.filter((sc) => (SCEN[sc.id] || 0) > 0).length, total: SCENARIOS.length });
}
// a scene of the story: who is there, two or three lines appearing one after another (a line with `who` is spoken by
// that person and may have a recording), and a button to go on. The prologue, the opening of each day of 익히기 and the
// leave-taking at its end are all shown this way. A tap shows everything at once; a tap after that (or the button) goes on.
const SCENEV = {};
function sceneVoice(v, alive) {
  if (!v || !AU.ctx || !AU.on) return; const [dir, file] = v, idx = dir === 'tutor' ? tutorIndex : voiceIndex; if (!idx || !idx.has(file)) return;
  const k = dir + '/' + file; (SCENEV[k] ? Promise.resolve(SCENEV[k]) : fetch(`./assets/voice/${k}`).then((r) => r.arrayBuffer()).then((b) => AU.ctx.decodeAudioData(b)).then((buf) => (SCENEV[k] = buf))).then((buf) => { if (alive()) AU.speak(buf, 0.95, 0.06); }).catch(() => {});
}
function showScene(sc, then) {
  cancelScene?.();
  // Results may have already cleared their game. Only the lesson list
  // can be revisited directly when the player dismisses a story.
  back.prologue = curScreen === 'scen' ? 'scen' : 'title';
  const el = $('prologue'), cast = sc.cast.map((id) => OPPONENTS.find((o) => o.id === id));
  $('prDay').textContent = sc.day || ''; $('prA').innerHTML = cast[0] ? portrait(cast[0].id) + `<b>${on(cast[0], 'name')}</b>` : ''; $('prB').innerHTML = cast[1] ? portrait(cast[1].id) + `<b>${on(cast[1], 'name')}</b>` : ''; $('prB').style.display = cast[1] ? '' : 'none';
  const P = ['pr1', 'pr2', 'pr3']; let quoteAt = -1, voice = null;
  P.forEach((id, k) => { const L = sc.lines[k], p = $(id); p.style.display = L ? '' : 'none'; if (!L) return; p.className = L.who ? 'pr-q' : ''; p.textContent = L.who ? `${on(OPPONENTS.find((o) => o.id === L.who), 'name')}: “${L.text}”` : L.text; if (L.voice) { quoteAt = k; voice = L.voice; } });
  $('prGo').textContent = sc.go;
  // a day's scene is shorter and quicker than the prologue
  const quick = !sc.slow, n = sc.lines.length, lineAt = quick ? [500, 2600, 4700] : [800, 3400, 6200], endAt = quick ? lineAt[n - 1] + 1700 : 8400;
  el.classList.toggle('quick', quick); el.classList.toggle('two', n < 3);
  el.classList.remove('play', 'fin'); void el.offsetWidth; el.classList.add('play'); showScreen('prologue');
  if (AU.ctx && AU.on) AU.gong(AU.ctx.currentTime + 0.3, quick ? 0.045 : 0.07, 55);
  let done = false, said = false, sayT = 0; const say = () => { clearTimeout(sayT); if (said || done) return; said = true; sceneVoice(voice, () => !done); };
  if (voice) sayT = setTimeout(say, lineAt[quoteAt] + 300);
  const close = () => {
    if (done) return;
    done = true; clearTimeout(sayT); AU.hush();
    el.onclick = null; $('prGo').onclick = null; cancelScene = null;
  };
  cancelScene = close;
  const t0 = performance.now(), go = () => { if (!done) { close(); then(); } };
  el.onclick = () => { if (!el.classList.contains('fin') && performance.now() - t0 < endAt) { el.classList.add('fin'); say(); return; } go(); };
  $('prGo').onclick = (e) => { e.stopPropagation(); go(); };
}
// the story begins once: the first day at the mountain school, 박 훈장 seats 동이 across from the player
function showPrologue(then, quick) {
  showScene({ slow: !quick, day: sn(SCENARIOS.find((s) => s.prologue) || SCENARIOS[0], 'day'), cast: ['hunjang', 'dongi'], go: t('pro.go'),
    lines: [{ text: t('pro.1') }, { text: t('pro.2') }, { who: 'hunjang', text: t('pro.3'), voice: ['tutor', `pro-3-${getLang()}.mp3`] }] },
  () => { putJSON('sudam.prologue', 1); then(); });
}
// each day opens with its scene whenever it is started from the list or after the day before (not when it is played
// again from the result or pause screen); the first day's is the prologue, slower the first time (?noscene skips them)
const SEEN = loadRecord('sudam.scenes');
function dayScene(sc) {
  const o = OPPONENTS.find((x) => x.id === sc.opp), lines = [{ text: sn(sc, 'scene1') }, { text: sn(sc, 'scene2') }];
  if (sc.sceneSay && o) lines.push({ who: o.id, text: on(o, sc.sceneSay), voice: ['opp', `${o.id}-${sc.sceneSay}-${getLang()}.mp3`] });
  return { day: sn(sc, 'day'), cast: [o ? o.id : 'hunjang'], lines, go: t('scene.go') };
}
// the end of 익히기: 박 훈장 lets the player go, and the peak behind the school is still in its mist
// out of the school and on to 혼자서. The rivals' list goes back to the title: going back to the screen it was opened from
// showed the graduation scene again, stuck (its button had already been used), or the results of a game already cleared
function toSolo() { SEEN.grad = 1; saveRecord('sudam.scenes', SEEN); renderRoster(); back.roster = 'title'; showScreen('roster'); }
function showGraduation(then) {
  showScene({ day: t('grad.day'), cast: ['hunjang'], go: t('learn.toSolo'),
    lines: [{ text: t('grad.1') }, { who: 'hunjang', text: tutorText('grad.1'), voice: ['tutor', `grad-1-${getLang()}.mp3`] }, { text: t('grad.2') }] }, then);
}
function startScenario(i, again) {
  // A retry can bypass the menus and their audio cleanup.
  AU.hush();
  if (!again && !Q.has('noscene')) {
    const sc0 = SCENARIOS[i], seen = () => { SEEN[sc0.id] = 1; saveRecord('sudam.scenes', SEEN); startScenario(i, true); };
    if (sc0.prologue) { AU.init(); if (G) clearGame(); showPrologue(seen, !!SEEN[sc0.id]); return; }
    if (sc0.scene1 && !sc0.noScene) { AU.init(); if (G) clearGame(); showScene(dayScene(sc0), seen); return; } // one scene opens each day
  }
  mapForce = null; AU.init(); AU.startMusic(); lastStart = { mode: 'ai', opts: { scenario: SCENARIOS[i] } }; newGame('ai', true, lastStart.opts);
  // the step opens on the board itself: its number, its name and its goal, fading as the guide takes over
  const sc = SCENARIOS[i], el = $('learnIntro');
  $('liNo').textContent = t('part.' + sc.part) + ' · ' + t('learn.step', { n: i + 1, total: SCENARIOS.length }); $('liTitle').textContent = sn(sc, 'title'); $('liTitle').style.color = ''; $('liGoal').textContent = ''; $('liGoal').style.display = 'none'; $('liGoal').style.color = '';
  el.classList.remove('go', 'long'); void el.offsetWidth; el.classList.add('go');
}
// 박 훈장, the teacher of the first game: his lines (assets/voice/tutor/lines.json, four languages) shown in a bubble
// with his portrait, and spoken when the recording exists (index.json lists the files Gemini has delivered)
let TUTL = {}, tutorIndex = new Set(); const TUTV = {};
fetch('./assets/voice/tutor/lines.json').then((r) => r.ok ? r.json() : {}).then((d) => { TUTL = d || {}; }).catch(() => {});
fetch('./assets/voice/tutor/index.json').then((r) => r.ok ? r.json() : []).then((a) => { tutorIndex = new Set(a); }).catch(() => {});
const tutorKey = (key) => { const k = key.replace(/\./g, '-'); return isPC() && TUTL[k + '-pc'] ? k + '-pc' : k; };
function tutorText(key) { const L = TUTL[tutorKey(key)]; return L ? (L[getLang()] || L.ko || '') : ''; }
// he will be heard: sound on and a recording of this line in this language
const tutorHeard = (key) => !!(AU.ctx && AU.on && tutorIndex.has(`${tutorKey(key)}-${getLang()}.mp3`));
function tutorVoice(key, requestedHint = false) {
  const f = `${tutorKey(key)}-${getLang()}.mp3`; if (!AU.ctx || !tutorIndex.has(f)) return;
  if (TUTV[f]) { tutorSpeak(TUTV[f]); return; }
  const line = G?.tutor, life = G?.life;
  fetch('./assets/voice/tutor/' + f).then((r) => r.arrayBuffer()).then((b) => AU.ctx.decodeAudioData(b)).then((buf) => {
    TUTV[f] = buf;
    // A requested hint can arrive late, but never replay it for a later visit to the same line.
    life?.bind(() => {
      if (!line || G.tutor !== line || line.key !== key || G.over) return;
      if (requestedHint || performance.now() - line.at < 1500) tutorSpeak(buf);
    })();
  }).catch(() => {});
}
// when his current recording ends, so a lesson can wait for him to finish speaking
const tutorState = () => G.life.tutor || (G.life.tutor = { voiceEnd: 0, pending: new Set(), talk: 0, hide: 0, fade: 0 });
function tutorSpeak(buf) {
  if (!G) return;
  const life = G.life, state = tutorState();
  const d = AU.speak(buf, 0.95, 0.06, { maxWait: 8 }); if (d < 0) return;
  state.voiceEnd = performance.now() + (d + buf.duration) * 1000;
  const el = $('tutor'); life.cancel(state.talk); state.talk = life.later(() => { el.classList.add('talking'); state.talk = life.later(() => el.classList.remove('talking'), buf.duration * 1000); }, d * 1000);
}
// lines that wait for the voice before them (the bubble shows when he starts speaking, so words and voice stay together)
// 박 훈장 is speaking, about to (a line shown whose recording is still loading), or has lines waiting
const tutorBusy = () => {
  if (!G) return false;
  const state = tutorState();
  return performance.now() < state.voiceEnd || state.pending.size > 0 || !!(G.tutor && tutorHeard(G.tutor.key) && state.voiceEnd < G.tutor.at && performance.now() - G.tutor.at < 2500);
};
const tutorLen = (key) => { const b = TUTV[`${tutorKey(key)}-${getLang()}.mp3`]; return b ? b.duration * 1000 : 6000; };
$('tutor').addEventListener('pointerdown', (e) => { const el = $('tutor'); if (!el.classList.contains('voiced')) return; e.stopPropagation(); e.preventDefault(); el.classList.toggle('open'); });
// the parts of the score panels a drill can point at (a bar is marked as a whole)
const HUD_PART = { kiL: 'kiL', hpL: 'hpL', kiR: 'kiR', hpR: 'hpR' };
function hudMark(ids) {
  if (HEADLESS) return;
  const want = new Set((ids || []).map((id) => HUD_PART[id] ? $(id).parentNode : $(id)).filter(Boolean));
  for (const el of [...document.querySelectorAll('.hl')]) if (!want.has(el)) el.classList.remove('hl');
  for (const el of want) el.classList.add('hl');
}
// a line read at the player's own pace: the 다음 button (or Enter or Space) goes on
$('tutorNext').addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); if (curScreen === null && G && !G.over && !$('tutorNext').classList.contains('hidden') && !$('tutor').classList.contains('hidden')) { G.tutorNextAt = performance.now(); AU.stone(false); } });
function tutorSay(key, opt) {
  opt = opt || {};
  // Check again after text loading and voice waits. An explicit hint wins
  // over an earlier automatic introduction, even on a slow connection.
  if (!G || (opt.current && !opt.current()) || (opt.intro && (G.over || G.hintRequested))) return;
  // the lines may still be loading at the very start of the first game: try again shortly rather than lose the line
  if (!Object.keys(TUTL).length && (opt.tries || 0) < 20) {
    G.life.later(() => { if (!G.over) tutorSay(key, { ...opt, tries: (opt.tries || 0) + 1 }); }, 250);
    return;
  }
  const txt = tutorText(key); if (!txt || !G) return;
  if (G.tutor && G.tutor.key === key && !opt.again) return;
  const life = G.life, state = tutorState();
  const wait = tutorHeard(key) ? AU.voiceWait() : 0;
  if (wait > 0.3 && !opt.waited) {
    if (state.pending.has(key)) return; state.pending.add(key);
    life.later(() => { state.pending.delete(key); if (!G.over) tutorSay(key, Object.assign({}, opt, { waited: (opt.waited || 0) + 1 })); }, wait * 1000 + 150);
    return;
  }
  life.cancel(state.fade);
  G.tutor = { key, at: performance.now(), sticky: !!opt.sticky };
  const el = $('tutor'); if (!el.dataset.face) { $('tutorFace').innerHTML = portrait('hunjang'); el.dataset.face = '1'; } $('tutorName').textContent = tx('op.hunjang.name', '박 훈장'); $('tutorText').textContent = txt; el.classList.remove('hidden', 'out'); void el.offsetWidth; el.classList.add('in');
  // heard: a small portrait in the corner; not heard (sound off, or no recording yet): the words in a bubble
  const heard = tutorHeard(key) && !opt.next && !opt.show; el.classList.toggle('voiced', heard); el.classList.remove('open'); // a line read at one's own pace keeps its words in view
  $('tutorNext').classList.toggle('hidden', !opt.next); if (opt.next) $('tutorNext').textContent = t('tut.next');
  if (!opt.quiet) tutorVoice(key, opt.requestedHint); // (quiet: a line shown again after a word on something else)
  life.cancel(state.hide); if (!opt.sticky) { // long enough to be read, and up as long as he speaks: gone sooner, the step's own line would wait for his voice to end over an empty board
    const over = () => { const w = AU.voiceWait(); if (w > 0.1) state.hide = life.later(over, w * 1000 + 200); else tutorHide(); };
    state.hide = life.later(over, heard ? 1200 + tutorLen(key) : 2600 + txt.length * 70);
  }
}
function tutorHide(now) {
  const life = G?.life, state = life && tutorState();
  if (state) { life.cancel(state.hide); life.cancel(state.fade); G.tutor = null; }
  $('tutorNext').classList.add('hidden'); const el = $('tutor'); if (!el) return;
  if (now || !life) { if (state) life.cancel(state.talk); el.classList.add('hidden'); el.classList.remove('in', 'out', 'talking'); return; }
  el.classList.remove('in'); el.classList.add('out'); state.fade = life.later(() => el.classList.add('hidden'), 400);
}
// a lesson slows the board while a new gesture is shown, and lets it run again once the player has made it
function setSlow(on) { if (!G) return; G.slowTo = on ? 0.12 : 1; if (on || HEADLESS) G.slow = G.slowTo; document.body.classList.toggle('slowmo', !!on); } // back to full speed over a second or so (see the frame loop), not in one jump
// where the player's last gesture was made (a seal, a line's end, an order, a charge), so a lesson answers it there
function praiseAt(kind, x, y) { if (G) G.actAt = { x, y, at: performance.now() }; }
// a word of praise brushed on the board over a spot; it takes itself away when its animation is over
function praiseWord(x, y) {
  if (HEADLESS) return;
  const [sx, sy] = scr(x, y), el = document.createElement('div');
  el.className = 'praise brush'; el.textContent = t('praise.' + ((Math.random() * 5) | 0)); el.style.left = sx + 'px'; el.style.top = Math.max(210, sy) + 'px'; // (below the score panels and the toasts)
  const rm = () => el.remove(); el.addEventListener('animationend', rm); G.life.later(rm, 1500); G.life.onEnd(rm); document.body.appendChild(el); // (no animation with reduced motion)
}
// 박 훈장 stops speaking, falling away rather than cut off, because the player has gone on
function tutorCut() { if (!G || !G.life.tutor) return; AU.hush(0.12); const st = tutorState(); st.voiceEnd = 0; G.life.cancel(st.talk); $('tutor').classList.remove('talking'); }
// his line has been heard out, or been up long enough to read
const tutorRead = () => !G.tutor || (!tutorBusy() && performance.now() - G.tutor.at > Math.min(8000, 1200 + tutorText(G.tutor.key).length * 55));
// 익히기: every step the player makes is answered the same way. 박 훈장 stops mid-sentence (the player is ahead of him),
// a word of praise and a ring are brushed where the gesture was made, and a chime lands on the beat, climbing with the
// steps of the day (k, 0 to 1). A step that was only watched gets the chime alone; at: the step's mark, if there was one
function stepCleared(at, o) {
  if (!G || G.over) return; o = o || {};
  const a = G.actAt && performance.now() - G.actAt.at < 4000 ? G.actAt : null, p = o.gesture && a ? a : at || a;
  if (!o.watch) tutorCut(); // (what is only watched is no reason to interrupt him)
  if (o.refused) G.askedDeny = performance.now();
  AU.stepClear(o.k || 0, !!o.big);
  if (!p) return;
  if (o.gesture) praiseWord(p.x, p.y);
  brushRing(p.x, p.y, o.big ? 60 : 42, 0);
}
// clearing a step: a word and a red seal stamped on the board, then the next step begins by itself (a tap goes on at once)
function cheerNext(next, practised) { // practised: the drill just read or practised to its end
  const el = $('learnCheer'); $('lcWord').textContent = practised ? t('learn.read', { title: sn(practised, 'title') }) : t('cheer.' + ((Math.random() * 4) | 0));
  $('lcStars').innerHTML = `<span class="stamp hz on">${practised ? '習' : '勝'}</span>`; G.life.later(() => { AU.stone(true); AU.ding(); }, 380); // the seal lands with a bell
  el.classList.remove('hidden', 'go'); void el.offsetWidth; el.classList.add('go');
  let done = false; const g0 = G; const go = () => { if (done) return; done = true; el.classList.add('hidden'); el.onclick = null; if (G === g0 && curScreen === null) startScenario(next); };
  el.onclick = go; G.life.later(go, 2800);
}

// rulebook: pages, dots, swipe and arrow keys
const pageEls = [...document.querySelectorAll('#pages .page')];
let page = 0;
// the dots only show where you are (too many and too small to be targets); 이전 and 다음, swipes and keys turn the pages
pageEls.forEach(() => $('dots').appendChild(document.createElement('span')));
function setPage(n) {
  page = clamp(n, 0, pageEls.length - 1);
  pageEls.forEach((p, i) => p.classList.toggle('on', i === page));
  [...$('dots').children].forEach((d, i) => d.classList.toggle('on', i === page));
  $('pageNo').textContent = `${page + 1} / ${pageEls.length}`;
  $('pgPrev').disabled = page === 0; $('pgNext').textContent = page === pageEls.length - 1 ? t('rules.close') : t('rules.next');
}
function openRules(n) { document.body.classList.toggle('pc', isPC()); setPCMode(isPC()); setPage(n || 0); go('rules'); }
$('pgPrev').onclick = () => setPage(page - 1);
$('pgNext').onclick = () => { if (page === pageEls.length - 1) showScreen(back.rules === undefined ? 'title' : back.rules); else setPage(page + 1); };
// turning pages by swiping left or right: touch events on phones (a pointer is cancelled once the browser starts panning),
// the mouse on a PC; a mostly vertical drag is left to scrolling
let swipe = null;
const swipeEnd = (x, y) => { if (!swipe) return; const dx = x - swipe.x, dy = y - swipe.y; swipe = null; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) setPage(page + (dx < 0 ? 1 : -1)); };
// a menu button turns ink while the finger is on it (iOS gives :active to nothing unless asked)
{ const off = () => { for (const b of document.querySelectorAll('.mbtn.pressed')) b.classList.remove('pressed'); };
  addEventListener('pointerdown', (e) => { const b = e.target.closest && e.target.closest('.mbtn'); if (b && !b.disabled) b.classList.add('pressed'); }, true);
  for (const k of ['pointerup', 'pointercancel', 'blur']) addEventListener(k, off, true); }
$('pages').addEventListener('touchstart', (e) => { const t0 = e.changedTouches[0]; swipe = { x: t0.clientX, y: t0.clientY }; }, { passive: true });
$('pages').addEventListener('touchend', (e) => { const t0 = e.changedTouches[0]; swipeEnd(t0.clientX, t0.clientY); }, { passive: true });
$('pages').addEventListener('touchcancel', () => { swipe = null; }, { passive: true });
$('pages').addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') swipe = { x: e.clientX, y: e.clientY }; });
$('pages').addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') swipeEnd(e.clientX, e.clientY); });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && e.repeat) return; // One press should only dismiss one screen.
  if (curScreen === 'rules') { if (e.key === 'ArrowRight') setPage(page + 1); if (e.key === 'ArrowLeft') setPage(page - 1); }
  if (e.key === 'Escape') { if (curScreen === null && G && G.sel) clearSel(); else if (curScreen === null && G && !G.over) go('pause'); else if (curScreen && curScreen !== 'title' && curScreen !== 'over') showScreen(back[curScreen] === undefined ? 'title' : back[curScreen]); }
});

// in game
// a puzzle's hint: 박 훈장 says where to look, and the pointer shows the move
$('btnHint').onclick = () => { if (!G || G.over || !G.scen || !G.scen.mission) return; AU.stone(false); G.hinted = true; G.hintRequested = true; tutorSay('pz.' + G.scen.pz + '.hint', { again: true, sticky: true, show: true, requestedHint: true }); document.body.classList.remove('nudge'); };
$('btnPause').onclick = () => { if (G && !G.over) go('pause'); };
$('btnSound').onclick = () => { AU.init(); AU.setOn(!AU.on); OPTS.sound = AU.on; saveOpts(); $('btnSound').classList.toggle('muted', !AU.on); $('btnSound').setAttribute('aria-label', AU.on ? t('snd.off') : t('snd.on')); };
// A queued tap from a dismissed pause menu must not affect the result
// or the next match after a rematch starts.
function pauseAction(action) {
  return () => { if (curScreen === 'pause' && G && !G.over) action(); };
}
$('pResume').onclick = pauseAction(() => showScreen(null));
$('pOpt').onclick = pauseAction(openOpts);
$('pRules').onclick = pauseAction(() => openRules(0));
$('pRestart').onclick = pauseAction(() => restart());
// giving up an online game asks twice, as erasing a record does: one stray tap in the menu cost a rated game
let resignArmed = null;
function askResign() {
  const now = performance.now();
  if (resignArmed && resignArmed.game === G && resignArmed.screen === SCREEN && now - resignArmed.at <= 5000) { resignArmed = null; netResign(); return; }
  const mine = resignArmed = { game: G, screen: SCREEN, at: now }; $('pQuit').textContent = t('net.resignAsk');
  SCREEN.later(() => { if (resignArmed === mine) { resignArmed = null; applyText($('pQuit')); } }, 5000);
}
$('pQuit').onclick = pauseAction(() => {
  if (NET.role) { askResign(); return; }
  AU.hush(); clearGame();
  if (NET.practice) { NET.practice = false; seekShow(); openOnline(); return; }
  showScreen('title');
});
function restart(same) { if (NET.role || !lastStart) return; if (!lastStart.opts.scenario && same !== 'same') rerollMap(); if (lastStart.opts.scenario) startScenario(SCENARIOS.indexOf(lastStart.opts.scenario), true); else { AU.init(); newGame(lastStart.mode, true, { ...lastStart.opts, sameTerrain: same === 'same' }); } }

// result
function fillResult(o) {
  { const word = o.big === '和' ? 'res.drawBig' : o.big === '無' ? 'res.voidBig' : o.big === '斷' ? 'res.cutBig' : ''; $('rBig').className = word ? 'brush' : 'hz'; $('rBig').textContent = word ? t(word) : o.big; }
  $('rSmall').textContent = o.small; $('rReason').textContent = [o.reason, NET.role && NET.peerName ? t('n.peer', { nick: NET.peerName }) : ''].filter(Boolean).join(' · '); // (against whom: the toast that named them is long gone)
  $('rStars').textContent = o.stars == null ? '' : '★'.repeat(o.stars) + '☆'.repeat(3 - o.stars);
  $('rStarRule').textContent = o.starRule || '';
  $('rPic').style.display = 'none'; $('rPicT').textContent = t('pic.see');
  $('rTurn').textContent = [o.turn, o.why].filter(Boolean).join('\n');
  const tb = $('rTable');
  if (o.table) {
    const d = (tm) => G.dead && G.dead[tm] ? ` <small>(${t('tbl.dead', { n: G.dead[tm] })})</small>` : '';
    tb.innerHTML = `<tr><th></th><th style="color:${TEAMS[0].css}">${TEAMS[0].name}</th><th style="color:${TEAMS[1].css}">${TEAMS[1].name}</th></tr>`
      + `<tr><td>${t('tbl.terr')}</td><td class="n">${G.terr[0]}</td><td class="n">${G.terr[1]}</td></tr>`
      + `<tr><td>${t('tbl.pri')}</td><td class="n">${G.prisoners[0]}${d(0)}</td><td class="n">${G.prisoners[1]}${d(1)}</td></tr>`
      + (G.komi[0] || G.komi[1] ? `<tr><td>${t('tbl.komi')}</td><td class="n">${G.komi[0] || ''}</td><td class="n">${G.komi[1] || ''}</td></tr>` : '')
      + `<tr class="sum"><td>${t('tbl.score')}</td><td class="n">${G.score[0]}</td><td class="n">${G.score[1]}</td></tr>`;
    tb.style.display = '';
  } else tb.style.display = 'none';
  $('rNote').textContent = NET.role && NET.ratingTxt ? NET.ratingTxt : o.note || '';
  // the rival's own review of the game: what it saw and decided, in its order (see mind.js)
  const rv = o.review || []; $('rReview').innerHTML = rv.length ? `<b>${t('rvw.head', { name: G.opp ? on(G.opp, 'name') : '' })}</b><br>` + rv.map((e) => t('rvw.' + e.key, { t: fmtTime(Math.max(0, e.tl)), def: e.def ?? '' })).join('<br>') : '';
  nextScen = o.next; $('rNext').style.display = o.next ? '' : 'none'; $('rNext').className = 'btn'; if (o.next) $('rNext').textContent = o.next.label;
  // against a rival: the same terrain again or a new one, and (after a loss) the turning point to play again
  $('rAgain').textContent = o.rival ? t('res.same') : t('res.again'); $('rNew').textContent = t('res.newMap'); $('rNew').style.display = o.rival ? '' : 'none';
  $('rReplay').textContent = t('res.replay'); $('rReplay').style.display = o.turn ? '' : 'none';
  $('rAgain').className = o.next || o.turn ? 'btn ghost' : 'btn'; $('rAgain').disabled = false; $('rQuit').textContent = t('res.title');
  if (NET.role) resultOnline();
}
// after an online game the next one is one press away: a rated game looks for the next opponent at once; at a friend's or an
// open table both can ask for one more, and when both have, the table starts again (the relay's 'again')
function tableClosed() {
  return NET.peerGone || !NET.link?.open || NET.state === 'left' || NET.state === 'error';
}
function resultOnline() {
  $('rNew').style.display = 'none'; $('rReplay').style.display = 'none'; $('rNext').style.display = 'none';
  $('rQuit').textContent = t('res.lobby'); const b = $('rAgain'); b.style.display = ''; b.className = 'btn'; b.disabled = false;
  if (NET.kind === 'quick') { b.textContent = t('res.nextOpp'); return; }
  if (tableClosed()) { b.textContent = t('res.peerGone'); b.disabled = true; b.className = 'btn ghost'; return; }
  b.textContent = NET.again === 'me' ? t('res.waitAgain') : NET.again === 'peer' ? t('res.acceptAgain') : t('res.oneMore'); b.disabled = NET.again === 'me';
}
// A relay ready message or another result button can dismiss this panel
// before a queued click arrives. Never apply that click to the next game.
function resultAction(action) {
  return () => { if (curScreen === 'over' && G?.over) action(); };
}
$('rAgain').onclick = resultAction(() => {
  if (NET.role && NET.kind === 'quick') { AU.hush(); clearGame(); netLeave(); openOnline(true); return; }
  if (NET.role) {
    if (tableClosed() || NET.again === 'me') { resultOnline(); return; }
    // A request and an acceptance both wait for the relay's next ready.
    NET.again = 'me';
    resultOnline();
    netSend({ s: 'again' });
    return;
  }
  restart(lastStart && !lastStart.opts.scenario ? 'same' : undefined);
});
$('rNew').onclick = resultAction(() => restart());
$('rReplay').onclick = resultAction(() => { if (TURN) playTurn(TURN); });
$('rNext').onclick = resultAction(() => { if (nextScen) nextScen.go(); });
$('rQuit').onclick = resultAction(quitResult);
$('rPic').onclick = resultAction(openPicture); $('picSave').onclick = keepPicture;
function quitResult() { AU.hush(); clearGame(); if (NET.practice) { NET.practice = false; seekShow(); openOnline(); return; } if (NET.role) { netLeave(); openOnline(); return; } showScreen('title'); }
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pickGround(e) {
  if (!world) return null;
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(world.terrain, false)[0]; if (!hit) return null;
  pickY = hit.point.y;
  return { x: (hit.point.x + W / 20) * 10, y: (hit.point.z + H / 20) * 10 };
}
// the in-between samples of a fast stroke: a flat plane at the height of the last real hit is close enough and far cheaper
let pickY = 0; const pickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), pickV = new THREE.Vector3();
function pickFast(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  pickPlane.constant = -pickY; if (!ray.ray.intersectPlane(pickPlane, pickV)) return null;
  return { x: (pickV.x + W / 20) * 10, y: (pickV.z + H / 20) * 10 };
}
// Each finger on the board is one record, owned by the match it touched: its press (where it went down and what it
// became: a seal, a pick, an order, a refused spot), the last samples of its path, and the band it leads. A finger of an
// earlier match is unknown to the next one, so its late moves and lifts cannot reach a new board; and there is one record
// to drop when a finger is lifted, cancelled or lost, instead of three maps that every exit had to clear alike.
const fingers = new Map();
function finger(id, make) {
  let f = fingers.get(id);
  if (f && f.game !== G) { fingers.delete(id); f = null; }
  if (!f && make && G) { f = { id, game: G, trail: [], press: null, cmd: undefined }; fingers.set(id, f); }
  return f || null;
}
const pressOf = (id) => finger(id)?.press || null;
const leading = (f) => !!f && f.cmd !== undefined;
// a press on ground the enemy holds gathers soldiers only once the finger stays down a moment, so a missed seal never sends them off
const CMD_R_HAND = 230;
const pushTrail = (e) => { const f = finger(e.pointerId); if (!f) return; const a = f.trail; a.push({ x: e.clientX, y: e.clientY, t: e.timeStamp }); while (a.length > 12) a.shift(); };
// released while the finger is still moving fast: a flick
function isFlick(e) {
  const f = finger(e.pointerId), a = f ? f.trail : []; if (f) f.trail = [];
  const now = e.timeStamp, recent = a.filter((p) => now - p.t < 140); if (!recent.length) return false;
  const p0 = recent[0], d = Math.hypot(e.clientX - p0.x, e.clientY - p0.y), dt = Math.max(16, now - p0.t);
  if (Q.has('debug')) window.__flick = { d, dt, n: a.length, steps: a.map((q) => Math.round(now - q.t)) };
  return d >= 10 && d / dt > 0.15;
}
// the hand's grammar: press and lift is a seal, a flick a pale seal, a drag a line, wherever they are allowed. Soldiers
// are moved as in other strategy games: two quick taps pick the band around the second tap (a ring shows it), and the
// next press is its order: a tap sends it there, a drag leads it and it stands where the finger lifts, a press on the
// rival king sends it at him, a tap on the band itself lets it go. A finger that stays down on the second tap and drags
// leads the band at once. Two taps on the rival king send our soldiers near him on his side at him.
// A tap is a press lifted within TAP_MS, barely moved.
// (taps and double taps are timed by when the hand did them, the event's own time, not by when a busy frame got round
// to them: on a slow device the handlers run late, and a quick tap used to read as a press held too long)
const evAt = (e) => { const t = e && e.timeStamp, n = performance.now(); return t > 0 && Math.abs(n - t) < 2000 ? t : n; };
const TAP_MS = 300, TAP2_MS = 450, MOVE_R = 75, CHARGE_R = 500, SEL_MS = 6000;
// how long a picked band waits for its order: longer in a drill, where 박 훈장 explains the next touch for some ten seconds
const selMs = () => G.scen && G.scen.drill ? 25000 : SEL_MS;
// returns 'hold' (a seal or a line), 'pick', 'move', 'charge', 'deny' or ''
let lastActAt = 0, tapSeq = 0;
const movable = (s) => s.team === ME && s.mode !== 'wall' && !s.line && s.mode !== 'guard';
function pressAt(id, x, y, pale, sx, sy, at) {
  if (G.mode === '2p') { beginHold(id, sideOf(x, y), x, y); const h = G.holds.get(id); if (h) h.pale = !!pale; return 'hold'; }
  const now = at || performance.now(); if (G) lastActAt = G.time;
  if (G.frozen) { G.frozen = false; document.body.classList.remove('studying'); if (G.tutor && !G.hinted && G.scen && (G.scen.mission || G.scen.study)) tutorHide(); } // a puzzle (or a lesson's pause) goes on with the first touch
  finger(id, true).press = { t: now, x, y, sx, sy, mx: x, my: y };
  const lastTap = G.tap; // the last lifted tap of this match
  const K = G.sides[1 - ME].king, onKing = dist(x, y, K.x, K.y) < CFG.kingR + 50, guest = NET.role === 'guest';
  // the second of two taps
  if (sx !== undefined && lastTap.t > 0 && now >= lastTap.t && now - lastTap.t < TAP2_MS && Math.hypot(sx - lastTap.x, sy - lastTap.y) < 60) {
    // The first finger has already lifted. Any holds still active belong to other fingers.
    const ordered = lastTap.ordered;
    G.tap = { t: 0 }; tapSeq++; pressOf(id).secondTap = true;
    // the first tap sent a picked band off. Two taps where no other band of ours stands make it an attack-move: the band
    // goes on to that spot fighting whatever it meets on the way. Two taps on another band take the first back and pick
    if (ordered) {
      const sent = new Set(ordered), other = G.soldiers.some((s) => movable(s) && !sent.has(s) && dist(s.x, s.y, x, y) < MOVE_R);
      if (!other && !onKing) {
        const list = ordered.filter((s) => s.mode === 'hold');
        for (const s of list) { s.atk = true; s.march = true; }
        if (guest) netSend({ t: 'atk' });
        G.stats.atk = (G.stats.atk || 0) + 1; learn('atk'); atkMark(x, y); AU.cmd(ME, panOf(x)); hintOnce('atk', t('hint.atk'), 2);
        return 'atk';
      }
      for (const s of ordered) if (s.mode === 'hold') { s.ax = s.x; s.ay = s.y; s.march = false; s.atk = false; } G.stats.cmd--; if (guest) netSend({ t: 'undo' });
    }
    clearSel();
    if (onKing) { const n = chargeKing(ME); if (!guest) { if (n) { G.stats.dtap++; learn('tap2'); praiseAt('dtap', x, y); } else { sayWhy(t('charge.none')); AU.deny(); } } return 'charge'; }
    const pick = G.soldiers.filter((s) => movable(s) && dist(s.x, s.y, x, y) < MOVE_R);
    showPickRange(x, y);
    if (!pick.length) {
      // say why when the only soldiers here are a line's wall or the king's guards: they keep their place by rule
      const kept = G.soldiers.filter((s) => s.team === ME && dist(s.x, s.y, x, y) < MOVE_R);
      sayWhy(t(kept.some((s) => s.mode === 'wall' || s.line) ? 'deny.wall' : kept.some((s) => s.mode === 'guard') ? 'deny.guard' : 'deny.nomove')); AU.deny(); return 'deny';
    }
    // lifted at once it is a pick; dragged, the band follows the finger from here
    leadBand(id, x, y, pick, false); pressOf(id).pick = pick;
    return 'pick';
  }
  // a picked band takes this press as its order
  if (G.sel) {
    const list = liveSel(); clearSel();
    if (list.length) {
      if (onKing) { const n = chargeKing(ME, list); if (!guest && n) { G.stats.dtap++; learn('tap2'); praiseAt('dtap', x, y); } return 'charge'; }
      const onBand = list.some((s) => dist(s.x, s.y, x, y) < 20);
      leadBand(id, x, y, list, true); pressOf(id).order = { list, onBand };
      return 'move';
    }
  }
  // a seal: on our own side a seal refused only because a rival soldier stands right there (an attack on the king, a raid
  // on a wall) is moved to the nearest free spot a step away, so a hurried defence still goes down
  let why = placeWhy(ME, x, y);
  if (why && sideOf(x, y) === ME && why === t('deny.near')) { const n = nearFree(ME, x, y, 64); if (n) { x = n.x; y = n.y; why = ''; } }
  if (!why) {
    beginHold(id, ME, x, y); const h = G.holds.get(id); if (h) h.pale = !!pale; return 'hold';
  }
  // no seal here: the reason, said once the finger lifts unless it was the first of two taps
  showDeny(ME, x, y, 'place', true); pressOf(id).why = why; return 'deny';
}
// a band led by the finger: its soldiers keep the shape they stood in around the spot, and march there
function leadBand(id, x, y, pick, away) {
  // The fresh press is not the old command's owner. beginCmd retires
  // that owner through endCmd before installing the next command.
  finger(id, true).cmd = undefined;
  bandTo(ME, x, y, pick, away);
  if (NET.role === 'guest') netSend({ t: 'lead', ids: pick.map((s) => s.id), x: Math.round(x), y: Math.round(y), away: away ? 1 : 0 });
  finger(id, true).cmd = ME;
}
function bandTo(tm, x, y, pick, away) {
  beginCmd(tm, x, y, false, false, MOVE_R); const c = G.cmds[tm]; c.move = true; c.grow = 1;
  if (!away || tm !== ME) c.ring.visible = false; // a pick shows its own ring once the finger lifts (the other device's hand shows none here)
  let cx = 0, cy = 0; for (const s of pick) { cx += s.x; cy += s.y; } cx /= pick.length; cy /= pick.length;
  for (const s of pick) { if (s.sq) s.sq = null; s.mode = 'cmd'; s.march = true; s.cox = clamp(s.x - cx, -MOVE_R * 0.7, MOVE_R * 0.7); s.coy = clamp(s.y - cy, -MOVE_R * 0.7, MOVE_R * 0.7); s.flash = away ? 0 : 0.2; }
  // a pick standing still: the band stays where it is until the order (its soldiers aim at their own places)
  if (!away) { c.x = cx; c.y = cy; for (const s of pick) { s.cox = s.x - cx; s.coy = s.y - cy; } }
}
// the soldiers of the pick that are still in the field
function liveSel() { const S = G.sel; if (!S) return []; const on = new Set(G.soldiers); return S.list.filter((s) => on.has(s) && movable(s)); }
function setSel(list) {
  clearSel(); if (!list.length) return;
  const ring = ensoMesh(INK, 0.11); scene.add(ring); // a bold ring of ink, as a selection circle in other strategy games
  for (const s of list) s.sel = true;
  G.sel = { list, ring, at: performance.now(), grow: 0 };
  AU.cmd(ME, panOf(list[0].x)); hintOnce('pick', t('hint.pick'), 2.5);
}
function clearSel() { const S = G && G.sel; if (!S) return; for (const s of S.list) s.sel = false; scene.remove(S.ring); disposeGroup(S.ring); G.sel = null; }
// the reach of a pick, shown for a moment as it is made: a faint ink circle of MOVE_R round the taps, and our soldiers
// inside it that a pick cannot move (on lines and walls, guarding the king) greyed so it is plain why they stay
const PICK_FX = 1.2;
function clearPickFx() {
  if (!G.pickFx) return;
  scene.remove(G.pickFx.ring); disposeGroup(G.pickFx.ring); G.pickFx = null;
}
function showPickRange(x, y) {
  clearPickFx();
  const ring = ensoMesh(INK, 0.05); ring.position.set(toX(x), groundY(x, y) + 0.3, toZ(y)); ring.scale.setScalar(MOVE_R / 4.4); scene.add(ring);
  G.pickFx = { ring, at: G.time };
  for (const s of G.soldiers) if (s.team === ME && !movable(s) && dist(s.x, s.y, x, y) < MOVE_R) s.fixAt = G.time;
}
function drawPickFx() {
  const F = G.pickFx, k = (G.time - F.at) / PICK_FX;
  if (k >= 1) { clearPickFx(); return; }
  F.ring.material.uniforms.alpha.value = 0.5 * (1 - k * k);
}
function drawSel(t) {
  const S = G.sel, ms = selMs(); if (performance.now() - S.at > ms) { clearSel(); return; }
  if (S.n === undefined || (S.chk = (S.chk || 0) + 1) % 15 === 0) { S.list = liveSel(); S.n = S.list.length; if (!S.n) { clearSel(); return; } }
  let cx = 0, cy = 0; for (const s of S.list) { cx += s.x; cy += s.y; } cx /= S.list.length; cy /= S.list.length;
  let r = 0; for (const s of S.list) r = Math.max(r, dist(s.x, s.y, cx, cy));
  S.grow = Math.min(1, S.grow + 0.12); r = Math.max(28, r + 16) * (0.6 + 0.4 * S.grow);
  S.ring.position.set(toX(cx), groundY(cx, cy) + 0.35, toZ(cy)); S.ring.scale.setScalar(r / 4.4);
  // the ring fades in the last second before the pick runs out
  const left = 1 - (performance.now() - S.at) / ms; S.ring.material.uniforms.alpha.value = Math.min(1, left * 6) * (0.85 + 0.15 * Math.sin(t * 6));
}
// two taps on the rival king: our soldiers on his side of the river within reach of him (or the picked band) become one
// squad sworn to him
function chargeKing(team, list) {
  // Like a replacement drag, an explicit charge takes over the team's
  // command even if no soldier can answer. Both devices retire the old
  // drag before the host decides which soldiers can charge.
  if (G.cmds[team]) endCmd(team);
  if (NET.role === 'guest' && team === ME) {
    netSend(list ? { t: 'chg', ids: list.map(s => s.id) } : { t: 'chg' });
    return 0;
  }
  const K = G.sides[1 - team].king; let n = 0, sx = 0, sy = 0; const pick = [];
  // soldiers already charging the king keep their squad: a second order would only make them start over
  let going = 0;
  for (const s of list || G.soldiers) if (s.team === team && s.mode !== 'guard' && (list || (sideOf(s.x, s.y) !== team && dist(s.x, s.y, K.x, K.y) < CHARGE_R))) {
    const sq = s.mode === 'free' && G.squadById && G.squadById.get(s.sq); if (sq && sq.force === 'king') { going++; continue; }
    pick.push(s); sx += s.x; sy += s.y; n++;
  }
  if (!n) return going;
  const sq = newSquad(team, sx / n, sy / n); sq.force = 'king';
  for (const s of pick) { s.mode = 'free'; s.sq = sq.id; s.k = sq.k++; s.flash = 0.35; s.march = false; s.sel = false; }
  AU.charge(team, panOf(K.x)); splash(sx / n, sy / n, TEAMS[team].col, 16, 4, 1.2); if (team === ME) toast(t('charge', { n })); else if (NET.role === 'host') NET.ev.push(['toast', 'charge', { n }]);
  G.chargeFx = { team, x: sx / n, y: sy / n, t0: performance.now() };
  return n;
}
function trackPress(id, x, y) {
  const p = pressOf(id); if (p) {
    p.mx = x; p.my = y;
    if (!p.moved && dist(p.x, p.y, x, y) >= 15) p.moved = true;
  }
  return p;
}
// Pointer capture keeps sending events after the hand has left the terrain.
// A missing ray hit is not evidence that the hand stayed at its last point.
function trackOffBoard(id) {
  const p = pressOf(id); if (p) p.moved = true;
}
function moveAt(id, x, y) {
  if (G.holds.has(id)) moveHold(id, x, y);
  const p = trackPress(id, x, y);
  // a pick follows the finger only once it has really moved (a shaky tap stays a pick)
  const f = finger(id); if (leading(f)) { const c = G.cmds[f.cmd]; if (c && !(p && p.pick && !p.led && dist(p.x, p.y, x, y) < 15)) { if (p && p.pick && !p.led) { p.led = true; c.ring.visible = true; } c.x = x; c.y = y; if (NET.role === 'guest' && performance.now() - (NET.lmAt || 0) > 50) { NET.lmAt = performance.now(); netSend({ t: 'lm', x: Math.round(x), y: Math.round(y) }); } } }
}
function releaseAt(id, light, at) {
  const h = G.holds.get(id), f = finger(id), p = f && f.press; if (f) f.press = null; const now = at || performance.now();
  const still = !!p && dist(p.x, p.y, p.mx, p.my) < 15, quick = !!p && now - p.t < TAP_MS;
  // a tap (lifted at once, barely moved) may be the first of two: remember it (an order given by a tap too, so that two
  // taps right after a pick still pick)
  const firstTap = still && !p.moved && quick && p.sx !== undefined && !p.secondTap;
  if (firstTap) G.tap = { t: now, x: p.sx, y: p.sy };
  endHold(id, light || !!(h && h.pale), false, p ? now - p.t : undefined);
  if (leading(f)) {
    const c = G.cmds[f.cmd], cx = c ? c.x : 0, cy = c ? c.y : 0;
    endCmd(f.cmd); f.cmd = undefined;
    const stay = (list) => { for (const s of list) { s.ax = s.x; s.ay = s.y; s.march = false; } };
    const halts = !!p && ((p.pick && !p.led) || (p.order && still && p.order.onBand));
    if (NET.role === 'guest') netSend({ t: 'le', x: Math.round(cx), y: Math.round(cy), stay: halts ? 1 : 0 });
    if (p && p.pick && !p.led) { stay(p.pick); setSel(p.pick); }
    else if (p && p.order && still && p.order.onBand) stay(p.order.list); // a tap on the picked band lets it go
    else if (p && (p.pick || p.order)) {
      const list = p.pick || p.order.list; G.stats.cmd++; learn('move'); praiseAt('cmd', cx, cy); hintOnce('move', t('hint.move'), 2);
      AU.cmd(ME, panOf(cx)); orderMark(cx, cy);
      // An intervening tap replaces both the coordinates and their order.
      if (p.order && firstTap) G.tap.ordered = list;
    }
  }
  // a press where no seal may go: say why, unless it turns out to be the first of two taps
  if (p && p.why) { const seq = tapSeq, why = p.why, canMove = G.soldiers.some(movable); G.life.later(() => { if (tapSeq !== seq) return; lessonWhy('place'); sayWhy(canMove ? why + (/[.!?。！？]$/.test(why) ? ' ' : /^(ja|zh)/.test(getLang()) ? '。' : '. ') + t('deny.hold') : why); }, 420); } // the hint about moving only when there is a band to move
  fingers.delete(id); // the finger is lifted: nothing of it remains
}
// where a band was sent: a small ring of ink that opens and fades
function orderMark(x, y) { splash(x, y, TEAMS[ME].dark, 8, 2.5, 0.7); }
// an attack-move: how far from a marching soldier an enemy is taken on, and its mark (a heavier splash and a word)
const ATK_R = CFG.fightR; // (the neighbour search reaches this far)
function atkMark(x, y) { splash(x, y, TEAMS[ME].col, 14, 3.5, 0.9); splash(x, y, INK, 6, 2.5, 0.7); G.atkCue = { x, y, at: performance.now() }; }
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!G || G.over || uiOpen()) return;
  if (performance.now() - (G.readyAt || 0) < 500 || e.timeStamp < (G.readyAt || 0)) return; // a tap from before the board was ready
  AU.init(); AU.startMusic();
  const p = pickGround(e); if (!p) return;
  try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  // a new press of a finger whose lift never came: the old gesture is dropped first
  if (fingers.has(e.pointerId)) cancelPointer(e.pointerId);
  finger(e.pointerId, true); pushTrail(e);
  // mouse: the right button sets a pale seal
  pressAt(e.pointerId, p.x, p.y, e.pointerType === 'mouse' && (e.button === 2 || e.shiftKey), e.clientX, e.clientY, evAt(e));
});
canvas.addEventListener('pointermove', (e) => {
  if (!G || G.over) return;
  const f = finger(e.pointerId); if (!G.holds.has(e.pointerId) && !(f && (f.press || leading(f)))) return; // (a press on ground with no seal is followed too, to tell a tap)
  pushTrail(e);
  // A coalesced move may return to its start. Track its intermediate samples
  // for denied presses and band drags too, not just seals, so a swipe is
  // never mistaken for the first tap of a double tap.
  if (e.getCoalescedEvents) { const ce = e.getCoalescedEvents(); for (let i = 0; i < ce.length - 1; i++) { const q = pickFast(ce[i]); if (q) moveAt(e.pointerId, q.x, q.y); else trackOffBoard(e.pointerId); } }
  const p = pickGround(e); if (p) moveAt(e.pointerId, p.x, p.y); else trackOffBoard(e.pointerId);
});
const release = (e) => {
  if (!G) return;
  const id = e.pointerId;
  // A quick drag can end beyond the last pointermove, or have none at all.
  const h = G.holds.get(id);
  // Complete a stroke at lift, even when the browser skipped every move.
  // Don't start filling a new line for a short slip or flick on release.
  const stroke = h && !h.ghost && (h.line ||
    Math.hypot(e.clientX - h.sx, e.clientY - h.sy) > (e.pointerType === 'touch' || h.pale ? FLICK_MAX_PX : LINE_MIN_PX));
  const f = finger(id), steer = leading(f) || stroke;
  if (!G.over && (steer || (f && f.press))) {
    const p = pickGround(e);
    if (p && steer) moveAt(id, p.x, p.y);
    else if (p) trackPress(id, p.x, p.y); // remember a denied drag or a short flick without drawing a new line
    else trackOffBoard(id);
  }
  pushTrail(e);
  releaseAt(id, isFlick(e), evAt(e));
};
// Losing window focus may leave the page visible with no pointerup.
function cancelLocalInput() {
  for (const [key, h] of G.holds) if (!NET.role || h.team === ME) cancelHold(key);
  for (const f of [...fingers.values()]) if (leading(f)) cancelPointer(f.id);
  resetPointers();
}
window.addEventListener('blur', () => {
  if (G && !G.over && curScreen === null) cancelLocalInput();
});
// A decision retires the board's entire hand, not just the visible seals
// and commands. Late lifts must not pick, order or record learning after it.
function finishBoardInput() {
  for (const h of G.holds.values()) { scene.remove(h.mesh); if (h.stroke) scene.remove(h.stroke); }
  G.holds.clear();
  for (const tm of [0, 1]) endCmd(tm);
  resetPointers(); countdownOff();
  clearSel(); clearPickFx();
}
function resetPointers() {
  fingers.clear();
  if (G) G.tap = { t: 0 }; tapSeq++;
}
function cancelPointer(id) {
  const f = finger(id); fingers.delete(id);
  if (!G) return;
  cancelHold(id);
  if (leading(f)) {
    const team = f.cmd;
    endCmd(team, true);
    if (NET.role === 'guest') netSend({ t: 'le', stay: 1 });
  }
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', (e) => cancelPointer(e.pointerId));
// Capture can be taken away without an up/cancel. The normal loss after pointerup
// must not undo a completed tap, a selected band or a committed deployment.
canvas.addEventListener('lostpointercapture', (e) => {
  const id = e.pointerId;
  const f = finger(id); if (G && (G.holds.has(id) || (f && (f.press || leading(f))))) cancelPointer(id);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());


// ===================================================================== HERSOFT ident (same as GlobeRun)
function identChime() {
  const ctx = AU.ctx; if (!ctx) return;
  const t0 = ctx.currentTime + 0.02, out = ctx.createGain(); out.gain.value = 0.9; out.connect(AU.sfx); out.connect(AU.verb); identChime.out = out;
  const bell = (f, at, dur, amp) => { const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(); car.frequency.value = f; mod.frequency.value = f * 3.5; mg.gain.setValueAtTime(f * 1.6, at); mg.gain.exponentialRampToValueAtTime(f * 0.05, at + dur * 0.6); mod.connect(mg).connect(car.frequency); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(amp, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, at + dur); car.connect(g).connect(out); car.start(at); mod.start(at); car.stop(at + dur + 0.05); mod.stop(at + dur + 0.05); };
  [659.25, 830.61, 987.77, 1318.51, 1661.22].forEach((f, i) => bell(f, t0 + i * 0.075, 1.6, 0.11 - i * 0.008));
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(500, t0 + 0.35); lp.frequency.exponentialRampToValueAtTime(3800, t0 + 1.2); lp.frequency.exponentialRampToValueAtTime(1200, t0 + 2.8);
  const pg = ctx.createGain(); pg.gain.setValueAtTime(0.0001, t0 + 0.32); pg.gain.linearRampToValueAtTime(0.07, t0 + 0.6); pg.gain.setValueAtTime(0.07, t0 + 1.5); pg.gain.exponentialRampToValueAtTime(0.0005, t0 + 3.0); lp.connect(pg).connect(out);
  [329.63, 493.88, 659.25, 739.99, 830.61].forEach((f) => [-6, 6].forEach((c) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = c; o.connect(lp); o.start(t0 + 0.3); o.stop(t0 + 3.05); }));
  bell(1975.53, t0 + 0.42, 2.2, 0.06); bell(2637.02, t0 + 0.5, 2.0, 0.035);
}
function runIdent(done) {
  const el = $('ident'); $('identCopy').textContent = `© ${new Date().getFullYear()} HERSOFT`;
  // the ident opens the game once per visit: a later load in the same session (the page reloaded by the browser or the
  // phone after a game) comes straight back to the title; index.html hides the ident at once in that case
  let updated = false; try { updated = sessionStorage.getItem('sudam.ident') === '1'; sessionStorage.setItem('sudam.ident', '1'); } catch (_) { /* private mode */ }
  if (Q.has('notitle') || AUTOPLAY || updated) { el.remove(); done(); return; } // the first touch then starts the sound
  let stage = 0, t1 = 0, fin = false;
  // the chime is let ring out (or faded, when the ident is skipped) before the title and its music come in
  const finish = () => {
    if (fin) return; fin = true; el.classList.add('out'); setTimeout(() => el.remove(), 650);
    const o = identChime.out, c = AU.ctx; if (o && c) { o.gain.cancelScheduledValues(c.currentTime); o.gain.setValueAtTime(o.gain.value, c.currentTime); o.gain.linearRampToValueAtTime(0.0001, c.currentTime + 0.35); }
    setTimeout(done, stage ? 400 : 0);
  };
  const go = (e) => { if (e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; if (stage === 0) { stage = 1; t1 = performance.now(); AU.init(); el.classList.add('play'); setTimeout(identChime, 120); setTimeout(finish, 3000); return; } if (performance.now() - t1 > 900) finish(); };
  // on release, so the press that skips the ident cannot also land on the title behind it
  el.addEventListener('pointerup', go); window.addEventListener('keydown', go);
}

// ===================================================================== boot
const PERF = { u: 0, d: 0, n: 0 };
async function boot() {
  paperGrain();
  try { await Promise.race([Promise.all([document.fonts.load('80px "Nanum Brush Script"', '수담쪽주송청자대연하'), document.fonts.load('76px "Sudam Hanja"', '氣王勝敗陣'), document.fonts.load('bold 70px "Gowun Batang"', '진')]), new Promise((r) => setTimeout(r, 2500))]); } catch (_) { /* fonts optional */ }
  TREES = paintTrees(SEASON); TREES.userData.season = ''; FAR = farRange(SEASON); MIST = mistTex(); BLOT = blotTex(); pMat.uniforms.map.value = BLOT;
  buildTeamTextures();
  window.addEventListener('resize', fitCamera);
  // The whole map phase has one deadline, not one deadline per serial
  // request. Reuse in-flight requests for URL, catalog and required maps.
  const maps = new Scope('boot maps'), requests = new Map();
  maps.later(() => maps.end(), 8000);
  const getSpec = id => {
    if (!requests.has(id)) requests.set(id, loadMapChoice(id, maps));
    return requests.get(id);
  };
  const selected = Q.get('map');
  try {
    const explicit = selected ? getSpec(selected) : Promise.resolve(null);
    await loadMaps(maps, getSpec);
    if (selected) { mapChoice = await explicit; if (!mapChoice) toast('map not found: ' + selected); }
  } finally { maps.end(); }
  MAP = makeMap(); buildWorld(); fitCamera(); uploadTerritory();
  let last = performance.now();
  const frame = (now) => {
    requestAnimationFrame(frame); // asked for first: an error in one frame must not be the last frame of the game
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const a0 = performance.now();
    if (G && G.slowTo && G.slow !== G.slowTo) G.slow = G.slow < G.slowTo ? Math.min(G.slowTo, G.slow + dt * 0.8) : G.slowTo; // a slow lesson board eases back to speed
    if (G && (!uiOpen() || (NET.role && !G.over)) && !G.frozen) for (let k = 0; k < SPEEDUP * (G.over ? 1 : G.fast || 1); k++) update(dt * (G.slow || 1)); // G.fast: a puzzle with nothing left to do is watched at double speed
    else if (G && G.frozen && !uiOpen()) updateHud(); // a puzzle being studied still shows its clock and goal
    if (G && NET.role === 'host') netHostTick(dt);
    seatTick(dt);
    const a1 = performance.now();
    drawFrame(dt);
    const a2 = performance.now(); PERF.u += (a1 - a0) / SPEEDUP; PERF.d += a2 - a1; PERF.n++;
    const b = camera.userData.base; if (b) { const tt = now / 1000; camera.position.set(b.x + Math.sin(tt * 0.11) * 1.0, b.y + Math.sin(tt * 0.17) * 0.35, b.z); camera.lookAt(camTarget); if (jolt > 0.01) { camera.position.x += Math.sin(tt * 61) * jolt; camera.position.y += Math.sin(tt * 47 + 1) * jolt * 0.7; jolt *= Math.exp(-dt * 7); } }
    renderFrame(); drawGuide(now);
  };
  requestAnimationFrame(frame);
  // The startup watchdog may have shown its retry cover while a slow load
  // was still in progress. Successful boot retires that cover and its button.
  $('fail')?.remove();
  const left = AUTOPLAY || Q.get('online') ? null : await seatLeft();
  window.__rtsBooted = true; setTimeout(syncBack, 1500);
  if (left) { $('ident')?.remove(); onStage = true; sayStoreOff(); try { sitAgain(left); return; } catch (e) { console.error(e); netLeave(); dropSeat(); } } // straight back to the board
  runIdent(() => { onStage = true; sayStoreOff(); if (AUTOPLAY) { newGame('ai', true); return; } AU.startMusic(); showScreen('title'); if (Q.get('online')) netJoin(Q.get('online')); if (PENDING_ROOM && ONLINE_API) openOnline(); });
}
boot();
initSquads({ get G() { return G; }, get MAP() { return MAP; }, walkable: (x, y) => walkable(x, y), sideOf: (x, y) => sideOf(x, y), CFG });
initMind({ get G() { return G; }, W, H, AUTOPLAY, dist, clamp, riverX: (y) => riverX(MAP, y), sideOf: (x, y) => sideOf(x, y), canPlace: (tm, x, y) => canPlace(tm, x, y), placePoint: (...a) => placePoint(...a), oppSays: (l) => oppSays(l) });
window.__rts = { chargeKing, NET, captureFx, ui: { go, showScreen, renderRoster, renderScen, openOpts, openSetup, openMaps, openRules, openOnline, showReveal }, get ACC() { return ACC; }, netStart, netPeer, endGame: (...a) => endGame(...a), netHostInput, netApply, netHostTick, beginHold, moveHold, endHold, get ME() { return ME; }, netJoin, keepSeat, seatLeft, sitAgain, step: (dt) => update(dt), get TURN() { return TURN; }, get SNAPS() { return SNAPS; }, playTurn: (T) => playTurn(T), OPPONENTS, grad: () => showGraduation(toSolo), onBack: () => onBack(), scr: (x, y) => scr(x, y), newGame: (...a) => newGame(...a), placeWhy: (...a) => placeWhy(...a), pressAt: (...a) => pressAt(...a), moveAt: (...a) => moveAt(...a), releaseAt: (...a) => releaseAt(...a), scenarioAPI: () => scenarioAPI(), PILOT, LEVELS, STYLES, placeLine, placePoint, lineAnchors, startScenario, SCENARIOS, get G() { return G; }, get MAP() { return MAP; }, get world() { return world; }, scene, CFG, canPlace, camera, PERF, AU, endCmd, beginCmd, chargeOrder, renderer, toX, toZ, groundY, sideOf, TEAMS, heightAt: (x, y) => heightAt(MAP, x, y), riverX: (y) => riverX(MAP, y) };
