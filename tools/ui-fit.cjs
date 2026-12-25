// Layout checker: opens every screen in every language at several landscape
// sizes and reports what a player would see as broken.
// Serve the checkout on port 8231, then: node tools/ui-fit.cjs [--json]
// Findings, per screen, language and size:
//   clip     text cut off inside its box (overflow hidden or ellipsis)
//   out      a control that sticks out of the window (outside a scrolling list)
//   overlap  two controls drawn over each other
//   tiny     text smaller than 10 CSS px
//   scroll   a result that has to be scrolled to be read whole
//   target   a control whose touch area is under 44 x 44 CSS px
// Exit status is 1 when anything is found.
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
const LANGS = (process.env.FIT_LANGS || 'ko,en,ja,zh').split(',');
const SIZES = process.env.FIT_SIZES ? process.env.FIT_SIZES.split(',').map((s) => s.split('x').map(Number)) : [[667, 375], [844, 390], [915, 412], [1024, 768], [1366, 768]];

// each entry opens one screen state through the game's own functions
const STATES = [
  ['title', () => {}],
  ['roster', (u) => { u.renderRoster(); u.go('roster'); }],
  ['scen', (u) => { u.renderScen(); u.go('scen'); }],
  ['brief', (u) => { u.openBrief(1); }],
  ['setup-ai', (u, r) => { u.openSetup('ai', r.OPPONENTS[1]); }],
  ['setup-2p', (u) => { u.openSetup('2p'); }],
  ['maps', (u) => { u.openMaps(); }],
  ['rules', (u) => { u.openRules(0); }],
  ['opts', (u) => { u.openOpts(); }],
  ['online', (u) => { u.openOnline(); }],
  ['game', (u, r) => { r.newGame('ai', false, { opp: r.OPPONENTS[0] }); }],
  ['pause', (u, r) => { r.newGame('ai', false, { opp: r.OPPONENTS[0] }); u.showScreen('pause'); }],
  ['over', (u, r) => { r.newGame('ai', false, { opp: r.OPPONENTS[0] }); r.endGame(1, 'score'); u.showScreen('over'); }],
  // the fullest results: a first win with stars and the way on, and a lost king with its reason and a turning point
  ['over-win', (u, r) => { localStorage.setItem('sudam.opp', '{}'); r.newGame('ai', false, { opp: r.OPPONENTS[0] }); r.endGame(0, 'king'); u.showScreen('over'); }],
  ['over-lost', (u, r) => { r.newGame('ai', false, { opp: r.OPPONENTS[1] }); for (let i = 0; i < 30 * 70 && !r.G.over; i++) r.step(1 / 30); if (!r.G.over) r.endGame(1, 'king'); u.showScreen('over'); }],
  ['picture', (u) => { u.go('picture'); }],
  // a mission of 익히기 (a third button), then the right-hand seat of an online game (its panel, beside the buttons, is marked)
  ['mission', (u, r) => { r.startScenario(r.SCENARIOS.findIndex((s) => s.mission), true); /* newGame */ }],
  ['seat-right', (u, r) => { r.netStart('guest', 77); if (r.ME !== 1 || r.G.over || r.G.scen) throw Error('not the right-hand seat'); }],
];

