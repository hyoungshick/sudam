// SUDAM map: terrain generation, heights and path costs.
// The simulation runs on a 2D field of 1800 x 840 units; 10 units = 1 world metre in three.js.

export const W = 1800, H = 840, CELL = 10, GW = W / CELL, GH = H / CELL, N = GW * GH;
// territory grid (one 집 per cell)
export const TC = 20, TW = W / TC, TH = H / TC, TN = TW * TH;

export const T = { GRASS: 0, MOUNT: 1, RIVER: 2, BRIDGE: 3, STONE: 4, FOREST: 5, FORD: 6, EDGE: 7 };
// walking speed per terrain (0 = impassable)
export const SPEED = [1, 0.45, 0, 1, 0.9, 0.7, 0.3, 0]; // a ford is waded: well under half the pace of a bridge

export const CFG = {
  // 400 soldiers a side (at first 300, about the number of stones a full Go game puts on the board)
  cap: 400, maxBatch: 48, cooldown: 1.0, kiMax: 120, kiStart: 40, kiCost: 1, kiRegen: 1.2, kiTerr: 330, kiEncl: 30, kiEnclMax: 1, kiFlag: 0.25,
  speed: 30, kingSpeed: 30, sepR: 9.5, contactR: 13, fightR: 40, aggro: 75, koBase: 0.2, encircleMul: 1.9,
  kingR: 70, kingHP: 100, eyeCells: 6, closeReach: 95, kingNoSeal: 280, kingDpsMax: 12, homeAtt: 0.75, homeDef: 0.8, foeDef: 1.25, cmdR: 260, march: 1, run: 1, lineGap: 14, reliefFar: 220, reliefInfl: 3.5, matchTime: 180, bpm: 100, riverHalf: 24, encMax: 160, unitScale: 0.66, groupMax: 90
};
export const SIXTEENTH = 60 / CFG.bpm / 4;
export const SWEEP_STEPS = 32; // the sweep line crosses the board every two bars (4.8 s); slower sweeps made the lead swing as one side settled before the other

export const mulberry32 = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const dist = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); };
export const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
export const toX = (x) => x / 10 - W / 20, toZ = (y) => y / 10 - H / 20;

export function makeNoise(seed) {
  const r = mulberry32(seed), P = new Float32Array(256 * 256);
  for (let i = 0; i < P.length; i++) P[i] = r();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const g = (i, j) => P[((j & 255) << 8) | (i & 255)];
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return (g(xi, yi) * (1 - u) + g(xi + 1, yi) * u) * (1 - v) + (g(xi, yi + 1) * (1 - u) + g(xi + 1, yi + 1) * u) * v;
  };
}

export const riverX = (m, y) => { const u = y - H / 2; return W / 2 + m.ra * Math.sin(m.rk * u) + m.rb * Math.sin(3 * m.rk * u); };
// extra water: streams are polylines { pts: [[x, y]...], w: half width, fords: [[x, y]...] }; a closed one makes a moat
export function streamAt(m, x, y) {
  let best = 1e9, sd = null;
  for (const st of m.streams || []) {
    const P = st.pts;
    for (let i = 1; i < P.length; i++) {
      const [ax, ay] = P[i - 1], [bx, by] = P[i], vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / L2)), d = Math.hypot(x - ax - vx * u, y - ay - vy * u) - st.w;
      if (d < best) { best = d; sd = st; }
    }
  }
  return { d: best, st: sd };
}
export const streamFord = (st, x, y) => !!st && (st.fords || []).some(([fx, fy]) => (x - fx) ** 2 + (y - fy) ** 2 < 30 * 30);
export const cellIndex = (x, y) => clamp(Math.floor(y / CELL), 0, GH - 1) * GW + clamp(Math.floor(x / CELL), 0, GW - 1);
export const tIndex = (x, y) => clamp(Math.floor(y / TC), 0, TH - 1) * TW + clamp(Math.floor(x / TC), 0, TW - 1);
export const walkableT = (t) => SPEED[t] > 0;

