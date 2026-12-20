// A saved invitation should survive onboarding/sign-in, but not leaving the lobby.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
async function inviteResume(browser, seed=1) {
  const failures = [];
  for (const kind of ['saved', 'dev', 'google', 'restore', 'guardian', 'nick', 'no-invite', 'back']) {
    const page = await browser.newPage({ viewport:{width:1100,height:650} });
    const errors=[]; page.on('pageerror', e=>errors.push(e.message));
    const initial = {saved:'ok',restore:'leaving',guardian:'guardian',nick:'nick'}[kind];
    const player = state=>({id:1,state,nick:'Fixture',nickFree:true,rating:{r:1500,rd:350,games:0},deleteAt:Date.now()+86400000,guardian:{email:'fixture@example.test',until:Date.now()+86400000}});
    const signed = state=>({access:'fixture-access',refresh:'fixture-refresh',player:player(state)});
    let read=0, releaseAuth; const authGate = new Promise(r=>releaseAuth=r);
    try {
      await page.addInitScript(initial=>{
        if(initial) localStorage.setItem('sudam.session',JSON.stringify({refresh:'fixture-refresh'}));
        window.__inviteTickets=0;
        const fetch0=window.fetch;
        window.fetch=(url,...args)=>{if(String(url).endsWith('/ticket'))window.__inviteTickets++;return fetch0(url,...args);};
        window.google={accounts:{id:{initialize(o){window.__inviteGoogle=o.callback;},renderButton(el){const b=document.createElement('button');b.id='fixtureGoogle';b.textContent='Google';b.onclick=()=>window.__inviteGoogle({credential:'fixture-token'});el.appendChild(b);}}}};
      }, initial);
      let links=0;
      await page.routeWebSocket('**/invite-fixture/play?**', ws=>{links++; ws.send(JSON.stringify({s:'joined',seat:'fixture-seat',code:'ABC123'}));});
      await page.route('**/invite-fixture/**',async route=>{
        const path = new URL(route.request().url()).pathname.split('/invite-fixture')[1];
        let json={};
        if(path==='/config')json={v:1,legal:{},dev:true,googleClientId:'fixture-client',guardian:true};
        else if(path==='/auth/refresh')json=signed(initial);
        else if(path==='/auth/nonce')json={nonce:'fixture-nonce'};
        else if(path==='/auth/dev'||path==='/auth/google'){if(kind==='back')await authGate;json=signed('ok');}
        else if(path==='/me')json={player:player(kind==='guardian'&&read++>0?'ok':initial||'ok')};
        else if(path==='/me/restore'||path==='/me/nick')json={player:player('ok')};
        else if(path==='/me/games')json={games:[],record:{rated:{w:0,l:0,d:0},all:{w:0,l:0,d:0}}};
        else if(path==='/rooms')json={rooms:[]};
        else if(path==='/ticket')json={ticket:'fixture-ticket'};
        await route.fulfill({json});
      });
      const invite=kind!=='no-invite';
      await page.goto(BASE+'?notitle&nosw&noscene&seed='+seed+'&api='+encodeURIComponent(new URL('invite-fixture',BASE).href)+(invite?'&room=ABC123':''));
      await page.waitForFunction(()=>window.__rtsBooted&&window.__rts.renderer.info.render.calls>0);
      if(!invite)await page.click('#m2P');
      if(kind==='dev'||kind==='no-invite'||kind==='back'){
        const req=page.waitForRequest(r=>r.url().endsWith('/auth/dev'));
        await page.click('#nDev');await req;
        if(kind==='back'){await page.keyboard.press('Escape');releaseAuth();}
      } else if(kind==='google')await page.click('#fixtureGoogle');
      else if(kind==='restore')await page.click('#nRestore');
      else if(kind==='guardian')await page.click('#nGCheck');
      else if(kind==='nick'){await page.fill('#nNickIn','Fixture');await page.click('#nNickOk');}
      await page.waitForFunction(kind=>window.__rts.ACC?.player?.state==='ok'&&(kind==='back'?!document.querySelector('#title').classList.contains('hidden'):document.querySelector('#nLobby').classList.contains('on')),kind);
      const expected=invite&&kind!=='back';
      const tickets=await page.evaluate(()=>window.__inviteTickets);
      if(tickets!==Number(expected))failures.push({kind,seed,tickets,expected});
      if(expected&&tickets===1){await page.waitForFunction(()=>window.__rts.NET.state==='waiting');if(links!==1||await page.evaluate(()=>window.__rts.NET.code)!=='ABC123')failures.push({kind,seed,links});}
      if(errors.length)failures.push({kind,seed,errors});
    }finally{releaseAuth();await page.close();}
  }
  assert.deepEqual(failures,[],'invitation did not resume exactly once when account became playable');
}
module.exports=inviteResume;
if(require.main===module){const {chromium}=require('playwright-core');(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});try{await inviteResume(b,Number(process.argv[2]||1));console.log('invite resume: 8 cases ok');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});}
