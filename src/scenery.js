// SUDAM scenery: the four seasons. What a board looks like apart from the game itself: the painted ground, the trees,
// what falls through the air, the geese beyond the far edge, and the marks a fight leaves on the paper.
// The ground is painted once per board into a texture (bakeGround), so the brushwork can be rich and a phone still
// draws a frame with one texture read where it used to work out a dozen layers of noise for every pixel.
import * as THREE from 'three';
import { W, H, mulberry32, makeNoise } from './map.js';

// colours are sRGB 0..1: g1 g2 the two washes of open ground, wood the floor of a forest, foot and top the slopes of a
// mountain, moss its dots, leaf the pines, leaf2 the broad-leaved trees, air what falls (see airMat), water the river
export const SEASONS = {
  spring: { g1: [0.89, 0.89, 0.76], g2: [0.80, 0.86, 0.69], wood: [0.70, 0.79, 0.61], foot: [0.83, 0.77, 0.62], top: [0.60, 0.70, 0.62], moss: [0.33, 0.43, 0.27], snow: 0, water: [0.60, 0.73, 0.74],
    leaf: [[70, 98, 74], [92, 116, 80]], leaf2: [[236, 176, 182], [246, 212, 212], [214, 140, 152]], blossom: true, air: { kind: 0, n: 64, col: [0.95, 0.74, 0.77], fall: 1.5, drift: 2.4, size: 0.62 } },
  summer: { g1: [0.85, 0.89, 0.73], g2: [0.72, 0.82, 0.64], wood: [0.58, 0.71, 0.54], foot: [0.72, 0.74, 0.58], top: [0.46, 0.62, 0.58], moss: [0.20, 0.33, 0.22], snow: 0, water: [0.50, 0.68, 0.72],
    leaf: [[48, 84, 68], [62, 98, 74]], leaf2: [[88, 126, 74], [112, 146, 84], [66, 104, 68]], blossom: false, air: { kind: 3, n: 34, col: [0.97, 0.95, 0.84], fall: -0.35, drift: 1.0, size: 0.42 } },
  autumn: { g1: [0.92, 0.86, 0.71], g2: [0.87, 0.77, 0.57], wood: [0.82, 0.70, 0.50], foot: [0.82, 0.70, 0.52], top: [0.62, 0.62, 0.54], moss: [0.46, 0.33, 0.18], snow: 0, water: [0.57, 0.68, 0.71],
    leaf: [[78, 94, 72], [100, 104, 70]], leaf2: [[198, 132, 66], [216, 166, 88], [168, 98, 56]], blossom: false, air: { kind: 1, n: 52, col: [0.76, 0.46, 0.20], fall: 2.0, drift: 3.2, size: 0.74 } },
  winter: { g1: [0.93, 0.93, 0.91], g2: [0.84, 0.87, 0.89], wood: [0.82, 0.85, 0.86], foot: [0.78, 0.79, 0.79], top: [0.62, 0.67, 0.71], moss: [0.27, 0.29, 0.30], snow: 1, water: [0.60, 0.69, 0.75],
    leaf: [[62, 80, 78], [78, 94, 88]], leaf2: [], blossom: false, air: { kind: 2, n: 120, col: [1.0, 1.0, 1.0], fall: 3.0, drift: 1.4, size: 0.5 } }
};
export const SEASON_KEYS = ['spring', 'summer', 'autumn', 'winter'];
// the season outside the window, for the title
export const seasonNow = (d = new Date()) => SEASON_KEYS[Math.floor(((d.getMonth() + 10) % 12) / 3)];

const srgb = (c) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);

