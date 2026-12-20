// A guest must apply a board only when it continues the accepted board,
// or is a complete refresh. A lost or damaged delta cannot be repaired by
// applying later deltas (unchanged soldiers are not sent again).
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
import { decodeSnap, encodeSnap, packLand } from '../src/net.js';
const H = await loadGame('?notitle&nosw&norender&noscene&seed=11');
const O = await loadGame('?notitle&nosw&norender&noscene&seed=11');
let packet, requested = 0, now = 1000;
Object.defineProperty(performance, 'now', { configurable:true, value:()=>now });
H.NET.link = {open:true, waiting:0, send(){}, sendBin(b){packet=b;}};
O.NET.link = {open:true, send(m){if(m.t==='full') requested++; H.netHostInput(m);}};
const board = () => {H.netHostTick(1); return packet;};
const apply = b => {now+=50; try {O.netApply(b); return true;} catch (_) {return false;}};
const state = () => JSON.stringify({n:O.NET.n, gotAt:O.NET.gotAt, time:O.G.timeLeft, over:O.G.over, ids:O.G.soldiers.map(s=>s.id), score:O.G.score, land:[...O.G.settled]});
const failures=[];
for(const kind of ['gap','truncated','bad-header','short-land','duplicate','stale-full','terminal','normal']) {
  H.netStart('host',11); O.netStart('guest',11); requested=0;
  const first=board(); assert.ok(apply(first));
  const old=state();
  const k=H.G.sides[1].king;
  H.scenarioAPI().group(1,k.x-90,k.y,6,'hold','new band');
  const missing=board(), decoded=decodeSnap(missing,H.G.settled.length);
  H.G.timeLeft-=1;
  if(kind==='terminal') H.endGame(0,'king');
  const later=board();
  let ok;
  if(kind==='normal') {
    ok=apply(missing)&&apply(later)&&O.G.soldiers.length===H.G.soldiers.length&&requested===0;
  } else if(kind==='duplicate'||kind==='stale-full') {
    assert.ok(apply(missing)&&apply(later)); const current=state();
    let stale=missing;
    if(kind==='stale-full')stale=encodeSnap({...decoded.head,full:1},[],[],packLand(H.G.settled));
    ok=apply(stale)&&state()===current&&requested===0;
  } else {
    let bad=missing;
    if(kind==='truncated')bad=missing.slice(0,missing.byteLength-2);
    if(kind==='bad-header')bad=encodeSnap({...decoded.head,ki:null},[],[],null);
    if(kind==='short-land')bad=encodeSnap({...decoded.head,full:1},[],[],new Uint8Array([255,1]));
    const noThrow=kind==='gap'||kind==='terminal'||apply(bad);
    const unchanged=state()===old;
    const laterSafe=apply(later)&&state()===old;
    const oneRequest=requested===1;
    // The full reply comes through the same host gate as every other input.
    const recovery=board(), r=decodeSnap(recovery,H.G.settled.length);
    ok=noThrow&&unchanged&&laterSafe&&oneRequest&&!!r.head.full&&apply(recovery)&&O.G.soldiers.length===H.G.soldiers.length&&O.NET.n===H.NET.n&& (kind!=='terminal'||O.G.over?.winner===0);
  }
  console.log('seed 11',kind,ok?'ok':'FAIL');
  if(!ok)failures.push(kind);
}
delete performance.now;
assert.deepEqual(failures,[]);