function measure() {
  const W = innerWidth, H = innerHeight, out = [];
  const visible = (el) => { if (el.closest('.hidden,[hidden]')) return false; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const name = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.classList.length ? '.' + [...el.classList].join('.') : '')) + (el.textContent.trim() ? ' "' + el.textContent.trim().replace(/\s+/g, ' ').slice(0, 24) + '"' : '');
  const scrolls = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const cs = getComputedStyle(p); if (/(auto|scroll)/.test(cs.overflowX + cs.overflowY) && (p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1)) return p; } return null; };
  const controls = [...document.querySelectorAll('button, [role=button], a[href], .card, .chip, input, select')].filter((el) => visible(el) && !el.disabled && getComputedStyle(el).pointerEvents !== 'none');
  // text cut off
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || el.closest('svg, canvas, #rotate')) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const cs = getComputedStyle(el);
    if (parseFloat(cs.fontSize) < 10) out.push(['tiny', name(el), cs.fontSize]);
    const hides = /(hidden|clip)/.test(cs.overflowX + cs.overflowY) || cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none';
    if (hides && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2)) out.push(['clip', name(el), el.scrollWidth + 'x' + el.scrollHeight + ' in ' + el.clientWidth + 'x' + el.clientHeight]);
  }
  // a title or a caption pushed past the edge of the window (the game's own name was, once, on the most common phone size)
  for (const el of document.querySelectorAll('h1, h2, h3, .tagline, .tfoot, .side, #timer')) {
    if (!visible(el) || scrolls(el)) continue; const r = el.getBoundingClientRect();
    if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) out.push(['out', name(el), [r.left, r.top, r.right, r.bottom].map(Math.round).join(',')]);
  }
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    if (!scrolls(el) && (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1)) out.push(['out', name(el), [r.left, r.top, r.right, r.bottom].map(Math.round).join(',')]);
    // touch area: every probe 21px from the centre must land on the control
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const probes = [[cx - 21, cy], [cx + 21, cy], [cx, cy - 21], [cx, cy + 21]];
    const mine = (x, y) => { const h = document.elementFromPoint(x, y); return h && (h === el || el.contains(h)); };
    if (!mine(cx, cy)) continue; // under a screen drawn over it, so not a control right now
    if (getComputedStyle(el).display === 'inline' && el.parentElement.textContent.trim() !== el.textContent.trim()) continue; // a link inside a sentence
    // a probe past the edge of the list the control scrolls in is not a miss: scrolling brings it in
    const box = scrolls(el)?.getBoundingClientRect();
    const inView = ([x, y]) => x >= 0 && y >= 0 && x < W && y < H && (!box || (x >= box.left && x < box.right && y >= box.top && y < box.bottom));
    const miss = probes.find((p) => inView(p) && !mine(...p));
    if (miss && !el.matches('input[type=text], input[type=email], input:not([type]), select')) { const h = document.elementFromPoint(...miss); out.push(['target', name(el), Math.round(r.width) + 'x' + Math.round(r.height) + (h ? ' (' + Math.round(miss[0] - cx) + ',' + Math.round(miss[1] - cy) + ' is ' + name(h).slice(0, 40) + ')' : '')]); }
  }
  { const p = document.querySelector('#over:not(.hidden) .panel'); if (p && p.scrollHeight > p.clientHeight + 1) out.push(['scroll', '#over', p.scrollHeight + ' in ' + p.clientHeight]); }
  // the score panels are read, not pressed, but a button over one hides a name or a count
  for (const id of ['sideL', 'sideR', 'timer']) {
    const s = document.getElementById(id); if (!s || !visible(s)) continue; const p = s.getBoundingClientRect();
    for (const el of controls) { if (el.closest('.screen')) continue; const q = el.getBoundingClientRect(), w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top); if (w > 1 && h > 1) out.push(['overlap', '#' + id + ' / ' + name(el), Math.round(w) + 'x' + Math.round(h)]); }
  }
  const boxes = (el) => (getComputedStyle(el).display === 'inline' ? [...el.getClientRects()] : [el.getBoundingClientRect()]);
  for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) {
    const a = controls[i], b = controls[j]; if (a.contains(b) || b.contains(a)) continue;
    let worst = null;
    for (const p of boxes(a)) for (const q of boxes(b)) {
      const w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (w > 2 && h > 2) worst = Math.round(w) + 'x' + Math.round(h);
    }
    if (worst) out.push(['overlap', name(a) + ' / ' + name(b), worst]);
  }
  return out;
}

(async () => {
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const found = [];
  const one = async (lang, w, h) => {
    const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: w < 1000, isMobile: w < 1000, locale: lang });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.dismiss());
    await page.addInitScript(() => {
      if (sessionStorage.getItem('fit.seeded')) return; sessionStorage.setItem('fit.seeded', '1');
      localStorage.clear();
      localStorage.setItem('sudam.scen', JSON.stringify({ 'first-game': 2, 'move': 1 }));
      localStorage.setItem('sudam.opp', JSON.stringify({ dongi: { w: 1, l: 0, s: 2 }, dolsoe: { w: 0, l: 1, s: 0 } }));
      localStorage.setItem('sudam.learn', JSON.stringify({ done: true }));
    });
    const load = async () => {
      await page.goto(BASE + '?notitle&nosw&noscene&norender&lang=' + lang + '&seed=7', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__rtsBooted && window.__rts && window.__rts.ui);
    };
    await load();
    for (const [st, open] of STATES) {
      const match = /newGame/.test(String(open));
      if (match) await load();
      try { await page.evaluate(`(${open})(window.__rts.ui, window.__rts)`); } catch (e) { found.push({ lang, size: w + 'x' + h, screen: st, kind: 'open', what: e.message.split('\n')[0] }); continue; }
      await page.waitForTimeout(350);
      for (const [kind, what, detail] of await page.evaluate(measure)) found.push({ lang, size: w + 'x' + h, screen: st, kind, what, detail });
    }
    for (const e of errors) found.push({ lang, size: w + 'x' + h, screen: '-', kind: 'error', what: e });
    await page.close();
  };
  const jobs = LANGS.flatMap((lang) => SIZES.map(([w, h]) => [lang, w, h]));
  const run = async () => { for (let j; (j = jobs.shift());) await one(...j); };
  await Promise.all([run(), run()]);
  await browser.close();
  if (process.argv.includes('--json')) { console.log(JSON.stringify(found, null, 1)); }
  else {
    // one line per distinct problem, with where it shows up
    const g = new Map();
    for (const f of found) { const k = f.kind + ' | ' + f.screen + ' | ' + f.what; if (!g.has(k)) g.set(k, { f, at: new Set() }); g.get(k).at.add(f.lang + '@' + f.size); }
    for (const [k, { f, at }] of [...g].sort()) console.log(k, '|', f.detail || '', '|', at.size > 6 ? at.size + ' cases' : [...at].join(' '));
    console.log(found.length ? `ui-fit: ${g.size} distinct problems` : 'ui-fit: ok');
  }
  process.exit(found.length ? 1 : 0);
})();