// ===================================================================== the ground, painted once
// alpha keeps the height of the ground (see DEPTH), from which the water draws its shore and the lines that follow it
export const DEPTH = 'float unpackH(float a){ return a*2.4 - 1.8; }';
const bakeU = { uPaper: { value: null }, uInk: { value: null }, uLight: { value: null }, g1: { value: null }, g2: { value: null }, wood: { value: null }, foot: { value: null }, top: { value: null }, moss: { value: null }, uSnow: { value: 0 } };
let bakeMat = null, bakeRT = null, bakeScene = null, bakeCam = null;
function makeBakeMat(noise) {
  return new THREE.ShaderMaterial({
    uniforms: bakeU, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NoBlending,
    vertexShader: `attribute float aForest; attribute float aStone; attribute float aWet; attribute float aMt;
      varying vec3 vW; varying vec3 vN; varying float vF; varying float vS; varying float vWet; varying float vMt;
      void main(){ vW = position; vN = normal; vF = aForest; vS = aStone; vWet = aWet; vMt = aMt; gl_Position = vec4(position.x/${(W / 20).toFixed(1)}, -position.z/${(H / 20).toFixed(1)}, 0.0, 1.0); }`,
    fragmentShader: `uniform vec3 uPaper, uInk, uLight, g1, g2, wood, foot, top, moss; uniform float uSnow;
      varying vec3 vW; varying vec3 vN; varying float vF; varying float vS; varying float vWet; varying float vMt;
      ${noise}
      float seg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d*clamp(dot(q, d)/dot(d, d), 0.0, 1.0)); }
      // a tuft of grass: three short strokes fanned from one root, in some of the cells of a grid
      float tuft(vec2 p, float cell, float seed, float many){
        vec2 i = floor(p/cell), f = p - i*cell; float k = hash(i + seed); if (k > many) return 0.0;
        vec2 c = cell*vec2(0.3 + 0.4*hash(i + seed + 3.1), 0.55 + 0.3*hash(i + seed + 7.7)); float s = 0.55 + 0.45*hash(i + seed + 5.3), m = 0.0;
        for (int j = -1; j <= 1; j++) { float a = float(j); vec2 tip = c + vec2(a*0.42 + (k - 0.15)*1.2, -(0.95 - 0.28*abs(a)))*s; m = max(m, (1.0 - smoothstep(0.045, 0.12, seg(f, c + vec2(a*0.08, 0.0), tip)))*(0.65 + 0.35*hash(i + a))); }
        return m; }
      // pebbles: distance to the nearest edge between two stones, and a tone for each stone
      vec3 pebble(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0, id = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), o = vec2(hash(i + g), hash(i + g + 31.7)); float d = length(g + 0.15 + o*0.7 - f); if (d < d1) { d2 = d1; d1 = d; id = hash(i + g + 11.0); } else if (d < d2) d2 = d; }
        return vec3(d2 - d1, id, d1); }
      void main(){
        float h = vW.y; vec3 n = normalize(vN); vec2 p = vW.xz;
        float shade = clamp(0.55 - dot(n, uLight)*0.8, 0.0, 1.0), slope = 1.0 - n.y, mount = smoothstep(1.0, 3.4, h);
        vec2 dv = normalize(n.xz + vec2(1e-4)), cr = vec2(-dv.y, dv.x);
        float along = dot(p, dv), cross_ = dot(p, cr), g = fbm(p*0.8), big = fbm(p*0.075 + 3.0), mid = fbm(p*0.23 + 11.0);
        // open ground: two washes laid wet in wet, with the tide line where one stopped
        float w = smoothstep(0.34, 0.62, big*0.7 + mid*0.3 + (g - 0.45)*0.12);
        vec3 col = mix(uPaper, mix(g1, g2, w), 0.80 - 0.2*smoothstep(0.55, 0.8, mid));
        float tide = smoothstep(0.055, 0.0, abs(big*0.7 + mid*0.3 + (g - 0.45)*0.12 - 0.47)); col *= 1.0 - 0.045*tide;
        // long dry strokes of the flat brush across the plain
        float dry = smoothstep(0.60, 0.92, vnoise(vec2(p.x*0.10 + mid*2.0, p.y*1.55)))*smoothstep(0.42, 0.7, vnoise(p*vec2(0.05, 0.11) + 5.0));
        float ink = (1.0 - mount)*0.12*dry*(1.0 - vWet);
        // the floor of a forest and its moss
        col = mix(col, wood, vF*(0.55 + 0.35*g));
        ink += vF*(0.10*smoothstep(0.66, 0.8, vnoise(p*2.3)) + 0.05);
        // grass on open ground, thinner on snow
        float open = (1.0 - mount)*(1.0 - smoothstep(0.1, 0.5, vWet))*(1.0 - vS)*(1.0 - 0.6*vF)*smoothstep(0.38, 0.60, vnoise(p*0.16 + 21.0));
        ink += open*(0.42 - 0.12*uSnow)*max(tuft(p, 2.7, 1.0, 0.20), tuft(p + 1.3, 4.1, 9.0, 0.26));
        // hills: a soft wash on the shaded side
        ink += (1.0 - mount)*smoothstep(0.03, 0.3, slope)*shade*0.30*(0.6 + 0.6*g)*(1.0 - smoothstep(0.0, 0.3, -h));
        // mountains: ochre at the foot, blue-green toward the top, then the ink of the shaded flank
        vec3 body = mix(foot, top, smoothstep(1.2, 7.0, h + (g - 0.45)*3.0));
        col = mix(col, mix(uPaper, body, 0.88), mount*(0.90 - 0.22*(1.0 - shade)));
        float flank = mount*(0.10 + 0.42*smoothstep(2.0, 9.0, h))*(0.18 + 1.05*shade*shade);
        float streak = vnoise(vec2(cross_*0.22, along*2.0));
        ink += flank*(0.55 + 0.6*streak);
        // hemp-fibre strokes running down the slope, dry over wet, and a few broad axe-cut ones on the steep rock
        float warp = vnoise(p*0.45)*2.2;
        float cun = smoothstep(0.66, 0.84, vnoise(vec2(cross_*2.1 + warp, along*0.34 + warp)))*smoothstep(0.35, 0.6, vnoise(p*0.9 + 40.0));
        float axe = smoothstep(0.62, 0.8, vnoise(vec2(cross_*0.9 + warp*1.7 + 9.0, along*0.22)))*smoothstep(0.22, 0.45, slope);
        ink += mount*(cun*(0.34 + 0.34*shade) + axe*0.30*shade);
        float cl = abs(fract(h*0.36 + g*0.45) - 0.5); ink += mount*smoothstep(0.05, 0.0, cl)*0.22*smoothstep(0.35, 0.75, streak);
        // moss dots, standing a little longer than wide
        float dot_ = smoothstep(0.79, 0.86, vnoise(p*vec2(2.9, 2.1) + 60.0));
        col = mix(col, moss, dot_*mount*0.62*smoothstep(0.9, 2.4, h)); ink += dot_*mount*0.14;
        // stony ground: grey pebbles drawn with a thin line
        vec3 pb = pebble(p*1.15 + (vec2(g, mid) - 0.5)*0.9); float st = smoothstep(0.15, 0.6, vS + (g - 0.45)*0.5);
        col = mix(col, mix(vec3(0.74, 0.71, 0.63), vec3(0.57, 0.55, 0.50), pb.y)*mix(1.12, 0.90, smoothstep(0.1, 0.6, pb.z)), st*0.55);
        ink += st*(0.28*(1.0 - smoothstep(0.05, 0.22, pb.x))*(0.3 + 0.9*vnoise(p*0.8 + 33.0)) + 0.03);
        // the river's bank: damp sand, then the brush line of the water's edge
        col = mix(col, mix(g1, vec3(0.80, 0.75, 0.62), 0.55), vWet*0.55*(1.0 - uSnow*0.6));
        float sh = h + 0.62; ink += 0.55*(1.0 - smoothstep(0.03, 0.17, abs(sh - 0.06)))*(0.35 + 0.75*vnoise(p*0.7 + 80.0)); ink += 0.12*vWet*(1.0 - smoothstep(0.0, 0.55, sh));
        // snow lies on whatever faces the sky and leaves the rock bare where it is steep
        if (uSnow > 0.0) {
          float lie = smoothstep(0.52, 0.80, n.y + (g - 0.45)*0.35)*(0.55 + 0.45*smoothstep(0.5, 4.0, h));
          col = mix(col, vec3(0.93, 0.95, 0.97), uSnow*lie*(mount*0.85 + (1.0 - mount)*0.30)*(1.0 - vWet*0.5)*(1.0 - st*0.4)); ink *= 1.0 - uSnow*0.58*lie*mount;
          col = mix(col, vec3(0.70, 0.76, 0.83), uSnow*0.32*shade*smoothstep(0.04, 0.3, slope));
        }
        col = mix(col, uInk, clamp(ink, 0.0, 0.88));
        gl_FragColor = vec4(sqrt(clamp(col, 0.0, 1.0)), clamp((h + 1.8)/2.4, 0.0, 1.0));
      }`.replace(/vec3\((0\.\d+), (0\.\d+), (0\.\d+)\)/g, 'L(vec3($1, $2, $3))')
  });
}
// the paper itself is cooler on a winter's day
export const paperOf = (key, paper) => paper.clone().lerp(srgb([0.905, 0.925, 0.945]), SEASONS[key].snow * 0.62);
export function bakeGround(renderer, geo, key, o) {
  const S = SEASONS[key];
  if (!bakeMat) { bakeMat = makeBakeMat(o.noise); bakeScene = new THREE.Scene(); bakeCam = new THREE.Camera(); }
  // about one texel to a screen pixel: 11 to a metre on phones, 17 on the bigger screens
  const wide = Math.min(renderer.capabilities.maxTextureSize, o.small ? 2048 : 3072), high = Math.round(wide * H / W);
  if (!bakeRT || bakeRT.width !== wide) { if (bakeRT) bakeRT.dispose(); bakeRT = new THREE.WebGLRenderTarget(wide, high, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); bakeRT.texture.anisotropy = 4; }
  bakeU.uPaper.value = paperOf(key, o.paper); bakeU.uInk.value = o.ink; bakeU.uLight.value = o.light; bakeU.uSnow.value = S.snow;
  for (const k of ['g1', 'g2', 'wood', 'foot', 'top', 'moss']) bakeU[k].value = srgb(S[k]);
  const m = new THREE.Mesh(geo, bakeMat); m.frustumCulled = false; bakeScene.add(m);
  const old = renderer.getRenderTarget(); renderer.setRenderTarget(bakeRT); renderer.render(bakeScene, bakeCam); renderer.setRenderTarget(old);
  bakeScene.remove(m);
  return bakeRT.texture;
}

