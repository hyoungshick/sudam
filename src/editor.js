// SUDAM map editor (internal). Paints terrain blobs, moves kings and crossings, shapes the river,
// and saves the same JSON spec the game loads with ?map=<name> (from maps/) or ?map=draft (from this editor).
import { W, H, CELL, GW, GH, T, CFG, riverX, genMap, buildMap, mapSpec, isMapSpec, dist, clamp } from './map.js';
import { putJSON } from './store.js';

const $ = (id) => document.getElementById(id);
const cv = $('cv'), cx = cv.getContext('2d');
let spec = null, m = null, tool = 'mountains', drag = null;
const undo = [], redo = [];
const MIRROR = () => $('mirror').checked;
const mir = (x, y) => [W - x, H - y];

// ------------------------------------------------------------------ state
function snapshot() { undo.push(JSON.stringify(spec)); if (undo.length > 60) undo.shift(); redo.length = 0; }
function rebuild(save = true) { m = buildMap(spec); render(); status(); if (save) putJSON('sudam.mapdraft', spec); }
function fromSeed(seed, save = true) {
  const g = genMap(seed); spec = mapSpec(g, $('name').value || `seed ${seed}`); syncSliders(); rebuild(save);
}
function syncSliders() {
  $('ra').value = spec.ra; $('rb').value = spec.rb; $('rkn').value = (spec.rk * H / Math.PI).toFixed(2); $('name').value = spec.name || '';
  for (const id of ['ra', 'rb', 'rkn', 'brush', 'peak']) $(id + 'V').textContent = $(id).value;
}

// ------------------------------------------------------------------ drawing
const COL = { [T.GRASS]: null, [T.MOUNT]: '#8f8a80', [T.FOREST]: '#5e6b5f', [T.STONE]: '#c9c0ad', [T.RIVER]: '#8ea3ad', [T.BRIDGE]: '#6b5644', [T.FORD]: '#b7c6c9', [T.EDGE]: '#cfc4ad' };
function render() {
  cx.fillStyle = '#efe7d6'; cx.fillRect(0, 0, W, H);
  // hill shading from the height lattice
  const img = cx.createImageData(m.HX, m.HZ);
  for (let j = 0; j < m.HZ; j++) for (let i = 0; i < m.HX; i++) {
    const h = m.h[j * m.HX + i], hl = m.h[j * m.HX + Math.max(0, i - 1)], hu = m.h[Math.max(0, j - 1) * m.HX + i];
    const shade = clamp(0.5 + (h - hl) * 0.9 + (h - hu) * 0.6, 0, 1), k = (j * m.HX + i) * 4;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = shade < 0.5 ? 40 : 255; img.data[k + 3] = Math.abs(shade - 0.5) * 120;
  }
  const off = document.createElement('canvas'); off.width = m.HX; off.height = m.HZ; off.getContext('2d').putImageData(img, 0, 0);
  // terrain cells
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const t = m.grid[gy * GW + gx], c = COL[t]; if (!c) continue;
    cx.fillStyle = c; cx.globalAlpha = t === T.EDGE ? 0.6 : 0.85; cx.fillRect(gx * CELL, gy * CELL, CELL, CELL);
  }
  cx.globalAlpha = 1; cx.imageSmoothingEnabled = true; cx.drawImage(off, 0, 0, W, H);
  // stone dots and ford stones
  cx.fillStyle = '#5b554c';
  for (let gy = 0; gy < GH; gy += 2) for (let gx = (gy / 2) % 2; gx < GW; gx += 2) { const t = m.grid[gy * GW + gx]; if (t === T.STONE || t === T.FORD) { cx.beginPath(); cx.arc(gx * CELL + 5, gy * CELL + 5, 2.2, 0, 7); cx.fill(); } }
  // river centre line, halves of the board
  cx.strokeStyle = 'rgba(32,31,35,0.25)'; cx.setLineDash([8, 8]); cx.beginPath();
  for (let y = 0; y <= H; y += 10) { const x = riverX(m, y); y ? cx.lineTo(x, y) : cx.moveTo(x, y); }
  cx.stroke(); cx.setLineDash([]);
  // blob outlines so parts can be seen and erased
  for (const [list, col] of [['mountains', '#3b3833'], ['forests', '#2f3d31'], ['stones', '#6b6257']]) {
    cx.strokeStyle = col; cx.globalAlpha = 0.35; cx.lineWidth = 1.5;
    for (const b of spec[list]) for (const p of b) { cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 7); cx.stroke(); }
  }
  cx.globalAlpha = 1;
  // crossings: handles on the river
  const handles = crossings();
  for (const h of handles) { cx.fillStyle = h.kind === 'ford' ? '#4f7f8a' : '#6b5644'; cx.beginPath(); cx.arc(h.x, h.y, 12, 0, 7); cx.fill(); cx.fillStyle = '#f7f1e4'; cx.font = 'bold 13px serif'; cx.textAlign = 'center'; cx.fillText(h.kind === 'ford' ? '여' : '다', h.x, h.y + 4.5); }
  // kings and the no-seal ring around them
  spec.home.forEach((k, i) => {
    cx.strokeStyle = i ? '#2f4b8c' : '#d04a2c'; cx.setLineDash([4, 6]); cx.beginPath(); cx.arc(k.x, k.y, CFG.kingNoSeal, 0, 7); cx.stroke(); cx.setLineDash([]);
    cx.fillStyle = i ? '#2f4b8c' : '#d04a2c'; cx.beginPath(); cx.arc(k.x, k.y, 16, 0, 7); cx.fill();
    cx.fillStyle = '#f7f1e4'; cx.font = 'bold 15px serif'; cx.textAlign = 'center'; cx.fillText('王', k.x, k.y + 5);
  });
}
const crossings = () => [{ kind: 'bridge', i: 0, x: riverX(m, spec.bridges[0]), y: spec.bridges[0] }, { kind: 'bridge', i: 1, x: riverX(m, spec.bridges[1]), y: spec.bridges[1] }, { kind: 'ford', x: riverX(m, spec.ford), y: spec.ford }];

