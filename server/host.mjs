// A headless host for the game: lets src/main.js (rules, AI, everything) run in Node with no screen, no sound and no page.
// The server's match rooms and the balance tools use it, so online games run on exactly the rules of the game itself.
// Everything the page would provide is replaced by an object that accepts any call and does nothing.
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PIXELS = new Uint8ClampedArray(4 * 1024 * 1024);
function absorber(name = 'x') {
  const f = function () {};
  const p = new Proxy(f, {
    get(_, k) {
      if (k === Symbol.toPrimitive) return (hint) => (hint === 'string' ? '' : 0);
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then' || k === 'toJSON') return undefined;
      if (k === 'length' || k === 'width' || k === 'height' || k === 'size') return 0;
      if (k === 'data') return PIXELS; // image data asked for by the texture painters: one shared scratch buffer
      if (k === 'style' || k === 'classList' || k === 'dataset' || k === 'uniforms') return p;
      return p;
    },
    set() { return true; }, apply() { return p; }, construct() { return p; }, has() { return false; },
    deleteProperty() { return true; }, ownKeys() { return []; }, getOwnPropertyDescriptor() { return undefined; },
  });
  return p;
}

class Storage { constructor() { this.m = new Map(); } getItem(k) { return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v) { this.m.set(k, String(v)); } removeItem(k) { this.m.delete(k); } }

let installed = false;
export function installHost(query = '') {
  if (installed) return; installed = true;
  const A = absorber();
  const g = globalThis;
  const elements = new Map();
  const document = {
    getElementById: (id) => { if (!elements.has(id)) elements.set(id, absorber(id)); return elements.get(id); },
    createElement: () => absorber(), createElementNS: () => absorber(), querySelector: () => absorber(), querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {}, body: absorber(), documentElement: absorber(), head: absorber(),
    fonts: { load: async () => [], ready: Promise.resolve() }, hidden: false, visibilityState: 'visible',
  };
  const frames = [];
  Object.assign(g, {
    document, innerWidth: 844, innerHeight: 390, devicePixelRatio: 1,
    location: { search: query, href: 'http://localhost/' + query, hash: '', origin: 'http://localhost', reload() {} },
    localStorage: new Storage(), sessionStorage: new Storage(),
    requestAnimationFrame: (f) => { frames.push(f); return frames.length; }, cancelAnimationFrame() {},
    addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    Image: function () { return absorber(); }, AudioContext: undefined, webkitAudioContext: undefined,
    history: { pushState() {}, replaceState() {}, back() {} }, screen: { orientation: absorber() },
    getComputedStyle: () => absorber(), alert() {}, __HEADLESS: { renderer: A, frames },
  });
  try { Object.defineProperty(g, 'navigator', { value: { userAgent: 'node', language: 'ko', maxTouchPoints: 0, vibrate() {}, serviceWorker: undefined, userAgentData: undefined }, configurable: true }); } catch (_) { /* older Node */ }
  g.window = g; g.self = g;
  // files instead of the network
  g.fetch = async (url) => {
    try {
      const rel = String(url).replace(/^\.\//, '').split('?')[0];
      const buf = await readFile(path.join(ROOT, decodeURIComponent(rel)));
      return { ok: true, status: 200, json: async () => JSON.parse(buf.toString('utf8')), text: async () => buf.toString('utf8'), arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
    } catch (_) { return { ok: false, status: 404, json: async () => { throw new Error('404'); }, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0) }; }
  };
  // 'three' is an import-map name in the page
  const three = pathToFileURL(path.join(ROOT, 'vendor/three.module.js')).href;
  // 'three' is an import-map name in the page; and the game's own modules (mind.js and the rest) are loaded again for each
  // world too, so two games in one process share nothing (src/main.js?world=N passes its mark on to what it imports)
  register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) {
    if (s === 'three') return { url: ${JSON.stringify(three)}, shortCircuit: true };
    const r = await n(s, c), m = c.parentURL && /[?]world=[0-9]+/.exec(c.parentURL);
    return m && s.startsWith('.') && r.url.startsWith('file:') && !r.url.includes('?') ? { ...r, url: r.url + m[0] } : r;
  }`));
}

// one game world per call: the module is loaded again under a new address, so each has its own state
let seq = 0;
export async function loadGame(query = '?notitle&nosw&norender&noscene') {
  installHost(query);
  location.search = query;
  delete globalThis.__rts; globalThis.__rtsBooted = false;
  await import(pathToFileURL(path.join(ROOT, 'src/main.js')).href + '?world=' + (++seq));
  for (let i = 0; i < 400 && !globalThis.__rtsBooted; i++) await new Promise((r) => setTimeout(r, 10));
  if (!globalThis.__rtsBooted) throw new Error('the game did not start');
  return globalThis.__rts;
}
