// Relay's recorded outcome is authoritative on a late rejoin. A stale
// board must not be presented as the final score or reported back.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
async function recordedResult(browser) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  const errors = [], sockets = [], messages = [], cases = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.routeWebSocket('**/recorded-relay/?**', ws => {
      sockets.push(ws);
      ws.onMessage(m => { if (typeof m === 'string') messages.push(JSON.parse(m)); });
    });
    await page.goto(BASE + '?notitle&nosw&noscene&seed=103&relay=' + encodeURIComponent('ws://127.0.0.1:8231/recorded-relay'));
    await page.waitForFunction(() => window.__rtsBooted);
    async function socket(seat) {
      const n = sockets.length;
      await page.evaluate(seat => window.__rts.netJoin('ABC123', seat), seat);
      const deadline = performance.now() + 8000;
      while (sockets.length === n) {
        if (performance.now() > deadline) throw Error('relay socket not opened');
        await new Promise(r => setTimeout(r, 10));
      }
      return sockets[n];
    }
    for (const [role, result, winner, how] of [
      ['host','a',0,'recorded'], ['host','b',1,'recorded'],
      ['guest','a',0,'recorded'], ['guest','b',1,'recorded'],
      ['guest','draw',-1,'recorded'], ['guest','void',-1,'recordedVoid'],
      ['guest','disputed',-1,'recordedVoid'], ['guest',null,-1,'cut'],
      ['guest','a',1,'king'], // final board already accepted; retain local result
    ]) {
      const live = await socket(null);
      live.send(JSON.stringify({s:'ready', role, seed:103 + cases.length, kind:'friend'}));
      await page.waitForFunction(seed => window.__rts.NET.match === seed, 103 + cases.length);
      if (how === 'king') {
        await page.evaluate(() => window.__rts.endGame(1,'king'));
        const deadline = performance.now() + 8000;
        while (!messages.some(m=>m.s==='over' && m.how==='king')) {
          if (performance.now() > deadline) throw Error('local report did not arrive');
          await new Promise(r=>setTimeout(r,10));
        }
      }
      const before = messages.length;
      const back = await socket('seat');
      back.send(JSON.stringify({s:'over', result}));
      await page.waitForFunction(() => window.__rts.NET.state === 'left');
      const actual = await page.evaluate(() => {
        const { G, NET, netHostTick } = window.__rts;
        if (NET.role === 'host') netHostTick(1);
        return { winner:G.over?.winner, how:G.over?.how, table:document.getElementById('rTable').style.display !== 'none', rematch:!document.getElementById('rAgain').disabled };
      });
      // Inspect the ordered message stream after this client task's sends.
      await page.evaluate(() => window.__rts.NET.link.send({s:'fixtureMarker'}));
      const until = Date.now() + 8000;
      while (!messages.slice(before).some(m=>m.s==='fixtureMarker')) {
        if (Date.now() > until) throw Error('missing ordered marker');
        await new Promise(r=>setTimeout(r,10));
      }
      const reports = messages.slice(before).filter(m=>m.s==='over').length;
      const table = how === 'cut' || how === 'king';
      cases.push({role,result,actual,reports,ok:actual.winner===winner && actual.how===how && actual.table===table && !actual.rematch && reports===0});
      live.close(); back.close();
    }
    console.log('recorded result seed 103:',JSON.stringify(cases));
    assert.deepEqual(errors,[]);
    assert.ok(cases.every(c=>c.ok));
  } finally { await page.close(); }
}
module.exports = recordedResult;
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async () => { const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH, args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
    try { await recordedResult(browser); } finally { await browser.close(); }
  })().catch(e => { console.error(e); process.exitCode=1; });
}
