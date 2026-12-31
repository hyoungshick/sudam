// Real browser storage and navigation: a partial account replacement is not
// an uploadable state, and a reload can complete it without leaking progress.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
module.exports = async function syncCheckpoint(browser) {
  const page = await browser.newPage(), fixture = new URL('sync-checkpoint-fixture', BASE).href;
  try {
    await page.route(fixture, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>sync checkpoint</title>' }));
    await page.goto(fixture);
    const run = (id, first, deny) => page.evaluate(async ({ id, first, deny }) => {
      const { makeSync, SYNCED } = await import('./src/progress.js');
      const K = 'sudam.opp', KEY = 'sudam.sync';
      const data = w => Object.fromEntries(SYNCED.map(k => [k, k === K && w ? { dongi: { w, l: 0, s: 1 } } : {}]));
      const read = (k, def) => JSON.parse(sessionStorage.getItem(k) || JSON.stringify(def));
      if (first) {
        localStorage.setItem(KEY, JSON.stringify({ id: 1, g: 7, v: 1, base: data(5), held: {} }));
        localStorage.setItem(K, JSON.stringify(data(6)[K]));
        sessionStorage.setItem('server', JSON.stringify({ 1: { g: 7, v: 1, data: data(5) }, 2: { g: 8, v: 1, data: data(3) } }));
      }
      const server = read('server'), calls = read('calls', 0);
      let n = calls;
      const acc = { player: { id, progress: true },
        progress(v, g) { n++; const r = server[id]; return { status: 200, g: r.g, v: r.v, ...(g === r.g && v === r.v ? {} : { data: r.data }) }; },
        saveProgress(b) { n++; const r = server[id]; if (b.g !== r.g || b.v !== r.v) return { status: 200, ...r }; r.v++; r.data = b.data; return { status: 200, g: r.g, v: r.v, took: true }; }
      };
      const put = Storage.prototype.setItem;
      if (deny) Storage.prototype.setItem = function (k, v) { if (this === localStorage && k === K) throw new DOMException('quota', 'QuotaExceededError'); return put.call(this, k, v); };
      const sync = makeSync(acc, { settle: 0, wait: 60000 });
      try { await sync.now(); }
      finally { sync.end(); Storage.prototype.setItem = put; }
      sessionStorage.setItem('server', JSON.stringify(server));
      sessionStorage.setItem('calls', JSON.stringify(n));
      return { calls: n - calls, local: JSON.parse(localStorage.getItem(K) || '{}').dongi?.w || 0,
        remote: [1, 2].map(i => server[i].data[K]?.dongi?.w || 0) };
    }, { id, first, deny });
    const blocked = await run(2, true, true);
    assert.deepEqual(blocked, { calls: 0, local: 6, remote: [5, 3] });
    await page.reload();
    const recovered = await run(2, false, false);
    assert.deepEqual([recovered.local, recovered.remote], [3, [5, 3]]);
    await page.reload();
    const back = await run(1, false, false);
    assert.deepEqual([back.local, back.remote], [6, [6, 3]]);
    console.log('sync checkpoint: quota failure, reload, account isolation ok');
  } finally { await page.close(); }
};
