// Regression for concurrent PRs using the same CACHE: compare the exact base
// checkout with this checkout, deploy both at the same origin, then go offline.
// NODE_PATH=... CHROMIUM_PATH=... node tools/sw-upgrade-smoke.cjs <main-checkout>
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
async function swUpgrade(browser, base) {
  assert.ok(base, 'pass a fresh main checkout');
  const roots = [path.resolve(base), path.resolve(__dirname, '..')];
  const version = root => Number(fs.readFileSync(path.join(root, 'sw.js'), 'utf8').match(/const CACHE = 'sudam-v(\d+)'/)[1]);
  const [before, after] = roots.map(version);
  assert.equal(after, before + 1, 'changed release must increment latest main CACHE');
  const files = ['/src/main.js', '/src/account.js', '/src/map.js'];
  let index = 0;
  const read = (i, url) => fs.readFileSync(path.join(roots[i], url === '/' ? 'index.html' : url.slice(1)));
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost').pathname;
    try {
      const b = url === '/fixture.html' ? Buffer.from('<!doctype html><title>SW upgrade</title>') : read(index, url);
      const etag = '"' + sha(b) + '"';
      const type = url.endsWith('.js') ? 'text/javascript' : url.endsWith('.html') || url === '/' ? 'text/html' : 'application/octet-stream';
      const headers = { ETag: etag, 'Content-Type': type, 'Cache-Control': url === '/sw.js' ? 'no-cache' : 'public, max-age=3600' };
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); }
      else { res.writeHead(200, headers); res.end(b); }
    } catch (e) { res.writeHead(404); res.end(String(e)); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let page;
  try {
    page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port + '/fixture.html');
    await page.evaluate(async () => {
      await (await caches.open('foreign-game')).put('/src/main.js', new Response('foreign'));
      await navigator.serviceWorker.register('/sw.js');
    });
    async function check(v, i) {
      const cache = 'sudam-v' + v;
      const deadline = Date.now() + 60000;
      let data;
      while (Date.now() < deadline) {
        data = await page.evaluate(async ({cache, files}) => {
          const keys = (await caches.keys()).filter(k => k.startsWith('sudam-v'));
          if (!navigator.serviceWorker.controller || keys.length !== 1 || keys[0] !== cache) return null;
          const c = await caches.open(cache);
          const hits = await Promise.all(files.map(f => c.match(location.origin + f)));
          if (hits.some(r => !r)) return null;
          return {count: (await c.keys()).length, contents: await Promise.all(hits.map(async r => Array.from(new Uint8Array(await r.arrayBuffer()))))};
        }, {cache, files});
        if (data) break;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      assert.ok(data, 'installation did not complete: ' + cache);
      assert.deepEqual(data.contents.map(b => sha(Buffer.from(b))), files.map(f => sha(read(i, f))));
      console.log(cache + ': ' + data.count + ' entries, exact source hashes');
    }
    await check(before, 0);
    index = 1;
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await check(after, 1);
    assert.ok(await page.evaluate(async () => (await caches.keys()).includes('foreign-game')));
    await page.context().setOffline(true);
    const data = await page.evaluate(async fs => Promise.all(fs.map(async f => Array.from(new Uint8Array(await (await fetch(f + '?offline')).arrayBuffer())))), files);
    assert.deepEqual(data.map(b => sha(Buffer.from(b))), files.map(f => sha(read(1, f))));
    console.log('offline updated sources and foreign cache preserved');
  } finally {
    if (page) await page.close();
    await new Promise(resolve => server.close(resolve));
  }
}
module.exports = swUpgrade;
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => {
    const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
    try { await swUpgrade(browser, process.argv[2]); } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
