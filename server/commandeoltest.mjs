// Terminating a team's command must retire the finger that owned it.
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
const R = await loadGame('?notitle&nosw&norender&noscene&seed=11');
const down = (id,x,y,t) => R.pressAt(id,x,y,false,...R.scr(x,y),t);
const tap = (id,x,y,t) => { const a=down(id,x,y,t); R.releaseAt(id,false,t+40); return a; };
const failed=[];
for (const role of ['offline','host','guest']) for (const kind of ['charge','failedCharge','directEnd','normal']) for (const dragged of [false,true]) {
  const sent=[];
  if(role==='offline') R.newGame('ai',true,{opp:R.OPPONENTS[0]});
  else {
    R.NET.link={open:true,waiting:0,send:m=>sent.push(m),sendBin(){},close(){}};
    R.netStart(role,11);
  }
  R.G.aiOn=false;
  const tm=R.ME,k=R.G.sides[tm].king,rival=R.G.sides[1-tm].king,x=k.x+(tm?-90:90),y=k.y;
  R.scenarioAPI().group(tm,x,y,6,'hold','drag');
  if(kind==='charge') R.scenarioAPI().group(tm,rival.x+(tm?120:-120),rival.y,6,'hold','attack');
  tap(11,x,y,1000); assert.equal(down(12,x,y,1100),'pick');
  if(dragged) R.moveAt(12,x+(tm?-80:80),y+30);
  assert.ok(R.G.cmds[tm]);
  if(kind==='charge'||kind==='failedCharge'){
    assert.equal(tap(13,rival.x,rival.y,1200),'deny');
    assert.equal(tap(14,rival.x,rival.y,1300),'charge');
  }
  if(kind==='directEnd') R.endCmd(tm,true);
  const state=()=>JSON.stringify({cmd:!!R.G.cmds[tm],order:R.G.stats.cmd,sel:!!R.G.sel,tap:R.G.tap.t,
    learn:localStorage.getItem('sudam.learn'),sent:sent.length,soldiers:R.G.soldiers.map(s=>[s.id,s.mode,s.ax,s.ay,s.march,s.sel])});
  const before=state();
  // Late motion/lift can be delivered in either order, or with no motion.
  if(dragged) R.moveAt(12,x+(tm?-100:100),y+30);
  R.releaseAt(12,false,1360);
  const after=state();
  const stale=kind!=='normal';
  const pass=stale? !JSON.parse(before).cmd && before===after:
    !R.G.cmds[tm] && (dragged ? R.G.stats.cmd===1&&!R.G.sel : R.G.stats.cmd===0&&!!R.G.sel) &&
      (role!=='guest'||sent.at(-1)?.t==='le');
  const label=[role,kind,dragged?'drag':'pick'].join('/');
  console.log('seed 11',label,pass?'ok':'FAIL');
  if(!pass)failed.push({label,before:JSON.parse(before),after:JSON.parse(after)});
}
if(failed.length) console.log(JSON.stringify(failed));
assert.deepEqual(failed.map(x=>x.label),[],'a retired command accepted an old gesture, or a new one failed');

// The remote host receives the same command replacement through netFresh.
// An old client's delayed lift must not resurrect it; a new lead still works.
for(const hasAttackers of [false,true]) {
  R.NET.link={open:true,waiting:0,send(){},sendBin(){},close(){}};
  R.netStart('host',11); R.G.aiOn=false;
  const k=R.G.sides[1].king,e=R.G.sides[0].king;
  R.scenarioAPI().group(1,k.x-90,k.y,6,'hold','remote-band');
  const ids=R.G.soldiers.map(s=>s.id);
  if(hasAttackers) R.scenarioAPI().group(1,e.x+120,e.y,6,'hold','remote-attack');
  const send=(q,m)=>R.netHostInput({g:11,e:0,q,...m});
  send(1,{t:'lead',ids,x:k.x-90,y:k.y,away:1}); assert.ok(R.G.cmds[1]);
  send(2,{t:'chg'}); assert.equal(R.G.cmds[1],null);
  const before=JSON.stringify(R.G.soldiers.map(s=>[s.id,s.mode,s.ax,s.ay,s.march]));
  send(3,{t:'le',x:k.x-500,y:k.y,stay:0});
  assert.equal(JSON.stringify(R.G.soldiers.map(s=>[s.id,s.mode,s.ax,s.ay,s.march])),before);
  send(4,{t:'lead',ids,x:k.x-90,y:k.y,away:1}); assert.ok(R.G.cmds[1]);
  send(5,{t:'le',x:k.x-160,y:k.y,stay:0}); assert.equal(R.G.cmds[1],null);
}
console.log('seed 11 remote host: both charge outcomes and next lead ok');
