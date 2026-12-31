// A sync checkpoint is a journal, not a disposable cache. Reproduce quota/read
// failures around send, acknowledgement, account switch and remote apply.
import assert from 'node:assert/strict';
import { register } from 'node:module';
// Exercise the same common storage path on WebViews without this newer Array API.
delete Array.prototype.findLast;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n) {
  const r=await n(s,c), m=c.parentURL && /[?]checkpoint=[0-9]+/.exec(c.parentURL);
  return m && s.startsWith('.') && r.url.startsWith('file:') && !r.url.includes('?') ? {...r,url:r.url+m[0]} : r;
}`));
const KEY='sudam.sync', K='sudam.opp', S='sudam.scen';
const keys=[S,K,'sudam.best','sudam.scenes','sudam.skip','sudam.learn'];
const rec=w=>w ? {dongi:{w,l:0,s:1}} : {};
const data=(w=0,stars=0)=>Object.fromEntries(keys.map(k=>[k,k===K?rec(w):k===S&&stars?{lesson:stars}:{}]));
const clone=x=>JSON.parse(JSON.stringify(x));
let seq=0;
function fixture({local=6,remote=5,stars=0,serverStars=0,id=1,other=0}={}) {
  const disk=new Map([[KEY,JSON.stringify({id:1,g:7,v:1,base:data(5,stars),held:{}})],[K,JSON.stringify(rec(local))],[S,JSON.stringify(stars?{lesson:stars}:{})]]);
  let denyRead=null,denyWrite=null,afterSave=null,network=0;
  globalThis.localStorage={
    getItem(k){if(denyRead?.(k))throw Error('read denied');return disk.get(k)??null;},
    setItem(k,v){if(denyWrite?.(k,v))throw Error('quota');disk.set(k,String(v));},
    removeItem(k){disk.delete(k);}
  };
  const accounts=new Map([[1,{g:7,v:1,data:data(remote,serverStars),saves:new Set()}],[2,{g:8,v:1,data:data(other),saves:new Set()}]]);
  const acc={player:{id,progress:true},
    async progress(v,g){network++;const r=accounts.get(acc.player.id);return {status:200,g:r.g,v:r.v,...(r.v===v&&r.g===g?{}:{data:clone(r.data)})};},
    async saveProgress(b){network++;const r=accounts.get(acc.player.id);if(r.saves.has(b.save))return {status:200,g:r.g,v:r.v,data:clone(r.data),took:true};
      if(b.g!==r.g||b.v!==r.v)return {status:200,g:r.g,v:r.v,data:clone(r.data),took:false};
      r.data=clone(b.data);r.v++;r.saves.add(b.save);afterSave?.();return {status:200,g:r.g,v:r.v,took:true};}
  };
  let sync;
  const restart=async()=>{sync?.end();const p=await import('../src/progress.js?checkpoint='+ ++seq);sync=p.makeSync(acc,{wait:100000,settle:0});return sync;};
  return {disk,accounts,acc,restart,store:()=>import('../src/store.js?checkpoint='+seq),stop:()=>sync?.end(),writes:f=>{denyWrite=f;},reads:f=>{denyRead=f;},after:f=>{afterSave=f;},
    calls:()=>network, wins:(n=1)=>accounts.get(n).data[K]?.dongi?.w||0,localWins:()=>JSON.parse(disk.get(K)||'{}').dongi?.w||0};
}
const results=[];
async function test(name,fn){let f;try{f=await fn();results.push({name,ok:true});}catch(e){results.push({name,ok:false,msg:e.message});}finally{f?.stop();}}
await test('checkpoint write denied before send',async()=>{
  const f=fixture(), sync=await f.restart(), old=f.disk.get(KEY);
  try{f.writes(k=>k===KEY);await sync.now();assert.deepEqual([f.disk.get(KEY),f.calls()],[old,0]);
    f.writes(null);await (await f.restart()).now();assert.equal(f.wins(),6);assert.equal(f.localWins(),6);return f;
  }finally{f.stop();}
});
await test('acknowledgement checkpoint denied after server accepted',async()=>{
  const f=fixture(),sync=await f.restart();
  try{f.after(()=>f.writes(k=>k===KEY));await sync.now();assert.equal(f.wins(),6);assert.ok(JSON.parse(f.disk.get(KEY)||'{}').sent,'durable request ID must survive lost acknowledgement');
    f.after(null);f.writes(null);await (await f.restart()).now();assert.equal(f.wins(),6);assert.equal(f.localWins(),6);return f;
  }finally{f.stop();}
});
await test('checkpoint denied on account switch',async()=>{
  const f=fixture({id:2,other:3}),sync=await f.restart(),old=f.disk.get(KEY);
  try{f.writes(k=>k===KEY);await sync.now();assert.deepEqual([f.disk.get(KEY),f.calls(),f.localWins()],[old,0,6]);
    f.writes(null);await (await f.restart()).now();assert.deepEqual([f.wins(1),f.wins(2),f.localWins()],[5,3,3]);
    f.acc.player.id=1;await (await f.restart()).now();assert.deepEqual([f.wins(1),f.wins(2),f.localWins()],[6,3,6]);return f;
  }finally{f.stop();}
});
await test('account switch record write denied and reload',async()=>{
  const f=fixture({id:2,other:3,stars:2}),sync=await f.restart();
  try{f.writes(k=>k===K);await sync.now();assert.equal(f.calls(),0,'partial switch must not send the previous account records');assert.equal(f.wins(2),3);
    f.writes(null);await (await f.restart()).now();assert.deepEqual([f.wins(1),f.wins(2),f.localWins()],[5,3,3]);
    f.acc.player.id=1;await (await f.restart()).now();assert.deepEqual([f.wins(1),f.wins(2),f.localWins()],[6,3,6]);return f;
  }finally{f.stop();}
});
await test('read denied for checkpoint or progress is not empty',async()=>{
  const f=fixture(),sync=await f.restart(),old=f.disk.get(KEY);
  try{for(const key of [KEY,K]){f.reads(k=>k===key);await sync.now();assert.deepEqual([f.disk.get(KEY),f.calls(),f.wins()],[old,0,5]);}
    f.reads(null);await (await f.restart()).now();assert.equal(f.wins(),6);return f;
  }finally{f.stop();}
});
await test('remote apply denied after fetched and reload',async()=>{
  const f=fixture({local:5,remote:8,stars:1,serverStars:3}),sync=await f.restart();
  // Force fresh remote version with no local edits. Its records are not all
  // writable at first; a reload must resume application, not upload stale data.
  f.accounts.get(1).v=2;
  try{f.writes(k=>k===K);await sync.now();assert.equal(f.wins(),8);assert.equal(f.localWins(),5);
    f.writes(null);await (await f.restart()).now();assert.deepEqual([f.wins(),f.localWins(),JSON.parse(f.disk.get(S)).lesson],[8,8,3]);return f;
  }finally{f.stop();}
});
await test('successive remote copies do not replay older receipts',async()=>{
  const f=fixture({local:5}),sync=await f.restart();
  try{for(const w of [8,10,12]){const r=f.accounts.get(1);r.v++;r.data=data(w);await sync.now();assert.equal(f.localWins(),w);}
    await sync.now();assert.equal(f.wins(),12);assert.equal(f.localWins(),12);return f;
  }finally{f.stop();}
});
await test('receipt survives ordinary writes before journal acknowledgement',async()=>{
  const f=fixture({local:5,remote:8}),sync=await f.restart();f.accounts.get(1).v=2;
  try{f.writes((k,v)=>k===KEY&&JSON.parse(v).pending?.done.includes(K));await sync.now();assert.equal(f.localWins(),8);
    const store=await f.store(),r=store.loadRecord(K);for(let i=0;i<70;i++){r.dongi.w++;assert.ok(store.saveRecord(K,r));}
    f.writes(null);await (await f.restart()).now();assert.deepEqual([f.wins(),f.localWins()],[78,78]);return f;
  }finally{f.stop();}
});
await test('local write pending during response is not lost',async()=>{
  const f=fixture({local:5,remote:8}),sync=await f.restart();f.accounts.get(1).v=2;
  try{const store=await f.store(),r=store.loadRecord(K),get=f.acc.progress;
    f.acc.progress=async(...a)=>{f.writes(k=>k===K);r.dongi.w++;assert.equal(store.saveRecord(K,r),false);return get(...a);};
    await sync.now();assert.equal(f.wins(),8);assert.equal(f.localWins(),5);
    f.writes(null);f.acc.progress=get;await sync.now();assert.deepEqual([f.wins(),f.localWins()],[9,9]);return f;
  }finally{f.stop();}
});
await test('explicit erase after applied remote record and failed journal acknowledgement',async()=>{
  const f=fixture({local:0,remote:3}),sync=await f.restart();
  f.accounts.get(1).v=2; f.disk.set(KEY,JSON.stringify({id:1,g:7,v:1,base:data(),held:{}}));
  try{f.writes((k,v)=>k===KEY&&JSON.parse(v).pending?.done.includes(K));await sync.now();
    assert.equal(f.localWins(),3);
    (await f.store()).eraseRecord(K);
    f.writes(null);await (await f.restart()).now();
    assert.deepEqual([f.wins(),f.localWins()],[0,0]);return f;
  }finally{f.stop();}
});
await test('reset receipt is shared across windows without restoring prior writes',async()=>{
  const f=fixture({local:0,remote:3}),sync=await f.restart();
  f.accounts.get(1).v=2; f.disk.set(KEY,JSON.stringify({id:1,g:7,v:1,base:data(),held:{}}));
  try{f.writes((k,v)=>k===KEY&&JSON.parse(v).pending?.done.includes(K));await sync.now();
    const other=await import('../src/store.js?checkpoint=999999'), r=other.loadRecord(K);
    r.dongi.w++;assert.ok(other.saveRecord(K,r));
    (await f.store()).eraseRecord(K);other.storeChanged(K);
    assert.deepEqual(r,{});assert.deepEqual(other.storedRecord(K),{});
    f.writes(null);await (await f.restart()).now();assert.deepEqual([f.wins(),f.localWins()],[0,0]);return f;
  }finally{f.stop();}
});
await test('reset write refusal blocks network until the reset is durable',async()=>{
  const f=fixture({local:0,remote:3}),sync=await f.restart();
  f.accounts.get(1).v=2; f.disk.set(KEY,JSON.stringify({id:1,g:7,v:1,base:data(),held:{}}));
  try{f.writes((k,v)=>k===KEY&&JSON.parse(v).pending?.done.includes(K));await sync.now();
    f.writes(k=>k===K);(await f.store()).eraseRecord(K);
    const calls=f.calls();await sync.now();assert.deepEqual([f.calls(),f.wins()],[calls,3]);
    f.writes(null);await sync.now();assert.deepEqual([f.wins(),f.localWins()],[0,0]);return f;
  }finally{f.stop();}
});
await test('a server out of reach or refusing is not asked again on a timer',async()=>{
  const f=fixture(),p=await import('../src/progress.js?checkpoint='+ ++seq),wait=()=>new Promise(r=>setTimeout(r,120));
  for(const status of [0,401,409,429,500]){
    let n=0;const reply=async()=>{n++;if(status===0)throw new Error('network');return {status};};
    const s=p.makeSync({player:{id:1,progress:true},progress:reply,saveProgress:reply},{wait:5,settle:0});
    try{await s.now();await wait();assert.equal(n,1,'status '+status);}finally{s.end();}
  }
  return f;
});
console.log('sync checkpoint regression', JSON.stringify(results));
assert.deepEqual(results.filter(r=>!r.ok),[], 'checkpoint lifetime and recovery');
