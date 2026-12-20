import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
const r = await loadGame('?notitle&nosw&norender&noscene&seed=11');
const i = r.SCENARIOS.findIndex(s => s.id === 'd-board');
r.startScenario(i, true);
const a = r.scenarioAPI();
const key = 'dr.board.1';
r.AU.ctx = { currentTime: 0 }; r.AU.on = true;
for(let j=0;j<100&&!a.heard(key);j++) await new Promise(res=>setTimeout(res,30));
assert.ok(a.heard(key), 'voice index fixture');
r.AU.ctx = null;
// Control only timers started by the test interactions, avoiding scheduling races.
const timers = new Map();
let now = 10000, sequence = 100000;
const st = globalThis.setTimeout, ct = globalThis.clearTimeout;
const originalNow = Object.getOwnPropertyDescriptor(performance,'now');
Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
globalThis.setTimeout = (fn,delay,...args)=>{const id=++sequence;timers.set(id,{at:now+delay,fn:()=>fn(...args)});return id;};
globalThis.clearTimeout = id=>timers.delete(id);
function advance(ms){
  const end=now+ms;
  while(true){
    const item=[...timers.entries()].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
    if(!item) break;
    now=item[1].at; timers.delete(item[0]); item[1].fn();
  }
  now=end;
}
try{
  r.AU.ctx={currentTime:0};r.AU.voiceWait=()=>1;
  a.say(key,{sticky:true,next:true});
  assert.equal(a.speaking(),true);
  const old=r.G;
  r.AU.ctx=null;
  advance(100);
  r.startScenario(i,true);
  assert.notEqual(old,r.G);
  const b=r.scenarioAPI();
  r.AU.ctx={currentTime:0};r.AU.voiceWait=()=>2;
  b.say(key,{sticky:true,next:true});
  assert.equal(b.speaking(),true);
  advance(1100);
  console.log(JSON.stringify({seed:11,oldGameAlive:old.life.alive,newGameAlive:r.G.life.alive,waitingNewLine:b.speaking(),newLine:r.G.tutor?.key??null,trace:['oldGame queued at 10000','restart at 10100','newGame same line queued at 10100','old timeout at 11150','checked at 11200, new line due 12250']}));
  assert.equal(b.speaking(),true,'old match timer removed active new match pending narration');
}finally{
  r.AU.ctx=null;
  globalThis.setTimeout=st;globalThis.clearTimeout=ct;
  if(originalNow)Object.defineProperty(performance,'now',originalNow);else delete performance.now;
}
