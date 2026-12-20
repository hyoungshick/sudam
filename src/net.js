// 둘이서 (online play): the link to the relay and the packing of a board for the wire. One of the two devices (the 판주)
// runs the game; it sends the board 15 times a second and the other device draws it and sends its hand back.
// docs/ONLINE_DESIGN.md has the whole plan.
export const NET_VERSION = 2;

export function openLink(url, on) {
  const ws = new WebSocket(url); ws.binaryType = 'arraybuffer';
  // a link that does not open in eight seconds (a network that swallows packets says nothing) is given up, so the caller can try again
  let done = false; const end = () => { if (done) return; done = true; clearTimeout(slow); if (on.close) on.close(); };
  const slow = setTimeout(() => { if (ws.readyState === 0) { try { ws.close(); } catch (_) { /* never opened */ } end(); } }, 8000);
  ws.onopen = () => clearTimeout(slow);
  ws.onmessage = (e) => { if (typeof e.data === 'string') { let m = null; try { m = JSON.parse(e.data); } catch (_) { return; } on.text(m); } else on.bin(e.data); };
  ws.onclose = end; ws.onerror = () => { if (on.error) on.error(); };
  return { send: (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }, sendBin: (b) => { if (ws.readyState === 1) ws.send(b); }, close: () => { clearTimeout(slow); ws.close(); }, get open() { return ws.readyState === 1; },
    // bytes waiting to go out: growing means the other end stopped taking them
    get waiting() { return ws.bufferedAmount; },
    // treat the link as broken now, without waiting for the network to say so
    drop: () => { try { ws.close(); } catch (_) { /* already closing */ } end(); } };
}

// A board on the wire: [u32 length of head][head, JSON in UTF-8][u16 soldiers][8 bytes each][u16 gone][u16 each][u8 has land][land]
// Only soldiers that moved or changed since the last board are sent, and the numbers of those that are gone; the land is
// sent run-length packed, and only when it changed. (The link keeps messages whole and in order, so nothing is lost
// between boards; after a break in the link the 판주 sends everything again, marked full.)
// A soldier: number u16, x u16 (1/32 of a unit), y u16 (1/64), facing u8, flags u8 (team, fighting, in atari, flashing,
// on a line, and two bits of what it is doing)
const enc = new TextEncoder(), dec = new TextDecoder();
export const qx = (s) => Math.max(0, Math.min(65535, Math.round(s.x * 32)));
export const qy = (s) => Math.max(0, Math.min(65535, Math.round(s.y * 64)));
export const qFlags = (s) => (s.team & 1) | (s.engaged > 0 ? 2 : 0) | (s.atari > 0 ? 4 : 0) | (s.flash > 0 ? 8 : 0) | (s.line ? 16 : 0) | ((s.mode === 'hold' ? 0 : s.mode === 'cmd' ? 1 : s.mode === 'wall' || s.mode === 'guard' ? 2 : 3) << 5);
export function packLand(land) { // (value, run) pairs, a run up to 255
  const out = []; let i = 0; const n = land.length;
  while (i < n) { const v = land[i]; let r = 1; while (i + r < n && r < 255 && land[i + r] === v) r++; out.push(v & 255, r); i += r; }
  return Uint8Array.from(out);
}
export function encodeSnap(head, soldiers, gone, land) {
  const hb = enc.encode(JSON.stringify(head)), n = Math.min(soldiers.length, 65535), g = Math.min(gone.length, 65535);
  const buf = new ArrayBuffer(4 + hb.length + 2 + n * 8 + 2 + g * 2 + 1 + (land ? land.length : 0)), v = new DataView(buf), u8 = new Uint8Array(buf);
  let o = 0; v.setUint32(o, hb.length); o += 4; u8.set(hb, o); o += hb.length; v.setUint16(o, n); o += 2;
  for (let i = 0; i < n; i++) {
    const s = soldiers[i];
    v.setUint16(o, s.id & 0xffff); v.setUint16(o + 2, qx(s)); v.setUint16(o + 4, qy(s));
    v.setUint8(o + 6, Math.round((((s.yaw % 6.2832) + 6.2832) % 6.2832) / 6.2832 * 255)); v.setUint8(o + 7, qFlags(s));
    o += 8;
  }
  v.setUint16(o, g); o += 2; for (let i = 0; i < g; i++) { v.setUint16(o, gone[i] & 0xffff); o += 2; }
  v.setUint8(o, land ? 1 : 0); o += 1;
  if (land) u8.set(land, o);
  return buf;
}
export function decodeSnap(buf, landSize) {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let o = 0; const hl = v.getUint32(o); o += 4; const head = JSON.parse(dec.decode(u8.subarray(o, o + hl))); o += hl;
  const n = v.getUint16(o); o += 2; const sol = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = v.getUint8(o + 7);
    sol[i] = { id: v.getUint16(o), x: v.getUint16(o + 2) / 32, y: v.getUint16(o + 4) / 64, yaw: v.getUint8(o + 6) / 255 * 6.2832, team: f & 1, eng: !!(f & 2), atari: !!(f & 4), flash: !!(f & 8), line: !!(f & 16), mode: ['hold', 'cmd', 'wall', 'free'][(f >> 5) & 3] };
    o += 8;
  }
  const g = v.getUint16(o); o += 2; const gone = new Array(g); for (let i = 0; i < g; i++) { gone[i] = v.getUint16(o); o += 2; }
  const has = v.getUint8(o); o += 1; let land = null;
  if (has !== 0 && has !== 1) throw new Error('board land flag');
  if (has) {
    land = new Int8Array(landSize); let c = 0;
    for (; o + 1 < u8.length; o += 2) {
      const val = u8[o] > 127 ? u8[o] - 256 : u8[o], count = u8[o + 1];
      if (!count || c + count > landSize) throw new Error('board land run');
      land.fill(val, c, c + count); c += count;
    }
    if (c !== landSize) throw new Error('incomplete board land');
  }
  if (o !== u8.length) throw new Error('extra board bytes');
  return { head, sol, gone, land };
}