// ===================================================================== trees: eight painted sprites a season
export const TREE_KINDS = 8;
export function paintTrees(key, old) {
  const S = SEASONS[key], CW = 256, c = old ? old.image : document.createElement('canvas'); c.width = CW * TREE_KINDS; c.height = CW;
  const x = c.getContext('2d'), rnd = mulberry32(31 + SEASON_KEYS.indexOf(key) * 17), TAU = 6.2832;
  const rgba = (q, a) => `rgba(${q[0]},${q[1]},${q[2]},${a})`, pickOf = (l) => l[(rnd() * l.length) | 0];
  const blob = (px, py, rx, ry, col, a) => { const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, rgba(col, a)); g.addColorStop(0.62, rgba(col, a * 0.8)); g.addColorStop(1, rgba(col, 0)); x.save(); x.translate(px, py); x.scale(rx, ry); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, TAU); x.fill(); x.restore(); };
  // a brush stroke: dabs along a path, pressed at the start and lifted at the end, drier as it goes
  const stroke = (pts, w0, w1, a) => { for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(2, Math.hypot(bx - ax, by - ay) / 1.4 | 0); for (let j = 0; j < n; j++) { const u = (i - 1 + j / n) / (pts.length - 1), r = w0 + (w1 - w0) * u; x.fillStyle = `rgba(34,31,32,${a * (0.72 + 0.28 * rnd())})`; x.beginPath(); x.ellipse(ax + (bx - ax) * j / n + (rnd() - 0.5) * r * 0.25, ay + (by - ay) * j / n, r, r * 0.9, 0, 0, TAU); x.fill(); } } };
  const trunk = (cx, base, h, lean, bend, w) => { const at = (u) => [cx + lean * u * u + Math.sin(u * 4.2 + bend) * bend * 5 * u, base - h * u]; const P = []; for (let i = 0; i <= 14; i++) P.push(at(i / 14)); stroke(P, w, w * 0.32, 0.88); return at; };
  const shadow = (cx, base) => blob(cx + 10, base - 3, 58, 11, [40, 44, 42], 0.26);
  // a pad of pine needles: a wash of colour, then fans of short strokes standing on it
  const pad = (px, py, rw, rh, dark) => {
    const col = pickOf(S.leaf); blob(px, py, rw * 1.12, rh * 1.35, col, S.snow ? 0.45 : 0.62); blob(px - rw * 0.15, py + rh * 0.35, rw * 0.8, rh * 0.7, [38, 52, 50], 0.28);
    x.lineCap = 'round';
    for (let i = 0; i < rw * (S.snow ? 0.9 : 1.5); i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()), sx = px + Math.cos(a) * rw * r, sy = py + Math.sin(a) * rh * r * 0.8; x.strokeStyle = rnd() < 0.6 ? `rgba(26,34,34,${0.5 + rnd() * 0.35})` : rgba(col, 0.9); x.lineWidth = 1.1 + rnd() * 0.7; for (let k = -1; k <= 1; k++) { x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + k * 4.2 + (rnd() - 0.5) * 2, sy - 5 - rnd() * 4 + Math.abs(k) * 2); x.stroke(); } }
    if (S.snow && dark !== false) { blob(px, py - rh * 0.55, rw * 1.02, rh * 0.95, [246, 249, 252], 1); blob(px - rw * 0.2, py - rh * 0.8, rw * 0.7, rh * 0.7, [255, 255, 255], 1); }
  };
  const pine = (ox, tall) => {
    const cx = ox + 128 + (rnd() - 0.5) * 22, h = tall ? 196 : 150 + rnd() * 22, lean = (rnd() - 0.5) * (tall ? 24 : 78), at = trunk(cx, 246, h, lean, (rnd() - 0.5) * 3, tall ? 6.4 : 7.6), n = tall ? 6 : 5;
    shadow(cx, 246);
    const pads = [];
    for (let j = 0; j < n; j++) { const u = 0.40 + 0.52 * j / n + rnd() * 0.03, [bx, by] = at(u), d = (j % 2 ? 1 : -1) * (0.75 + rnd() * 0.4), len = (tall ? 32 : 46) * (1.15 - u * 0.7) * (0.8 + rnd() * 0.5), ex = bx + d * len, ey = by - 5 - rnd() * 9; stroke([[bx, by], [bx + d * len * 0.5, by - 8], [ex, ey]], 3.2, 1.3, 0.85); pads.push([ex + d * 4, ey - 4, 27 + rnd() * 17 - u * 6, 9 + rnd() * 4]); }
    const [tx, ty] = at(1); pads.push([tx, ty - 2, 25 + rnd() * 9, 11]);
    pads.forEach((q) => pad(...q));
  };
  // a broad-leaved tree: forked branches under a cloud of dotted leaves (blossom in spring, bare and snowy in winter)
  const broad = (ox, wide) => {
    const cx = ox + 128 + (rnd() - 0.5) * 18, at = trunk(cx, 246, 104, (rnd() - 0.5) * 34, (rnd() - 0.5) * 3, 6.8), tips = [];
    shadow(cx, 246);
    const fork = (px, py, a, len, w, d) => { const ex = px + Math.cos(a) * len, ey = py + Math.sin(a) * len, mx = (px + ex) / 2 + (rnd() - 0.5) * len * 0.3, my = (py + ey) / 2; stroke([[px, py], [mx, my], [ex, ey]], w, w * 0.55, 0.86); if (d <= 0) { tips.push([ex, ey]); return; } const k = 2 + (rnd() < 0.4 ? 1 : 0); for (let i = 0; i < k; i++) fork(ex, ey, a + (i - (k - 1) / 2) * (0.62 + rnd() * 0.3) + (rnd() - 0.5) * 0.25, len * (0.66 + rnd() * 0.2), w * 0.58, d - 1); };
    for (const u of [0.62, 0.82, 1]) { const [bx, by] = at(u); for (const s of u === 1 ? [0] : [-1, 1]) fork(bx, by, -Math.PI / 2 + s * (0.85 + rnd() * 0.3) * (wide ? 1.15 : 0.9), 30 + rnd() * 10, 3.6, S.leaf2.length ? 1 : 2); }
    if (!S.leaf2.length) { for (const [px, py] of tips) if (rnd() < 0.8) blob(px, py - 1, 6 + rnd() * 4, 2.6, [252, 252, 253], 0.95); return; }
    for (const [px, py] of tips) blob(px, py, 26 + rnd() * 8, 20 + rnd() * 6, S.leaf2[1], S.blossom ? 0.34 : 0.55);
    for (const [px, py] of tips) for (let i = 0; i < (S.blossom ? 40 : 46); i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()), sx = px + Math.cos(a) * 29 * r, sy = py + Math.sin(a) * 22 * r, q = 2.1 + rnd() * 2.6; x.fillStyle = rgba(sy > py + 6 && !S.blossom ? S.leaf2[2] : pickOf(S.leaf2), 0.62 + rnd() * 0.36); x.beginPath(); x.ellipse(sx, sy, q, q * (S.blossom ? 0.95 : 0.62), rnd() * 3, 0, TAU); x.fill(); if (S.blossom && rnd() < 0.3) { x.fillStyle = 'rgba(255,248,244,.95)'; x.beginPath(); x.arc(sx, sy - 0.6, q * 0.5, 0, TAU); x.fill(); } }
    x.strokeStyle = 'rgba(30,30,30,.42)'; x.lineWidth = 1; for (const [px, py] of tips) for (let i = 0; i < 5; i++) { const sx = px + (rnd() - 0.5) * 40, sy = py + (rnd() - 0.5) * 28; x.beginPath(); x.arc(sx, sy, 2.6, rnd() * 3, rnd() * 3 + 2.4); x.stroke(); }
  };
  // a willow: strands falling from a leaning crown
  const willow = (ox) => {
    const cx = ox + 120, at = trunk(cx, 246, 128, 30, 1.6, 7), col = S.leaf2.length ? (S.blossom ? [128, 152, 84] : S.leaf2[0]) : [92, 92, 90];
    shadow(cx, 246);
    for (let j = 0; j < 46; j++) { const [bx, by] = at(0.72 + rnd() * 0.28), d = (rnd() - 0.5) * 2, sx = bx + d * 34, sy = by - 16 - rnd() * 14 + Math.abs(d) * 14, len = 58 + rnd() * 58, sway = d * 26; x.strokeStyle = `rgba(${col[0] * 0.55 | 0},${col[1] * 0.55 | 0},${col[2] * 0.55 | 0},.55)`; x.lineWidth = 1; x.beginPath(); x.moveTo(bx, by); x.quadraticCurveTo(sx, sy - 12, sx + sway, sy + len); x.stroke(); if (S.leaf2.length) for (let k = 0.25; k < 1; k += 0.075) { const v = 1 - k, qx = v * v * bx + 2 * v * k * sx + k * k * (sx + sway), qy = v * v * by + 2 * v * k * (sy - 12) + k * k * (sy + len); x.fillStyle = rgba(col, 0.5 + rnd() * 0.4); x.beginPath(); x.ellipse(qx + (rnd() - 0.5) * 3, qy, 1.5, 4.2, d * -0.3, 0, TAU); x.fill(); } }
  };
  for (let k = 0; k < TREE_KINDS; k++) { x.save(); x.beginPath(); x.rect(k * CW, 0, CW, CW); x.clip(); if (k < 4) pine(k * CW, k === 1 || k === 3); else if (k < 7) broad(k * CW, k === 5); else willow(k * CW); x.restore(); }
  if (old) { old.needsUpdate = true; return old; }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; return tex;
}
// which sprite stands where: pines hold the mountains, broad-leaved trees the plain and the woods, a willow the river bank
export const treeKind = (rnd, where) => { const r = rnd(); if (where === 'bank') return r < 0.6 ? 7 : 4 + ((r * 97) % 3 | 0); if (where === 'rock') return r < 0.88 ? (r * 97) % 4 | 0 : 6; if (where === 'wood') return r < 0.52 ? (r * 97) % 4 | 0 : 4 + ((r * 97) % 3 | 0); return r < 0.45 ? (r * 97) % 4 | 0 : 4 + ((r * 97) % 3 | 0); };
export function treeMaterial(tex) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { map: { value: tex }, uT: { value: 0 } },
    // the crown leans a little in the wind; aThin lets the crowns over a fight grow thin, so the soldiers under them are seen
    vertexShader: `attribute float aVar; attribute float aThin; uniform float uT; varying vec2 vUv; varying float vThin; void main(){ vUv = vec2((uv.x*0.992 + 0.004 + aVar)/${TREE_KINDS}.0, uv.y); vThin = aThin;
      vec4 w = instanceMatrix*vec4(0.0, 0.0, 0.0, 1.0), c = modelViewMatrix*w; float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz);
      float sway = (sin(uT*0.9 + w.x*0.13 + w.z*0.07) + 0.4*sin(uT*2.3 + w.x*0.5))*0.035*position.y*position.y;
      c.xy += (position.xy + vec2(sway, 0.0))*vec2(sx, sy); gl_Position = projectionMatrix*c; }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying float vThin; void main(){ vec4 t = texture2D(map, vUv, -0.6); t.a *= mix(1.0, 0.36, vThin); if (t.a < 0.04) discard; gl_FragColor = t;
      #include <colorspace_fragment>
    }`
  });
}

