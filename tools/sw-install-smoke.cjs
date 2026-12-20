// A new service worker must not fill its new cache with fresh-but-old HTTP
// cache entries. Use the real worker with a tiny same-origin asset fixture.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
async function swInstall(browser) {
  const code = fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf8');
  let version = 1, disconnected = false;
  const files = ['/src/account.js', '/src/main.js', '/assets/icon/icon-192.png'];
  const server = http.createServer((req, res) => {
    if (disconnected) { req.socket.destroy(); return; }
    const url = new URL(req.url, 'http://localhost').pathname;
    if (url === '/sw.js') { res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' }); res.end(code.replace(/const CACHE = '[^']+'/, `const CACHE = 'sudam-v${900 + version}'`)); return; }
    const mutable = files.includes(url), etag = '"' + (mutable ? version : 0) + '"';
    const headers = { 'Cache-Control': 'public, max-age=3600', ETag: etag, 'Content-Type': url === '/' ? 'text/html' : 'text/plain' };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return; }
    res.writeHead(200, headers); res.end(url === '/' ? '<!doctype html><title>Cache fixture</title>' : mutable ? `asset version ${version}` : 'fixture');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const page = await browser.newPage();
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    // CacheStorage is origin-wide, not service-worker-scope-wide. Another
    // game on the same host must retain its offline data through activation.
    await page.evaluate(async () => {
      const other = await caches.open('other-game-v1');
      await other.put('/other-game-save', new Response('other game asset'));
      await other.put('/src/account.js', new Response('foreign stale copy'));
      await navigator.serviceWorker.register('/sw.js');
    });
    const snapshot = async (v) => {
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline) {
        const got = await page.evaluate(async ({ v, files }) => {
          const keys = (await caches.keys()).filter(k => k.startsWith('sudam-v'));
          if (!navigator.serviceWorker.controller || keys.length !== 1 || keys[0] !== v) return null;
          const c = await caches.open(v), hits = await Promise.all(files.map(file => c.match(file)));
          if (hits.some(r => !r)) return null;
          return Promise.all(hits.map(r => r.text()));
        }, { v, files });
        if (got) return got;
        await new Promise(resolve => setTimeout(resolve, 50)); // poll actual installation, not a guessed delay
      }
      throw Error('service worker installation did not finish: ' + v);
    };
    assert.deepEqual(await snapshot('sudam-v901'), files.map(() => 'asset version 1'));
    version = 2;
    await page.evaluate(async () => { const reg = await navigator.serviceWorker.getRegistration(); await reg.update(); });
    assert.deepEqual(await snapshot('sudam-v902'), files.map(() => 'asset version 2'), 'a new service worker cache retained old HTTP-cache assets');
    const foreign = await page.evaluate(async () => { const r = await caches.match('/other-game-save', { cacheName: 'other-game-v1' }); return r && r.text(); });
    assert.equal(foreign, 'other game asset', 'Sudam activation must preserve other apps’ caches');
    disconnected = true;
    await page.context().setOffline(true);
    const offline = await page.evaluate(async files => Promise.all(files.map(async file => (await fetch(file + '?offline-check')).text())), files);
    assert.deepEqual(offline, files.map(() => 'asset version 2'), 'offline requests did not use the new release');
    console.log('service worker: new code and assets available offline; unrelated caches preserved and isolated');
  } finally { await page.close(); await new Promise(resolve => server.close(resolve)); }
}
module.exports = swInstall;
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => { const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); try { await swInstall(browser); } finally { await browser.close(); } })().catch(e => { console.error(e); process.exitCode = 1; });
}
