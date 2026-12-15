// 둘이서 (online play): the link to the relay and the packing of a board for the wire. One of the two devices (the 판주)
// runs the game; it sends the board 15 times a second and the other device draws it and sends its hand back.
// docs/ONLINE_DESIGN.md has the whole plan.
export const NET_VERSION = 1;

export function openLink(url, on) {
  const ws = new WebSocket(url); ws.binaryType = 'arraybuffer';
  ws.onmessage = (e) => { if (typeof e.data === 'string') { let m = null; try { m = JSON.parse(e.data); } catch (_) { return; } on.text(m); } else on.bin(e.data); };
  ws.onclose = () => { if (on.close) on.close(); }; ws.onerror = () => { if (on.error) on.error(); };
  return { send: (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }, sendBin: (b) => { if (ws.readyState === 1) ws.send(b); }, close: () => ws.close(), get open() { return ws.readyState === 1; } };
}

// A board on the wire: [u32 length of head][head, JSON in UTF-8][u16 soldiers][8 bytes each][u8 has land][land, one byte a cell]
// A soldier: number u16, x u16 (1/32 of a unit), y u16 (1/64), facing u8, flags u8 (team, fighting, in atari, flashing, on a line, and two bits of what it is doing)
const enc = new TextEncoder(), dec = new TextDecoder();
export function encodeSnap(head, soldiers, land) {
  const hb = enc.encode(JSON.stringify(head)), n = Math.min(soldiers.length, 65535);
  const buf = new ArrayBuffer(4 + hb.length + 2 + n * 8 + 1 + (land ? land.length : 0)), v = new DataView(buf), u8 = new Uint8Array(buf);
  let o = 0; v.setUint32(o, hb.length); o += 4; u8.set(hb, o); o += hb.length; v.setUint16(o, n); o += 2;
  for (let i = 0; i < n; i++) {
    const s = soldiers[i];
    v.setUint16(o, s.id & 0xffff); v.setUint16(o + 2, Math.max(0, Math.min(65535, Math.round(s.x * 32)))); v.setUint16(o + 4, Math.max(0, Math.min(65535, Math.round(s.y * 64))));
    v.setUint8(o + 6, Math.round((((s.yaw % 6.2832) + 6.2832) % 6.2832) / 6.2832 * 255));
    v.setUint8(o + 7, (s.team & 1) | (s.engaged > 0 ? 2 : 0) | (s.atari > 0 ? 4 : 0) | (s.flash > 0 ? 8 : 0) | (s.line ? 16 : 0) | ((s.mode === 'hold' ? 0 : s.mode === 'cmd' ? 1 : s.mode === 'wall' || s.mode === 'guard' ? 2 : 3) << 5));
    o += 8;
  }
  v.setUint8(o, land ? 1 : 0); o += 1;
  if (land) u8.set(new Uint8Array(land.buffer, land.byteOffset, land.length), o);
  return buf;
}
export function decodeSnap(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let o = 0; const hl = v.getUint32(o); o += 4; const head = JSON.parse(dec.decode(u8.subarray(o, o + hl))); o += hl;
  const n = v.getUint16(o); o += 2; const sol = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = v.getUint8(o + 7);
    sol[i] = { id: v.getUint16(o), x: v.getUint16(o + 2) / 32, y: v.getUint16(o + 4) / 64, yaw: v.getUint8(o + 6) / 255 * 6.2832, team: f & 1, eng: !!(f & 2), atari: !!(f & 4), flash: !!(f & 8), line: !!(f & 16), mode: ['hold', 'cmd', 'wall', 'free'][(f >> 5) & 3] };
    o += 8;
  }
  const has = v.getUint8(o); o += 1;
  return { head, sol, land: has ? new Int8Array(buf.slice(o)) : null };
}