// ===================================================================== the distance beyond the far edge
export function farRange(key, old) {
  const c = old ? old.image : document.createElement('canvas'); c.width = 2048; c.height = 384; const x = c.getContext('2d'), n = makeNoise(77), S = SEASONS[key], q = S.top.map((v) => v * 255 * 0.62 | 0);
  x.clearRect(0, 0, 2048, 384);
  [[0.36, 150, 125, 0.0045], [0.50, 215, 110, 0.0062], [0.66, 285, 84, 0.0095]].forEach(([a, base, amp, f], li) => {
    const ridge = (px) => base - amp * (Math.pow(n(px * f + li * 9, li * 2.3), 1.4) * 1.05 + n(px * f * 4.1, li * 3 + 7) * 0.22 + n(px * f * 13, li * 5 + 1) * 0.06);
    const g = x.createLinearGradient(0, base - amp, 0, base + 70); g.addColorStop(0, `rgba(${q},${a})`); g.addColorStop(0.45, `rgba(${q},${a * 0.45})`); g.addColorStop(1, `rgba(${q},0)`);
    x.fillStyle = g; x.beginPath(); x.moveTo(0, 384); for (let px = 0; px <= 2048; px += 3) x.lineTo(px, ridge(px)); x.lineTo(2048, 384); x.closePath(); x.fill();
    x.strokeStyle = `rgba(32,31,35,${0.12 + li * 0.07})`; x.lineWidth = 1.4; x.beginPath(); for (let px = 0; px <= 2048; px += 3) { if (n(px * 0.02, li + 40) < 0.4) x.moveTo(px, ridge(px)); else x.lineTo(px, ridge(px)); } x.stroke();
    if (S.snow) for (let px = 0; px < 2048; px += 3) { const d = 14 + 40 * n(px * 0.03, li + 60), s0 = ridge(px) + 2, sg = x.createLinearGradient(0, s0, 0, s0 + d); sg.addColorStop(0, 'rgba(246,249,252,.55)'); sg.addColorStop(1, 'rgba(246,249,252,0)'); x.fillStyle = sg; x.fillRect(px, s0, 3, d); }
  });
  if (old) { old.needsUpdate = true; return old; }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

// ===================================================================== the air: petals, leaves, snow, summer motes
// every fleck's path is a function of time in the vertex shader, so the air costs the processor nothing
const AIRMAX = 120;
export function makeAir() {
  const r = mulberry32(5), g = new THREE.BufferGeometry(), P = new Float32Array(AIRMAX * 3), R = new Float32Array(AIRMAX * 2);
  for (let i = 0; i < AIRMAX; i++) { P[i * 3] = r(); P[i * 3 + 1] = r(); P[i * 3 + 2] = r(); R[i * 2] = r(); R[i * 2 + 1] = r(); }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.BufferAttribute(R, 2));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uScale: { value: 400 }, uKind: { value: 0 }, uCol: { value: new THREE.Color() }, uFall: { value: 1 }, uDrift: { value: 1 }, uSize: { value: 1 }, uA: { value: 1 } },
    vertexShader: `attribute vec2 aR; uniform float uT, uScale, uFall, uDrift, uSize; varying float vS; varying float vC; varying float vA; varying float vN;
      void main(){ float up = 17.0, y = mod(position.y*up - uT*uFall*(0.7 + 0.6*aR.x), up), ph = aR.y*6.283;
        vec3 q = vec3(mod(position.x*210.0 + uT*uDrift*(0.6 + 0.8*aR.y) + sin(uT*0.8 + ph)*2.2, 210.0) - 105.0, y - 0.5, position.z*104.0 - 52.0 + sin(uT*0.6 + ph*1.7)*1.6);
        vec4 mv = modelViewMatrix*vec4(q, 1.0); float a = ph + uT*(0.7 + 1.4*aR.x); vC = cos(a); vS = sin(a); vN = aR.x; vA = smoothstep(0.0, 1.5, y)*smoothstep(up, up - 4.0, y);
        gl_PointSize = max(2.0, uSize*(0.7 + 0.6*aR.x)*uScale/-mv.z*2.0); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform float uKind; uniform vec3 uCol; uniform float uA; uniform float uT; varying float vS; varying float vC; varying float vA; varying float vN;
      void main(){ vec2 p = gl_PointCoord*2.0 - 1.0; p = vec2(p.x*vC - p.y*vS, p.x*vS + p.y*vC); float a = 0.0; vec3 c = uCol;
        if (uKind < 0.5) { p.y /= 0.35 + 0.5*abs(vS); float r = length(p*vec2(1.0, 1.25)); a = 1.0 - smoothstep(0.62, 0.8, r); c = mix(uCol, vec3(1.0, 0.93, 0.92), smoothstep(-0.6, 0.7, p.x)); a *= 0.9; }
        else if (uKind < 1.5) { p.y /= 0.4 + 0.5*abs(vC); float w = 0.5*(1.0 - p.x*p.x); a = 1.0 - smoothstep(w - 0.12, w + 0.02, abs(p.y)); c = uCol*(0.75 + 0.6*vN); a *= 0.88*(1.0 - 0.5*(1.0 - smoothstep(0.0, 0.09, abs(p.y)))); }
        else if (uKind < 2.5) { a = (1.0 - smoothstep(0.25, 0.9, length(p)))*0.95; }
        else { a = (1.0 - smoothstep(0.1, 0.9, length(p)))*0.55*(0.6 + 0.4*sin(uT*1.4 + vN*40.0)); }
        a *= vA*uA; if (a < 0.02) discard; gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
      }`
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 6;
  pts.userData.season = (key, few) => { const a = SEASONS[key].air, u = m.uniforms; u.uKind.value = a.kind; u.uCol.value.copy(srgb(a.col)); u.uFall.value = a.fall; u.uDrift.value = a.drift; u.uSize.value = a.size; g.setDrawRange(0, Math.round(a.n * (few ? 0.6 : 1))); };
  return pts;
}

