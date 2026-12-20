// A guest can reconnect between the host's terminal report and the server's
// recording deadline. The retained seat must still recover the final board.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { startRelay } from './relay.mjs';
import { loadGame } from './host.mjs';
const H=await loadGame('?notitle&nosw&norender&noscene&seed=41');
const O=await loadGame('?notitle&nosw&norender&noscene&seed=41');
const cases=[];
const bound=(promise,label,ms=3000)=>new Promise((resolve,reject)=>{
  const deadline=setTimeout(()=>reject(Error('timeout '+label)),ms);
  promise.then(v=>{clearTimeout(deadline);resolve(v);},e=>{clearTimeout(deadline);reject(e);});
});
async function waitUntil(predicate,label){
  const deadline=performance.now()+3000;
  while(!predicate()){
    if(performance.now()>deadline)throw new Error('timeout '+label);
    await new Promise(r=>setImmediate(r));
  }
}
for (const mode of ['normal','host-ended-first','guest-away-first','silent-replacement','boundary-9999','boundary-10000','boundary-10001','report-10000','report-10001','invalid-report','host-gone','already-recorded']) {
  const realNow=Date.now;let now=realNow();Date.now=()=>now;
  let records=[], resolveRecord;
  const recorded=new Promise(r=>resolveRecord=r);
  const relay=startRelay({port:0,ticket:t=>t==='h'?1:t==='g'?2:0,onStart:()=>1,
    onEnd:(id,result,how,detail)=>{records.push({id,result,how,detail});resolveRecord();}});
  await once(relay,'listening');
  const sockets=[];
  function connect(query) {
    const ws=new WebSocket('ws://127.0.0.1:'+relay.address().port+'/?room=TERM41&v=2&'+query);
    sockets.push(ws);ws.binaryType='arraybuffer';
    const inbox=[];let accept;
    ws.on('message',(data,bin)=>{const msg=bin?data:JSON.parse(data.toString());if(accept){const f=accept;accept=null;f(msg);}else inbox.push(msg);});
    function read(label) {
      return new Promise((res,rej)=>{
        const timer=setTimeout(()=>{accept=null;rej(Error('timeout '+label));},3000);
        const done=x=>{clearTimeout(timer);res(x);};
        if(inbox.length)done(inbox.shift());else accept=done;
      });
    }
    return {ws,read,open:true,waiting:0,send:o=>ws.send(JSON.stringify(o)),sendBin:b=>ws.send(b)};
  }
  async function closeGuest(g) {
    const closed=once(g.ws,'close');g.ws.close();await closed;
    const status=await h.read('peer disconnected');
    assert.ok(['away','gone'].includes(status.s));
    if(status.s==='gone'){H.NET.peerGone=true;H.NET.again='me';} // a rematch click may have raced the disconnect
  }
  let h,g;
  try {
    h=connect('ticket=h&pw=1');assert.equal((await h.read('host joined')).s,'joined');
    g=connect('ticket=g&pw=0');const joined=await g.read('guest joined');assert.equal(joined.s,'joined');
    const [hr,gr]=await Promise.all([h.read('host ready'),g.read('guest ready')]);
    assert.equal(hr.role,'host');assert.equal(gr.role,'guest');
    H.NET.link=h;O.NET.link=g;H.NET.peerGone=false;H.NET.again=null;H.netStart('host',hr.seed);O.netStart('guest',gr.seed);
    H.netHostTick(1);O.netApply(await g.read('initial board'));
    if(mode==='guest-away-first')await closeGuest(g);
    if(mode==='invalid-report') {
      h.send({s:'over'});await waitUntil(()=>relay.playing()===0,'invalid terminal report');
      await closeGuest(g);g=connect('seat='+joined.seat+'&pw=0');
      assert.equal((await g.read('invalid report must not reopen room')).s,'over');
      cases.push({mode,ok:true});continue;
    }
    H.endGame(0,'king');H.netHostTick(1);
    await waitUntil(()=>relay.playing()===0,'host terminal report');
    if(mode!=='guest-away-first'){
      const final=await g.read('terminal board');
      if(mode==='normal'||mode==='already-recorded')O.netApply(final);
      else { // Ensure the server handled the host's report before closure.
        h.send({t:'marker'});assert.equal((await g.read('ordered marker')).t,'marker');
      }
    }
    if (mode.startsWith('report-')) {
      // A contradictory report at the inclusive deadline counts. One just
      // after the deadline cannot turn a settled single report into a dispute.
      const elapsed = Number(mode.split('-')[1]);
      now += elapsed;
      g.send({s:'over',w:1,how:'king'});
      await bound(recorded,'late report deadline');
      assert.equal(records.length,1);
      assert.equal(records[0].result,elapsed===10000?'disputed':'a');
      cases.push({mode,ok:true});continue;
    }
    if(mode==='host-gone'){
      const closed=once(h.ws,'close');h.ws.close();await closed;
      assert.equal((await g.read('host departed')).s,'gone');
      const closedGuest=once(g.ws,'close');g.ws.close();await closedGuest;
      g=connect('seat='+joined.seat+'&pw=0');
      assert.equal((await g.read('terminal recovery without host')).s,'over');
      cases.push({mode,ok:true});continue;
    }
    if(mode==='normal'||mode==='already-recorded'){
      await bound(recorded,'result recording');assert.equal(O.G.over.winner,0);
      if(mode==='already-recorded'){
        await closeGuest(g);g=connect('seat='+joined.seat+'&pw=0');
        assert.deepEqual(await g.read('known result'),{s:'over',result:'a'});
      }
    }else{
      if(mode==='silent-replacement') {
        // The guest's old connection is still registered, so the host has
        // never received 'gone'. A pending invitation must nevertheless be
        // retired for the new seat visit, in the relay and the host UI.
        h.send({s:'again'});assert.equal((await g.read('old invitation')).s,'again');
        H.NET.again='me';assert.equal(H.NET.peerGone,false);
      } else if(mode!=='guest-away-first')await closeGuest(g);
      if(mode.startsWith('boundary-')) now+=Number(mode.split('-')[1]);
      if(mode==='boundary-10001') {
        g=connect('seat='+joined.seat+'&pw=0');
        assert.deepEqual(await g.read('expired seat'),{s:'over',result:'a'},'expired seat receives the recorded result even before the next sweep');
        await bound(recorded,'single report deadline');
        assert.equal(records.length,1);assert.equal(records[0].result,'a');
        cases.push({mode,ok:true});continue;
      }
      g=connect('seat='+joined.seat+'&pw=0');
      const response=await g.read('guest rejoins');
      assert.equal(response.s,'rejoined',mode+' must be allowed to recover a pending terminal board');
      const back=await h.read('host peer back');assert.equal(back.s,'back');
      assert.equal(response.terminal,true);assert.equal(back.terminal,true);
      O.NET.link=g;O.netPeer(response);H.netPeer(back);
      assert.equal(!!H.NET.peerGone,false,'a recovered terminal seat must restore rematch availability');
      assert.equal(H.NET.again,null,'a request from the previous seat visit cannot block a new rematch');
      const request=await h.read('full request');assert.equal(request.t,'full');H.netHostInput(request);
      H.netHostTick(1);O.netApply(await g.read('terminal full'));
      assert.equal(O.G.over.winner,0);assert.equal(O.G.over.how,'king');
      await bound(recorded,'result recording');
    }
    assert.equal(records.length,1);assert.equal(records[0].result,'a');assert.deepEqual(records[0].detail.reports,{a:'a',b:'a'});
    if(mode!=='already-recorded'){
      h.send({s:'again'});assert.equal((await g.read('new rematch invitation')).s,'again');
      g.send({s:'again'});
      const [hn,gn]=await Promise.all([h.read('new host ready'),g.read('new guest ready')]);
      assert.equal(hn.s,'ready');assert.equal(gn.s,'ready');assert.equal(hn.seed,gn.seed);
      assert.equal(records.length,1);
    }
    cases.push({mode,ok:true});
  }catch(e){cases.push({mode,ok:false,message:e.message});}
  finally{Date.now=realNow;for(const s of sockets)s.terminate();await new Promise(r=>relay.close(r));}
}
console.log('terminal rejoin:',JSON.stringify(cases));
assert.ok(cases.every(c=>c.ok));