export function genMap(seed) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const rnd = mulberry32(seed + attempt * 7919);
    const m = { seed: seed + attempt * 7919, ra: 40 + rnd() * 55, rk: (1.4 + rnd() * 1.4) * Math.PI / H, rb: 8 + rnd() * 14 };
    const d = 230 + rnd() * 70;
    m.bridges = [H / 2 - d, H / 2 + d];
    m.ford = H / 2;
    const k0 = { x: 175 + rnd() * 40, y: 300 + rnd() * 240 };
    m.home = [k0, { x: W - k0.x, y: H - k0.y }];
    const crossings = m.bridges.concat([m.ford]);
    const nearKey = (x, y, r) => {
      if (dist(x, y, k0.x, k0.y) < r + 150) return true;
      for (const by of crossings) if (dist(x, y, riverX(m, by) - 40, by) < r + 70) return true;
      return false;
    };
    const blobs = (n, rmin, rmax, peak, avoid) => {
      const out = []; let tries = 0;
      while (out.length < n && tries++ < 600) {
        const y = 70 + rnd() * (H - 140);
        const x = 230 + rnd() * (riverX(m, y) - CFG.riverHalf - 290);
        const parts = [];
        const k = 2 + Math.floor(rnd() * 3);
        for (let i = 0; i < k; i++) parts.push({ x: x + (rnd() - 0.5) * 100, y: y + (rnd() - 0.5) * 90, r: rmin + rnd() * (rmax - rmin), peak: peak ? peak[0] + rnd() * (peak[1] - peak[0]) : 0 });
        if (parts.some((p) => nearKey(p.x, p.y, p.r))) continue;
        if (parts.some((p) => p.x + p.r * 1.25 > riverX(m, p.y) - CFG.riverHalf - 16)) continue;
        if (out.concat(avoid).some((b) => b.some((q) => parts.some((p) => dist(p.x, p.y, q.x, q.y) < p.r + q.r + 36)))) continue;
        out.push(parts);
      }
      return out;
    };
    const mountL = blobs(4 + Math.floor(rnd() * 2), 28, 54, [5, 9.5], []);
    const forestL = blobs(3 + Math.floor(rnd() * 2), 28, 50, null, mountL);
    const stoneL = blobs(2, 22, 36, null, mountL.concat(forestL));
    const mirror = (bl) => bl.map((b) => b.map((p) => ({ x: W - p.x, y: H - p.y, r: p.r, peak: p.peak })));
    m.mountains = mountL.concat(mirror(mountL));
    m.forests = forestL.concat(mirror(forestL));
    m.stones = stoneL.concat(mirror(stoneL));
    fillGrid(m);
    if (mapProblems(m).length === 0) { buildHeights(m); buildTerritoryMask(m); m.spec = mapSpec(m); return m; }
  }
  throw new Error('map generation failed');
}