// ===================================================================== geese crossing the far sky, now and then
export function makeGeese() {
  const v = [], w = [], r = mulberry32(12);
  for (let i = 0; i < 9; i++) { const k = Math.ceil(i / 2), s = i % 2 ? 1 : -1, x = -k * 2.5 + r() * 0.6, y = s * k * 1.15 + r() * 0.5, ph = r() * 1.2; for (const d of [-1, 1]) { for (const [dx, dy, e] of [[0.55, 0, 0], [-0.35, 0, 0], [-0.45, d, 1]]) { v.push(x + dx * 0.9, y, 0); w.push(d * e, ph + k * 0.35, dy === 0 ? 0 : 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uA: { value: 0 } },
    vertexShader: 'attribute vec3 aW; uniform float uT; void main(){ float f = sin(uT*5.2 - aW.y*2.0); vec3 p = position; p.x -= aW.z*0.35; p.y += aW.z*(aW.x*0.55 + f*0.95); gl_Position = projectionMatrix*modelViewMatrix*vec4(p, 1.0); }',
    fragmentShader: 'uniform float uA; void main(){ gl_FragColor = vec4(0.03, 0.03, 0.035, uA); }' });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.visible = false; o.userData = { at: 9, x: 0, dir: 1 };
  // a flight every half a minute or so, from one side to the other
  o.userData.step = (dt, t) => { const u = o.userData; m.uniforms.uT.value = t; if (!o.visible) { u.at -= dt; if (u.at <= 0) { u.dir = r() < 0.5 ? 1 : -1; u.x = -u.dir * 96; u.y = r() * 3; o.visible = true; } return; } u.x += u.dir * dt * 6.5; o.position.set(u.x, u.y + Math.sin(t * 0.4) * 0.8 + 9, -H / 20 - 8); o.scale.set(u.dir * 1.15, 1.15, 1); m.uniforms.uA.value = 0.62 * Math.max(0, Math.min(1, (96 - Math.abs(u.x)) / 26)); if (Math.abs(u.x) > 97) { o.visible = false; u.at = 24 + r() * 26; } };
  return o;
}

// ===================================================================== marks of a fight: ink on the paper, strokes in the air
// one instanced sheet of quads for both: kind 0 a blot that soaks in and dries over some seconds, kind 1 a quick cut of the brush
const MARKS = 260;
export function makeMarks(groundAt) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const A = new Float32Array(MARKS * 4), B = new Float32Array(MARKS * 4), C = new Float32Array(MARKS * 3).fill(0), at = [A, B, C].map((d, i) => { const b = new THREE.InstancedBufferAttribute(d, i === 2 ? 3 : 4); b.setUsage(THREE.DynamicDrawUsage); return b; });
  for (let i = 0; i < MARKS; i++) B[i * 4 + 2] = -99;
  g.setAttribute('aP', at[0]); g.setAttribute('aQ', at[1]); g.setAttribute('aC', at[2]); g.instanceCount = MARKS;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 } }, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: `attribute vec4 aP; attribute vec4 aQ; attribute vec3 aC; uniform float uT; varying vec2 vUv; varying vec3 vC; varying float vK; varying float vL; varying float vSd;
      void main(){ vUv = uv; vC = aC; vK = aQ.w; vSd = aP.w; float life = vK < 0.5 ? 9.0 : 0.26; vL = (uT - aQ.z)/life; if (vL < 0.0 || vL > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float s = aQ.y, c = cos(aQ.x), d = sin(aQ.x); vec2 p = position.xy*s; if (vK < 0.5) p *= 0.72 + 0.28*(1.0 - exp(-vL*30.0)); else p *= vec2(1.0, 0.34);
        p = vec2(p.x*c - p.y*d, p.x*d + p.y*c);
        vec4 mv; if (vK < 0.5) mv = modelViewMatrix*vec4(aP.x + p.x, aP.y, aP.z - p.y, 1.0); else { mv = modelViewMatrix*vec4(aP.xyz, 1.0); mv.xy += p; } gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vC; varying float vK; varying float vL; varying float vSd;
      float hs(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.0 - 2.0*f); return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), u.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + 1.0), u.x), u.y); }
      void main(){ vec2 p = vUv*2.0 - 1.0; float A;
        if (vK < 0.5) { float a = atan(p.y, p.x), r = length(p), e = 0.50 + 0.30*vn(vec2(a*1.6 + vSd*9.0, vSd*31.0)) + 0.13*vn(vec2(a*5.0 + 3.0, vSd*17.0)); A = 1.0 - smoothstep(e - 0.10, e, r); A *= 0.66 + 0.34*smoothstep(e - 0.32, e - 0.04, r); float sp = smoothstep(0.80, 0.86, vn(p*5.0 + vSd*50.0))*(1.0 - smoothstep(0.75, 0.98, r)); A = max(A, sp*0.8); A *= 0.44*(1.0 - smoothstep(0.35, 1.0, vL)); }
        else { float x = p.x, w = (1.0 - x*x)*(0.42 + 0.3*vn(vec2(x*7.0, vSd*40.0))); float y = p.y + (x*x - 0.4)*0.55; A = 1.0 - smoothstep(w*0.55, w, abs(y)); A *= smoothstep(-1.2, -0.4, vL*4.2 - 1.2 - x)*(1.0 - smoothstep(0.45, 1.0, vL))*(0.55 + 0.45*vn(vec2(x*2.0, p.y*16.0))); }
        if (A < 0.015) discard; gl_FragColor = vec4(vC, A);
        #include <colorspace_fragment>
      }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 1; let head = 0;
  o.userData.add = (kind, X, Y, Z, size, ang, col, t) => { const i = head; head = (head + 1) % MARKS; A.set([X, Y, Z, Math.random()], i * 4); B.set([ang, size, t, kind], i * 4); C.set([col.r, col.g, col.b], i * 3); at.forEach((b) => { b.needsUpdate = true; }); };
  o.userData.clear = () => { for (let i = 0; i < MARKS; i++) B[i * 4 + 2] = -99; at[1].needsUpdate = true; };
  return o;
}

// ===================================================================== the brush coming down: what a big moment does to the paper
// one instanced sheet of quads lying on the ground, drawn in one call, each instance worked out from its age alone:
//   SOAK  a seal pressed, a banner raised: the ink runs out into the paper, darkest along its wet edge, and dries
//   WAVE  a dry brush swung round once, pushed outwards and torn as it goes
//   BURST ink flung from a point: tapering strokes, a bead at the end of each
export const SOAK = 0, WAVE = 1, BURST = 2;
const IMPACTS = 28, IMPACT_LIFE = [2.6, 0.9, 1.5];
export function makeImpacts() {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const A = new Float32Array(IMPACTS * 4), B = new Float32Array(IMPACTS * 4), C = new Float32Array(IMPACTS * 3), at = [A, B, C].map((d, i) => { const b = new THREE.InstancedBufferAttribute(d, i === 2 ? 3 : 4); b.setUsage(THREE.DynamicDrawUsage); return b; });
  const clear = () => { for (let i = 0; i < IMPACTS; i++) B[i * 4 + 1] = -99; at[1].needsUpdate = true; }; clear();
  g.setAttribute('aP', at[0]); g.setAttribute('aQ', at[1]); g.setAttribute('aC', at[2]); g.instanceCount = IMPACTS;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } }, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: `attribute vec4 aP; attribute vec4 aQ; attribute vec3 aC; uniform float uT; varying vec2 vP; varying vec3 vC; varying float vK; varying float vL; varying float vSd;
      void main(){ vP = uv*2.0 - 1.0; vC = aC; vK = aQ.w; vSd = aP.w; vL = (uT - aQ.y)/aQ.z; if (vL < 0.0 || vL > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        gl_Position = projectionMatrix*modelViewMatrix*vec4(aP.x + position.x*aQ.x, aP.y, aP.z - position.y*aQ.x, 1.0); }`,
    fragmentShader: `varying vec2 vP; varying vec3 vC; varying float vK; varying float vL; varying float vSd;
      float hs(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.0 - 2.0*f); return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), u.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + 1.0), u.x), u.y); }
      void main(){ float r = length(vP); if (r > 1.0) discard; vec2 d = vP/max(r, 0.001); float s = vSd*37.0, A;
        if (vK < 0.5) { float go = 1.0 - exp(-vL*7.0), e = (0.30 + 0.52*go)*(0.78 + 0.34*vn(d*1.7 + s) + 0.16*vn(d*6.0 + s));
          float wet = exp(-pow((r - e*0.93)/0.055, 2.0)); A = (1.0 - smoothstep(e - 0.05, e + 0.02, r))*(0.20 + 0.16*vn(vP*7.0 + s)) + wet*0.34; A *= (1.0 - smoothstep(0.30, 1.0, vL)); }
        else if (vK < 1.5) { float go = 1.0 - pow(1.0 - vL, 2.6), R = 0.16 + 0.74*go, w = 0.13*(1.0 - 0.75*vL)*(0.6 + 0.7*vn(d*1.5 + s)), x = (r - R + 0.05*(vn(d*2.2 + s) - 0.5))/w;
          float hair = smoothstep(0.18 + 0.45*vL, 0.72, vn(vec2(r*46.0, dot(d, vec2(2.0, 1.3)) + s))); A = smoothstep(1.0, 0.25, abs(x))*mix(1.0, hair, 0.45 + 0.55*vL)*(1.0 - smoothstep(0.35, 1.0, vL))*0.72; }
        else { float n = 13.0, u = (atan(d.y, d.x)/6.28318 + 0.5)*n, id = floor(u), h = hs(vec2(id + 1.0, s)), h2 = hs(vec2(id + 7.0, s + 3.0)), c = (fract(u) - 0.5 - (h2 - 0.5)*0.5)*6.28318/n*r;
          float go = 1.0 - exp(-vL*13.0), tip = (0.34 + 0.56*h*h)*go, tail = tip*smoothstep(0.10, 0.75, vL)*0.8, w = 0.05*(0.5 + h2)*(1.0 - smoothstep(0.0, 1.0, r/max(tip, 0.01))*0.85);
          A = (1.0 - smoothstep(w*0.6, w, abs(c)))*step(r, tip)*smoothstep(tail - 0.05, tail + 0.05, r);
          float bead = length(vec2(c, r - tip - 0.03)); A = max(A, 1.0 - smoothstep(0.012 + 0.018*h2, 0.022 + 0.024*h2, bead));
          float heart = (0.24 + 0.10*vn(d*3.0 + s))*go; A = max(A, (1.0 - smoothstep(heart*0.7, heart, r))*0.5); A *= 0.8*(1.0 - smoothstep(0.40, 1.0, vL)); }
        if (A < 0.012) discard; gl_FragColor = vec4(vC, min(A, 1.0));
        #include <colorspace_fragment>
      }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 2; let head = 0;
  o.userData.add = (kind, X, Y, Z, size, col, t) => { const i = head; head = (head + 1) % IMPACTS; A.set([X, Y, Z, Math.random()], i * 4); B.set([size, t, IMPACT_LIFE[kind], kind], i * 4); C.set([col.r, col.g, col.b], i * 3); at.forEach((b) => { b.needsUpdate = true; }); };
  o.userData.clear = clear;
  return o;
}