// The wire codec also serves small format tests. At the live match boundary
// validate the whole board before its first mutation (especially a full
// refresh, which would otherwise erase the board before throwing).
export function decodeBoard(buf, landSize) {
  const S = decodeSnap(buf, landSize), h = S.head;
  const record = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const nums = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
  const list = (v, valid) => Array.isArray(v) && v.every(valid);
  const id = n => Number.isSafeInteger(n) && n >= 0;
  const team = n => n === 0 || n === 1;
  const point = q => nums(q, 2);
  const piece = v => record(v) && id(v.id) && team(v.tm);
  const xy = v => Number.isFinite(v.x) && Number.isFinite(v.y);
  const event = e => Array.isArray(e) && typeof e[0] === 'string' &&
    (e[0] !== 'au' || (typeof e[1] === 'string' && Array.isArray(e[2]))) &&
    (e[0] !== 'splash' || nums(e.slice(1), 6)) &&
    (e[0] !== 'cap' || (team(e[1]) && nums(e.slice(2), 5))) &&
    (e[0] !== 'toast' || typeof e[1] === 'string');
  if (!record(h) || !id(h.n) || !h.n || !Number.isFinite(h.tl) ||
      !Number.isFinite(h.cap) || !['ki','hp','pend','cool','score','terr','pri'].every(k => nums(h[k], 2)) ||
      !record(h.holds) || !Object.values(h.holds).every(Number.isFinite) ||
      !list(h.bAdd, b => piece(b) && (b.p ? list(b.p, point) : xy(b))) ||
      !list(h.fAdd, f => piece(f) && xy(f)) || !list(h.bDel, id) || !list(h.fDel, id) ||
      (h.kp !== undefined && !nums(h.kp, 4)) || (h.kg !== undefined && !nums(h.kg, 6)) ||
      (h.kr !== undefined && !nums(h.kr, 2)) || (h.sw !== undefined && !Number.isFinite(h.sw)) ||
      (h.oh !== undefined && !list(h.oh, o => Array.isArray(o) && o.length === 4 && typeof o[0] === 'string' && nums(o.slice(1), 3))) ||
      (h.ev !== undefined && !list(h.ev, event)) ||
      (h.over != null && (!record(h.over) || ![-1,0,1].includes(h.over.w) || typeof h.over.how !== 'string' ||
        (h.over.dead != null && !nums(h.over.dead, 2)))) ||
      (h.full && !S.land)) throw new Error('incomplete board');
  return S;
}