// ------------------------------------------------------------------ maps as data
// A map is fully described by a small spec: river shape, crossings, the two kings and the terrain blobs.
// Random maps are generated as specs; the editor (editor.html) and any future map picker save and load the same JSON.
export const MAP_VERSION = 1;
const r1 = (v) => Math.round(v * 10) / 10;
export function mapSpec(m, name) {
  const blobs = (bl) => bl.map((b) => b.map((p) => ({ x: r1(p.x), y: r1(p.y), r: r1(p.r), peak: r1(p.peak || 0) })));
  return { v: MAP_VERSION, name: name || m.name || `seed ${m.seed}`, seed: m.seed, ra: r1(m.ra), rk: +m.rk.toFixed(6), rb: r1(m.rb),
    bridges: m.bridges.map(r1), ford: r1(m.ford), home: m.home.map((k) => ({ x: r1(k.x), y: r1(k.y) })),
    mountains: blobs(m.mountains), forests: blobs(m.forests), stones: blobs(m.stones), streams: (m.streams || []).map((st) => ({ w: st.w, pts: st.pts.map(([x, y]) => [r1(x), r1(y)]), fords: (st.fords || []).map(([x, y]) => [r1(x), r1(y)]) })) };
}
// Validate the serialized data before it reaches the renderer or the editor.
// Geometry may still be invalid while editing; the game additionally checks
// mapProblems before it accepts a board for play.
export function isMapSpec(s) {
  // Board-scale bounds also protect consumers of otherwise finite numbers:
  // forest radius controls sprite count and terrain heights are Float32.
  // Allow off-board editor strokes, without allowing unbounded geometry.
  const span = Math.hypot(W, H);
  const bounded = (n, limit = span) => Number.isFinite(n) && Math.abs(n) <= limit;
  const coordinate = n => bounded(n, 2 * span);
  const xy = p => p && coordinate(p.x) && coordinate(p.y);
  const point = p => Array.isArray(p) && p.length === 2 && p.every(coordinate);
  const blobs = (a, mountain) => Array.isArray(a) && a.every(b => Array.isArray(b) && b.length > 0 &&
    b.every(p => xy(p) && bounded(p.r) && p.r > 0 && (!mountain || bounded(p.peak))));
  const stream = st => st && bounded(st.w) && st.w > 0 &&
    Array.isArray(st.pts) && st.pts.length >= 2 && st.pts.every(point) &&
    (st.fords == null || Array.isArray(st.fords) && st.fords.every(point));
  return !!s && ['ra', 'rk', 'rb', 'ford'].every(k => bounded(s[k])) &&
    (s.seed == null || Number.isFinite(s.seed)) && (s.name == null || typeof s.name === 'string') &&
    (s.id == null || typeof s.id === 'string') &&
    Array.isArray(s.bridges) && s.bridges.length === 2 && s.bridges.every(n => bounded(n)) &&
    Array.isArray(s.home) && s.home.length === 2 && s.home.every(xy) &&
    ['mountains', 'forests', 'stones'].every(k => blobs(s[k], k === 'mountains')) &&
    (s.streams == null || Array.isArray(s.streams) && s.streams.every(stream));
}
export function playableMapSpec(s) {
  if (!isMapSpec(s) || s.home.some(k => k.x < 0 || k.x >= W || k.y < 0 || k.y >= H)) return false;
  const m = { ...s };
  fillGrid(m);
  return mapProblems(m).length === 0;
}
export function fillGrid(m) {
  m.grid = new Uint8Array(N);
  const inBlobs = (bl, x, y, k) => bl.some((b) => b.some((p) => (x - p.x) ** 2 + (y - p.y) ** 2 < (p.r * k) ** 2));
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const x = gx * CELL + CELL / 2, y = gy * CELL + CELL / 2;
    let t = T.GRASS;
    // the impassable band matches the water you can see (the bed dips below the water surface out to about riverHalf + 7)
    if (Math.abs(x - riverX(m, y)) < CFG.riverHalf + 8) t = m.bridges.some((by) => Math.abs(y - by) < 20) ? T.BRIDGE : Math.abs(y - m.ford) < 34 ? T.FORD : T.RIVER;
    else if (m.streams && m.streams.length && (() => { const q = streamAt(m, x, y); if (q.d < 6) { t = streamFord(q.st, x, y) ? T.FORD : T.RIVER; return true; } return false; })()) { /* stream */ }
    else if (inBlobs(m.mountains, x, y, 1.05)) t = T.MOUNT;
    else if (inBlobs(m.forests, x, y, 1)) t = T.FOREST;
    else if (inBlobs(m.stones, x, y, 1)) t = T.STONE;
    if (gx < 2 || gy < 2 || gx >= GW - 2 || gy >= GH - 2) t = T.EDGE;
    m.grid[gy * GW + gx] = t;
  }
  m.slope = null;
}
// what would make a map unplayable; an empty list means it is fine
export function mapProblems(m) {
  const out = [];
  for (const [i, k] of m.home.entries()) {
    const t = m.grid[cellIndex(k.x, k.y)];
    if (t !== T.GRASS && t !== T.FOREST) out.push(`king${i}:ground`);
    if ((i === 0) !== (k.x < riverX(m, k.y))) out.push(`king${i}:side`);
  }
  if (!out.length) { const f = pathField(m, m.home[0].x, m.home[0].y, null, null); if (f[cellIndex(m.home[1].x, m.home[1].y)] >= FAR) out.push('nopath'); }
  return out;
}
// a hand-made map played as a template: each game shakes it a little (features, king, river bends), always point-symmetric,
// and keeps the original when a shaken version breaks a rule
export function varySpec(spec, seed) {
  const rnd = mulberry32(seed), j = (a) => (rnd() * 2 - 1) * a, mirP = ([x, y]) => [W - x, H - y];
  const cen = (b) => b.reduce((a, p) => a + p.x, 0) / b.length;
  for (let attempt = 0; attempt < 8; attempt++) {
    const s = JSON.parse(JSON.stringify(spec));
    s.ra = spec.ra * (0.9 + rnd() * 0.2); s.rb = spec.rb * (0.85 + rnd() * 0.3); s.rk = spec.rk * (0.95 + rnd() * 0.1);
    const bd = j(18); s.bridges = [spec.bridges[0] + bd, spec.bridges[1] - bd];
    const k0 = spec.home[0], kd = [j(22), j(30)]; s.home = [{ x: k0.x + kd[0], y: k0.y + kd[1] }, { x: W - k0.x - kd[0], y: H - k0.y - kd[1] }];
    const m0 = { ra: s.ra, rk: s.rk, rb: s.rb };
    const blobs = (bl) => { const left = bl.filter((b) => cen(b) < W / 2).map((b) => { const dx = j(26), dy = j(26); const nb = b.map((p) => ({ x: p.x + dx + j(5), y: p.y + dy + j(5), r: p.r * (0.9 + rnd() * 0.2), peak: p.peak })); return nb.some((p) => p.x + p.r * 1.2 > riverX(m0, p.y) - CFG.riverHalf - 14) ? b : nb; }); return left.concat(left.map((b) => b.map((p) => ({ ...p, x: W - p.x, y: H - p.y })))); };
    s.mountains = blobs(spec.mountains); s.forests = blobs(spec.forests); s.stones = blobs(spec.stones);
    const left = (spec.streams || []).filter((st) => st.pts.reduce((a, p) => a + p[0], 0) / st.pts.length < W / 2).map((st) => {
      const c = st.pts.reduce((a, p) => [a[0] + p[0] / st.pts.length, a[1] + p[1] / st.pts.length], [0, 0]);
      const withKing = Math.hypot(c[0] - k0.x, c[1] - k0.y) < 200, closed = st.pts.length > 2 && Math.hypot(st.pts[0][0] - st.pts[st.pts.length - 1][0], st.pts[0][1] - st.pts[st.pts.length - 1][1]) < st.w * 6;
      if (withKing) return { w: st.w, pts: st.pts.map(([x, y]) => [x + kd[0], y + kd[1]]), fords: (st.fords || []).map(([x, y]) => [x + kd[0], y + kd[1]]) };
      if (st.pts.length <= 2 || closed) { const dx = j(24), dy = j(24); return { w: st.w * (0.9 + rnd() * 0.2), pts: st.pts.map(([x, y]) => [x + dx, y + dy]), fords: (st.fords || []).map(([x, y]) => [x + dx, y + dy]) }; }
      const pts = st.pts.map(([x, y], i) => i === 0 || i === st.pts.length - 1 ? [x, y] : [x + j(12), y + j(12)]);
      const near = (fx, fy) => { let bi = 0, bd = 1e9; st.pts.forEach((p, i) => { const d = (p[0] - fx) ** 2 + (p[1] - fy) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; };
      return { w: st.w, pts, fords: (st.fords || []).map(([fx, fy]) => { const i = near(fx, fy); return [fx + pts[i][0] - st.pts[i][0], fy + pts[i][1] - st.pts[i][1]]; }) };
    });
    s.streams = left.concat(left.map((st) => ({ w: st.w, pts: st.pts.map(mirP), fords: st.fords.map(mirP) })));
    const m = { ...s, home: s.home }; fillGrid(m);
    if (mapProblems(m).length) continue;
    let tight = false; for (const k of s.home) for (let a = 0; a < 16 && !tight; a++) { const t = m.grid[cellIndex(k.x + Math.cos(a / 16 * 6.283) * 60, k.y + Math.sin(a / 16 * 6.283) * 60)]; if (t === T.RIVER || t === T.EDGE || t === T.MOUNT) tight = true; }
    if (tight) continue;
    s.seed = seed; return s;
  }
  return spec;
}
export function buildMap(spec) {
  const m = { seed: spec.seed || 1, name: spec.name, ra: spec.ra, rk: spec.rk, rb: spec.rb, bridges: spec.bridges.slice(), ford: spec.ford,
    home: spec.home.map((k) => ({ x: k.x, y: k.y })), mountains: spec.mountains, forests: spec.forests, stones: spec.stones, streams: spec.streams || [] };
  fillGrid(m);
  m.problems = mapProblems(m);
  buildHeights(m); buildTerritoryMask(m); m.spec = spec;
  return m;
}

// heights on a 5-unit lattice, point-symmetric so neither side gets better ground
function buildHeights(m) {
  const n1 = makeNoise(m.seed), n2 = makeNoise(m.seed + 11);
  const raw = (x, y) => 0.55 * n1(x / 240, y / 240) + 0.3 * n2(x / 90, y / 90);
  m.HX = W / 5 + 1; m.HZ = H / 5 + 1;
  m.h = new Float32Array(m.HX * m.HZ);
  const RW = CFG.riverHalf + 26;
  for (let j = 0; j < m.HZ; j++) for (let i = 0; i < m.HX; i++) {
    const x = i * 5, y = j * 5;
    let h = (raw(x, y) + raw(W - x, H - y)) * 0.9 - 0.55;
    const e = Math.min(x, W - x, y, H - y);
    if (e < 60) h += (1 - e / 60) ** 2 * 2.2;
    // mountains: a main mass plus ridged noise so peaks read as crags, not cones
    for (const b of m.mountains) for (const p of b) {
      const R = p.r * 1.7, dd = dist(x, y, p.x, p.y);
      if (dd < R) { const k = 1 - (dd / R) ** 2, rid = 1 - Math.abs(n1(x / 34 + p.x, y / 34) * 2 - 1); h += p.peak * k * k * (0.62 + 0.55 * rid * rid + 0.15 * n2(x / 14, y / 14)); }
    }
    for (const b of m.forests) for (const p of b) { const dd = dist(x, y, p.x, p.y); if (dd < p.r * 1.2) h += 0.35 * (1 - dd / (p.r * 1.2)); }
    for (const b of m.stones) for (const p of b) { const dd = dist(x, y, p.x, p.y); if (dd < p.r) h += 0.15 * (1 - dd / p.r); }
    const dr = Math.abs(x - riverX(m, y));
    // the ford is a shallow bar just above the water, so soldiers crossing it are seen wading, not swimming
    const fy = Math.abs(y - m.ford), bed = fy < 30 ? -0.5 : fy < 42 ? -0.5 - (fy - 30) / 12 * 1.4 : -1.9;
    if (dr < RW) h = h * smooth(0, RW, dr) + bed * (1 - smooth(CFG.riverHalf - 10, RW, dr));
    if (m.streams && m.streams.length) { const q = streamAt(m, x, y); if (q.d < 22) { const sb = streamFord(q.st, x, y) ? -0.5 : -1.6; h = h * smooth(-q.st.w, 22, q.d) + sb * (1 - smooth(-6, 22, q.d)); } }
    m.h[j * m.HX + i] = h;
  }
  m.slope = new Float32Array(N);
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const x = gx * CELL + 5, y = gy * CELL + 5;
    const sx = heightAt(m, x + 5, y) - heightAt(m, x - 5, y), sy = heightAt(m, x, y + 5) - heightAt(m, x, y - 5);
    m.slope[gy * GW + gx] = Math.min(2, Math.hypot(sx, sy));
  }
}

// territory cells that can never be owned: deep river and the board rim
function buildTerritoryMask(m) {
  m.tBlock = new Uint8Array(TN);
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) {
    const t = m.grid[cellIndex(tx * TC + TC / 2, ty * TC + TC / 2)];
    m.tBlock[ty * TW + tx] = (t === T.RIVER || t === T.EDGE) ? 1 : 0;
  }
  m.tPlayable = 0; for (let i = 0; i < TN; i++) if (!m.tBlock[i]) m.tPlayable++;
}

