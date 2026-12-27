// The service worker's saving of answers, run outside a browser: only whole answers are kept, and a copy that cannot be
// saved never costs the player the answer itself. Run by selftest.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const on = {}, puts = [], late = []; let full = false, status = 200;
const res = () => ({ status, ok: status >= 200 && status < 300, clone() { return this; } });
const cache = { put: async (r, x) => { if (x.status === 206) throw new TypeError('partial'); if (full) throw new Error('QuotaExceededError'); puts.push(r.url); }, addAll: async () => {} };
const stray = []; process.on('unhandledRejection', (e) => stray.push(String(e)));
vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), { self: { addEventListener: (k, f) => { on[k] = f; }, clients: {} }, caches: { open: async () => cache, match: async () => undefined, keys: async () => [] }, fetch: async () => res(), location: { origin: 'https://x' }, URL, Request: class {}, Promise });
const get = async (url) => { let out; on.fetch({ request: { url: 'https://x/' + url, method: 'GET' }, respondWith: (p) => { out = p; }, waitUntil: (p) => late.push(p) }); const r = await out; await Promise.all(late); return r.status; };
for (const url of ['src/main.js', 'assets/music/music-calm.mp3']) {
  puts.length = 0; status = 200; full = false; assert.equal(await get(url), 200); assert.equal(puts.length, 1, url + ' is not kept');
  status = 206; assert.equal(await get(url), 206); status = 404; assert.equal(await get(url), 404); status = 200; full = true; assert.equal(await get(url), 200); assert.equal(puts.length, 1);
}
await new Promise((r) => setTimeout(r, 10)); assert.deepEqual(stray, []); console.log('service worker: whole answers kept, a failed copy costs nothing');
