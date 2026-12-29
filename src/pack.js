// A board as text, to be kept on the device while an online game is played (main.js, keepSeat). JSON alone would lose what a
// board is made of: soldiers that a squad and the board both hold (one object, not two copies), typed arrays, maps, sets.
// Every object becomes a numbered node; a value that is an object is written as [its number].
const TYPED = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array };
const text = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
export function pack(root) {
  const nodes = [], num = new Map(), shapes = [], shapeOf = new Map();
  const put = (v) => {
    if (typeof v === 'number') return Number.isInteger(v) ? v : Number.isFinite(v) ? Math.round(v * 1e5) / 1e5 : ['#' + v];
    if (v === undefined || typeof v === 'function') return ['#'];
    if (v === null || typeof v !== 'object') return v;
    if (num.has(v)) return [num.get(v)];
    const id = nodes.length; num.set(v, id); nodes.push(null);
    if (Array.isArray(v)) nodes[id] = ['a', ...v.map(put)];
    else if (ArrayBuffer.isView(v)) nodes[id] = ['t', v.constructor.name, text(v)];
    else if (v instanceof Map) nodes[id] = ['m', ...[...v].flatMap(([k, x]) => [put(k), put(x)])];
    else if (v instanceof Set) nodes[id] = ['s', ...[...v].map(put)];
    else { // objects of one kind (the soldiers) share their list of names
      const keys = Object.keys(v), k = keys.join('\n'); if (!shapeOf.has(k)) { shapeOf.set(k, shapes.length); shapes.push(keys); }
      nodes[id] = ['o', shapeOf.get(k), ...keys.map((x) => put(v[x]))];
    }
    return [id];
  };
  const top = put(root); return JSON.stringify({ top, shapes, nodes });
}
export function unpack(str) {
  const { top, shapes, nodes } = JSON.parse(str);
  const made = nodes.map((n) => {
    if (n[0] === 'a') return new Array(n.length - 1); if (n[0] === 'm') return new Map(); if (n[0] === 's') return new Set(); if (n[0] === 'o') return {};
    const b = Uint8Array.from(atob(n[2]), (c) => c.charCodeAt(0)); return new TYPED[n[1]](b.buffer);
  });
  const get = (v) => (!Array.isArray(v) ? v : typeof v[0] === 'number' ? made[v[0]] : v[0] === '#' ? undefined : Number(v[0].slice(1)));
  nodes.forEach((n, i) => {
    const o = made[i];
    if (n[0] === 'a') for (let k = 1; k < n.length; k++) o[k - 1] = get(n[k]);
    else if (n[0] === 'm') for (let k = 1; k < n.length; k += 2) o.set(get(n[k]), get(n[k + 1]));
    else if (n[0] === 's') for (let k = 1; k < n.length; k++) o.add(get(n[k]));
    else if (n[0] === 'o') shapes[n[1]].forEach((x, k) => { o[x] = get(n[k + 2]); });
  });
  return get(top);
}