export function heightAt(m, x, y) {
  const fx = clamp(x / 5, 0, m.HX - 1.001), fy = clamp(y / 5, 0, m.HZ - 1.001), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const a = m.h[j * m.HX + i], b = m.h[j * m.HX + i + 1], c = m.h[(j + 1) * m.HX + i], d = m.h[(j + 1) * m.HX + i + 1];
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
export function bridgeDeck(m, x, y) {
  for (let i = 0; i < m.bridges.length; i++) { const by = m.bridges[i];
    if (Math.abs(y - by) < 22) { const dx = (x - riverX(m, y)) / (CFG.riverHalf + 14); if (Math.abs(dx) < 1) return 0.35 + 0.55 * (1 - dx * dx); }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------- finding the way
// One field per destination, shared by everyone going there (as Supreme Commander 2 and Planetary Annihilation do): each
// cell holds the cost of the cheapest way from it to the destination, and whoever stands on the cell walks downhill.
// The cost is spread as a wave front (fast marching, the eikonal way of Game AI Pro's "flow field tiles"), so it grows with
// the true distance walked in any direction and not with a count of straight and diagonal cells: the way down is a straight
// line over open ground, not a leg at 45 degrees and a leg along the grid. Slow terrain, slope and enemy crowding make a
// cell dearer, as before.
// The walker reads the very field the planner wrote, which is what keeps the two from disagreeing: it only ever heads for a
// neighbouring cell the field reached and made cheaper than its own, so its heading can never point into water or rock.
// (A planner that refused to cut a corner and a walker that cut it anyway held a squad at a river bank for good.)
const HEAP_K = new Float32Array(N * 8), HEAP_V = new Int32Array(N * 8);
export const FAR = 1e8; // a field value at or above this: the cell cannot be walked, or no way leads from it
export function pathField(m, tx, ty, dens, out) {
  const d = out || new Float32Array(N);
  d.fill(1e9);
  let hs = 0;
  const push = (v, k) => { let i = hs++; HEAP_K[i] = k; HEAP_V[i] = v; while (i > 0) { const p = (i - 1) >> 1; if (HEAP_K[p] <= HEAP_K[i]) break; const tk = HEAP_K[p], tv = HEAP_V[p]; HEAP_K[p] = HEAP_K[i]; HEAP_V[p] = HEAP_V[i]; HEAP_K[i] = tk; HEAP_V[i] = tv; i = p; } };
  const pop = () => { hs--; HEAP_K[0] = HEAP_K[hs]; HEAP_V[0] = HEAP_V[hs]; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let s = i; if (l < hs && HEAP_K[l] < HEAP_K[s]) s = l; if (r < hs && HEAP_K[r] < HEAP_K[s]) s = r; if (s === i) break; const tk = HEAP_K[s], tv = HEAP_V[s]; HEAP_K[s] = HEAP_K[i]; HEAP_V[s] = HEAP_V[i]; HEAP_K[i] = tk; HEAP_V[i] = tv; i = s; } };
  let s = cellIndex(tx, ty);
  // a goal nobody can stand on (the middle of a squad astride the river, a finger on the water) is taken to be the ground
  // nearest it: a wave started on water would reach no cell at all, and everyone sent there would stand where they were
  if (!walkableT(m.grid[s])) {
    const sx = s % GW, sy = (s / GW) | 0, R = 15; let best = 1e9;
    for (let y = Math.max(0, sy - R); y <= Math.min(GH - 1, sy + R); y++) for (let x = Math.max(0, sx - R); x <= Math.min(GW - 1, sx + R); x++) {
      if (!walkableT(m.grid[y * GW + x])) continue;
      const e = (x * CELL + CELL / 2 - tx) ** 2 + (y * CELL + CELL / 2 - ty) ** 2; if (e < best) { best = e; s = y * GW + x; }
    }
  }
  d[s] = 0; push(s, 0);
  while (hs > 0) {
    if (hs >= N * 8 - 8) break;
    const c = HEAP_V[0], dc = HEAP_K[0]; pop();
    if (dc > d[c]) continue;
    const cx = c % GW, cy = (c / GW) | 0;
    for (let k = 0; k < 4; k++) {
      const nx = cx + (k === 0 ? -1 : k === 1 ? 1 : 0), ny = cy + (k === 2 ? -1 : k === 3 ? 1 : 0);
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const n = ny * GW + nx, t = m.grid[n];
      if (!walkableT(t)) continue;
      // the front reaches n from its cheapest neighbour along each axis; from both at once it comes in at an angle
      const a = Math.min(nx > 0 ? d[n - 1] : 1e9, nx < GW - 1 ? d[n + 1] : 1e9), b = Math.min(ny > 0 ? d[n - GW] : 1e9, ny < GH - 1 ? d[n + GW] : 1e9);
      const f = 1 / SPEED[t] + (m.slope ? m.slope[n] * 0.9 : 0) + (dens ? dens[n] * 0.45 : 0), g = a - b;
      // rounded as it is stored: a cost that only seems lower than its own stored copy would be spread again without end
      const nd = Math.fround(g < f && g > -f ? (a + b + Math.sqrt(2 * f * f - g * g)) / 2 : Math.min(a, b) + f);
      if (nd < d[n]) { d[n] = nd; push(n, nd); }
    }
  }
  return d;
}
// which way to walk from (x, y): down the field, at whatever angle it falls. Only neighbours the field made cheaper than
// this cell count, so each part of the heading points at a cell that can be stood on.
export function flowDir(field, x, y) {
  const c = cellIndex(x, y), cx = c % GW, cy = (c / GW) | 0, v = field[c];
  const l = cx > 0 ? field[c - 1] : 1e9, r = cx < GW - 1 ? field[c + 1] : 1e9, u = cy > 0 ? field[c - GW] : 1e9, dn = cy < GH - 1 ? field[c + GW] : 1e9;
  const ax = Math.min(l, r), ay = Math.min(u, dn);
  let gx = ax < v ? (l < r ? -1 : 1) * Math.min(v - ax, 1e3) : 0, gy = ay < v ? (u < dn ? -1 : 1) * Math.min(v - ay, 1e3) : 0;
  if (!gx && !gy && v >= FAR) {
    // standing where the field does not reach (pushed into water, say): make for the nearest cell it does
    let best = FAR;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx, ny = cy + dy; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const w = field[ny * GW + nx]; if (w < best) { best = w; gx = dx; gy = dy; }
    }
  }
  const len = Math.hypot(gx, gy) || 1;
  return [gx / len, gy / len];
}
// One step for anything that walks (a soldier, the point a squad is led from): to (nx, ny) if that is ground, and along
// the obstacle if it is not. o.x and o.y are moved; false when there is nowhere to go.
export const groundAt = (m, x, y) => x >= 0 && y >= 0 && x < W && y < H && walkableT(m.grid[cellIndex(x, y)]);
export function stepTo(m, o, nx, ny) {
  if (groundAt(m, nx, ny)) { o.x = nx; o.y = ny; return true; }
  if (groundAt(m, nx, o.y)) { o.x = nx; return true; }
  if (groundAt(m, o.x, ny)) { o.y = ny; return true; }
  return false;
}
