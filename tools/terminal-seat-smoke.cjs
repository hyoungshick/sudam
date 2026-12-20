// A terminal guest replaces a half-open socket before the host hears gone.
// The relay retires the old rematch request; the real result control must
// retire it too, even when peerGone was never set.
const assert = require('node:assert/strict');
const BASE=process.env.SUDAM_URL||'http://127.0.0.1:8231/';
async function terminalSeat(browser){
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.goto(BASE+'?notitle&nosw&noscene&seed=91');
    await page.waitForFunction(()=>window.__rtsBooted&&window.__rts.renderer.info.render.calls>0);
    const result=await page.evaluate(()=>{
      const R=window.__rts,b=document.getElementById('rAgain');
      R.NET.link={open:true,waiting:0,send(){},sendBin(){},close(){}};
      R.NET.kind='friend';R.netStart('host',91);R.NET.again='me';R.NET.peerGone=false;
      R.endGame(0,'king');
      const waiting=b.disabled;
      R.netPeer({s:'back',terminal:true});
      const replaced=!b.disabled&&R.NET.again===null&&R.NET.full;
      R.NET.again='me';R.NET.peerGone=true;
      R.netPeer({s:'back',terminal:true});
      const disconnected=!b.disabled&&!R.NET.peerGone&&R.NET.again===null;
      return{waiting,replaced,disconnected};
    });
    console.log('terminal seat UI seed 91:',JSON.stringify(result));
    assert.deepEqual(result,{waiting:true,replaced:true,disconnected:true});
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
module.exports=terminalSeat;
if(require.main===module){
  const {chromium}=require('playwright-core');
  (async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try{await terminalSeat(b);}finally{await b.close();}
  })().catch(e=>{console.error(e);process.exitCode=1;});
}