const PROB = { 'king0:ground': '왼쪽 왕이 산이나 돌밭 위에 있습니다', 'king1:ground': '오른쪽 왕이 산이나 돌밭 위에 있습니다', 'king0:side': '왼쪽 왕이 강 건너편에 있습니다', 'king1:side': '오른쪽 왕이 강 건너편에 있습니다', nopath: '두 왕 사이에 지나갈 길이 없습니다' };
function status() {
  const p = m.problems || [];
  let land = [0, 0]; for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) { const t = m.grid[gy * GW + gx]; if (t === T.GRASS || t === T.FOREST) land[gx * CELL < riverX(m, gy * CELL) ? 0 : 1]++; }
  const diff = Math.abs(land[0] - land[1]) / Math.max(1, land[0] + land[1]);
  $('status').innerHTML = (p.length ? p.map((k) => `<div class="bad">• ${PROB[k] || k}</div>`).join('') : '<div class="ok">• 둘 수 있는 지도입니다</div>')
    + `<div>낙관을 찍을 수 있는 땅 · 왼쪽 ${land[0]} / 오른쪽 ${land[1]}${diff > 0.08 ? ' <span class="bad">(차이가 큽니다)</span>' : ''}</div>`
    + `<div>산 ${spec.mountains.length} · 숲 ${spec.forests.length} · 돌밭 ${spec.stones.length} 덩어리</div>`;
}

