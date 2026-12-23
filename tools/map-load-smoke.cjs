// Map data can be incomplete after an interrupted load or an older editor draft.
// A bad map must not prevent startup, setup or a lesson from starting.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
const map = id => JSON.parse(fs.readFileSync(path.join(__dirname, '../maps/', id + '.json'), 'utf8'));
const river = map('river-bend'), index = map('index'), lesson = map('lesson');
const bad = { ...river, home: [{ x: 200, y: 400 }] };
const cases = [
  { name: 'catalog-not-array', catalog: {}, want: 'generated' },
  { name: 'catalog-bad-entry', catalog: [null, { id:'river-bend', name: null }, index[1]], want: index[1].id },
  { name: 'bad-selected-map', files: { 'river-bend': bad }, want: index[1].id },
  { name: 'bad-lesson-map', files: { lesson: { ...lesson, mountains: [null] } }, want: 'lesson-seed', start: 'lesson' },
  { name: 'bad-rival-map', files: { 'cloud-peaks': { ...river, streams: [{ w: 10, pts: [null, [1, 2]] }] } }, want: 'river-bend', start: 'rival' },
  { name: 'bad-draft', draft: bad, want: 'generated' },
  { name: 'unplayable-draft', draft: { ...river, home: [{x:-10,y:400},river.home[1]] }, want: 'generated' },
  { name: 'oversized-forest-draft', draft: { ...river, forests: [[{ x: -3500, y: 400, r: 3000 }]] }, want: 'generated' },
  { name: 'valid-draft', draft: river, want: 'draft' },
  { name: 'normal-catalog', want: 'river-bend' }
];
// Numeric values can be finite in JavaScript yet explode Float32 terrain
// heights or make the forest renderer allocate billions of sprites. Check
// the admission rule directly so a red test cannot hang a renderer.
async function validateNumerics(seed = 213) {
  const { isMapSpec, playableMapSpec, W, H } = await import('../src/map.js');
  const bad = [
    ['forest-radius', { ...river, forests: [[{ x: -1e12, y: 400, r: 1e10 }]] }],
    ['mountain-peak', { ...river, mountains: [[{ x: 500, y: 350, r: 30, peak: 1e100 }]] }],
    ['stream-width', { ...river, streams: [{ w: 1e100, pts: [[200, 300], [220, 320]] }] }],
    ['terrain-position', { ...river, stones: [[{ x: 1e100, y: 400, r: 30 }]] }],
    ['river-frequency', { ...river, rk: 1e100 }],
    ['crossing', { ...river, bridges: [1e100, river.bridges[1]] }]
  ];
  const cases = bad.map(([name, spec]) => ({ name, ok: !isMapSpec(spec) && !playableMapSpec(spec) }));
  // Preserve the editor's legitimate empty fields and modest off-board strokes.
  const experimental = { ...river, forests: [[{ x: -20, y: H / 2, r: 70 }]], stones: [], mountains: [] };
  cases.push({ name: 'editor-experimental', ok: isMapSpec(experimental) });
  const span = Math.hypot(W, H);
  for (const r of [span - 1, span, span + 1]) {
    const spec = { ...experimental, forests: [[{ x: 300, y: 400, r }]] };
    cases.push({ name: 'radius-boundary-' + r, ok: isMapSpec(spec) === (r <= span) });
  }
  for (const name of fs.readdirSync(path.join(__dirname, '../maps/')).filter(n => n.endsWith('.json') && n !== 'index.json')) {
    const spec = map(name.replace(/\.json$/, ''));
    cases.push({ name, ok: isMapSpec(spec) && playableMapSpec(spec) });
  }
  console.log('map numeric seed ' + seed + ': ' + JSON.stringify(cases));
  assert.ok(cases.every(c => c.ok), 'map numeric bounds or valid map compatibility');
}
async function mapLoad(browser, seed = 211) {
  await validateNumerics();
  const failures = [];
  for (const c of cases) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 650 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
      await page.addInitScript(({ draft, seed }) => {
        Date.now = () => 1800000000000 + seed;
        localStorage.setItem('sudam.map', 'river-bend');
        localStorage.setItem('sudam.scen', '{"first-game":1}');
        if (draft) localStorage.setItem('sudam.mapdraft', JSON.stringify(draft));
      }, { draft: c.draft, seed });
      await page.route('**/maps/*.json', async route => {
        const id = new URL(route.request().url()).pathname.split('/').pop().replace('.json','');
        if (id === 'index' && c.catalog) return route.fulfill({ json:c.catalog });
        if (c.files?.[id]) return route.fulfill({ json:c.files[id] });
        return route.continue();
      });
      await page.goto(BASE + '?notitle&nosw&noscene&lang=ko' + (c.draft ? '&map=draft' : ''), {waitUntil:'domcontentloaded'});
      // The success and error events are both completion conditions. A broken
      // boot must fail on the exception, not use a long locator timeout.
      await Promise.race([
        page.waitForFunction(() => window.__rtsBooted && !document.querySelector('#title').classList.contains('hidden'), null, {timeout:15000}),
        page.waitForEvent('pageerror', {timeout:15000}).then(e => { throw e; })
      ]);
      const actual = await page.evaluate(({ start }) => {
        const r = window.__rts;
        if (start === 'lesson') r.startScenario(0, true);
        else if (start === 'rival') r.ui.openSetup('ai', r.OPPONENTS.find(o=>o.hidden));
        return { key:r.MAP.key, name:r.MAP.spec.name, home:r.MAP.home.length, problems:r.MAP.problems || [], screen:!document.querySelector('#setup').classList.contains('hidden'), draft:localStorage.getItem('sudam.mapdraft'), selected:localStorage.getItem('sudam.map'), progress:localStorage.getItem('sudam.scen') };
      }, {start:c.start});
      const good = c.want === 'generated' ? actual.key.startsWith('seed:') :
        c.want === 'lesson-seed' ? actual.key.startsWith('scen:') :
        c.want === 'draft' ? actual.name === river.name && actual.key.startsWith('spec:') :
        actual.key.startsWith('spec:' + c.want + ':');
      assert.ok(good, JSON.stringify({ want:c.want, key:actual.key, problems:actual.problems, home:actual.home }));
      assert.equal(actual.home, 2);
      assert.deepEqual(actual.problems, []);
      assert.equal(actual.selected,'river-bend');
      assert.equal(actual.progress,'{"first-game":1}');
      if(c.draft) assert.equal(actual.draft,JSON.stringify(c.draft),'draft must not be overwritten by fallback');
      if(c.start === 'rival') assert.equal(actual.screen,true);
      assert.deepEqual(errors,[]);
      console.log('map load', seed, c.name, 'ok');
    } catch(e) { failures.push({ seed, name:c.name, message:e.message, errors }); console.log('map load', seed, c.name, 'FAIL', e.message); }
    finally { await page.close(); }
  }
  assert.deepEqual(failures, [], 'map load regression');
}
module.exports = mapLoad;
module.exports.validateNumerics = validateNumerics;
if (require.main === module) {
  const {chromium}=require('playwright-core');
  (async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});try{await mapLoad(b,+(process.argv[2]||211));}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
}