// ------------------------------------------------------------------ input
const toMap = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
const nearRiver = (x, y, r) => Math.abs(x - riverX(m, y)) < r * 1.25 + CFG.riverHalf + 16;
function addPart(x, y) {
  const r = +$('brush').value, peak = tool === 'mountains' ? +$('peak').value : 0;
  if (nearRiver(x, y, r)) { $('hint').textContent = '강 가까이는 칠할 수 없습니다'; return; }
  drag.blob.push({ x: Math.round(x), y: Math.round(y), r, peak });
  if (drag.twin) { const [a, b] = mir(x, y); drag.twin.push({ x: Math.round(a), y: Math.round(b), r, peak }); }
  drag.lx = x; drag.ly = y;
}
function erase(x, y) {
  const hit = (p) => dist(p.x, p.y, x, y) < p.r || (MIRROR() && dist(p.x, p.y, ...mir(x, y)) < p.r);
  let n = 0;
  for (const list of ['mountains', 'forests', 'stones']) {
    spec[list] = spec[list].map((b) => b.filter((p) => { const h = hit(p); if (h) n++; return !h; })).filter((b) => b.length);
  }
  return n;
}
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId); const [x, y] = toMap(e);
  snapshot();
  if (tool === 'mountains' || tool === 'forests' || tool === 'stones') {
    const blob = []; spec[tool].push(blob); let twin = null; if (MIRROR()) { twin = []; spec[tool].push(twin); }
    drag = { kind: 'paint', blob, twin, lx: -1e9, ly: -1e9 }; addPart(x, y); render();
  } else if (tool === 'erase') { drag = { kind: 'erase' }; if (erase(x, y)) rebuild(); }
  else if (tool === 'king') { const i = dist(x, y, spec.home[0].x, spec.home[0].y) < dist(x, y, spec.home[1].x, spec.home[1].y) ? 0 : 1; drag = { kind: 'king', i }; }
  else if (tool === 'cross') {
    let best = null, bd = 1e9; for (const h of crossings()) { const d = dist(x, y, h.x, h.y); if (d < bd) { bd = d; best = h; } }
    drag = bd < 80 ? { kind: 'cross', h: best } : null;
  }
});
cv.addEventListener('pointermove', (e) => {
  const [x, y] = toMap(e);
  $('hint').textContent = `x ${Math.round(x)}, y ${Math.round(y)}`;
  if (!drag) return;
  if (drag.kind === 'paint') { if (dist(x, y, drag.lx, drag.ly) > +$('brush').value * 0.55) { addPart(x, y); render(); } }
  else if (drag.kind === 'erase') { if (erase(x, y)) rebuild(); }
  else if (drag.kind === 'king') {
    const k = spec.home[drag.i]; k.x = Math.round(clamp(x, 60, W - 60)); k.y = Math.round(clamp(y, 60, H - 60));
    if (MIRROR()) { const o = spec.home[1 - drag.i], [a, b] = mir(k.x, k.y); o.x = a; o.y = b; }
    rebuild();
  } else if (drag.kind === 'cross') {
    const yy = Math.round(clamp(y, 70, H - 70)), h = drag.h;
    if (h.kind === 'ford') { if (MIRROR()) { $('hint').textContent = '점대칭에서는 여울이 가운데에 고정됩니다'; return; } spec.ford = yy; }
    else { spec.bridges[h.i] = yy; if (MIRROR()) spec.bridges[1 - h.i] = H - yy; }
    rebuild();
  }
});
const up = () => { if (drag && drag.kind === 'paint') { spec[tool] = spec[tool].filter((b) => b.length); rebuild(); } drag = null; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

// ------------------------------------------------------------------ panel
document.querySelectorAll('#tools button').forEach((b) => { b.onclick = () => { tool = b.dataset.tool; document.querySelectorAll('#tools button').forEach((x) => x.classList.toggle('on', x === b)); }; });
document.querySelector('#tools button').click();
for (const id of ['brush', 'peak']) $(id).oninput = () => { $(id + 'V').textContent = $(id).value; };
let riverT = 0;
for (const id of ['ra', 'rb', 'rkn']) $(id).oninput = () => {
  $(id + 'V').textContent = $(id).value; spec.ra = +$('ra').value; spec.rb = +$('rb').value; spec.rk = +$('rkn').value * Math.PI / H;
  clearTimeout(riverT); riverT = setTimeout(rebuild, 60);
};
$('ra').onchange = $('rb').onchange = $('rkn').onchange = () => snapshot();
$('name').oninput = () => { spec.name = $('name').value; rebuild(); };
$('random').onclick = () => { snapshot(); fromSeed(+$('seed').value || 1); };
$('clear').onclick = () => { snapshot(); spec.mountains = []; spec.forests = []; spec.stones = []; rebuild(); };
$('undo').onclick = () => { if (!undo.length) return; redo.push(JSON.stringify(spec)); spec = JSON.parse(undo.pop()); syncSliders(); rebuild(); };
$('redo').onclick = () => { if (!redo.length) return; undo.push(JSON.stringify(spec)); spec = JSON.parse(redo.pop()); syncSliders(); rebuild(); };
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.key.toLowerCase() === 'z')) { e.preventDefault(); (e.shiftKey ? $('redo') : $('undo')).click(); } });
const slug = () => (spec.name || 'map').trim().replace(/[^\w가-힣-]+/g, '-').replace(/^-|-$/g, '') || 'map';
$('save').onclick = () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(spec, null, 1)], { type: 'application/json' }));
  a.download = slug() + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('load').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0]; if (!f) return;
  try { const s = JSON.parse(await f.text()); if (!isMapSpec(s)) throw new Error('not a map'); snapshot(); spec = s; syncSliders(); rebuild(); }
  catch (err) { const d = document.createElement('div'); d.className = 'bad'; d.textContent = `• 지도 파일이 아닙니다 (${err.message})`; $('status').replaceChildren(d); }
  $('file').value = '';
};
const playUrl = (q) => { putJSON('sudam.mapdraft', spec); window.open(`./index.html?map=draft&${q}`, 'sudam-test'); };
$('play').onclick = () => playUrl('notitle');
$('auto').onclick = () => playUrl('autoplay=1&speed=4');

// start from the last draft, or a fresh random map
let storedDraft = false;
try {
  const raw = localStorage.getItem('sudam.mapdraft'); storedDraft = raw !== null;
  const d = JSON.parse(raw || 'null');
  if (isMapSpec(d)) { spec = d; syncSliders(); rebuild(false); }
} catch (_) { spec = null; }
// A corrupt draft can still be retrieved from storage until the user edits
// the recovered board. Do not replace it just by opening the editor.
if (!spec) fromSeed(4242, !storedDraft);
