// Board controls share the screen lifetime: a menu covers the HUD but does
// not remove it from the DOM, so focus and a queued click can outlive it.
const assert = require('node:assert/strict');
const BASE = process.env.SUDAM_URL || 'http://127.0.0.1:8231/';
module.exports = async function boardControl(browser, seed = 107) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 650 } });
  const errors = [], cases = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(BASE + '?notitle&nosw&noscene&seed=' + seed, { waitUntil:'domcontentloaded' });
    await page.waitForFunction(() => window.__rtsBooted);
    const start = () => page.evaluate(() => {
      const r = window.__rts;
      r.newGame('ai', true, { opp:r.OPPONENTS[0] });
      r.G.aiOn = false;
    });
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.screen:not(.hidden)')].map(e=>e.id));
    const sound = () => page.evaluate(() => window.__rts.AU.on);
    const check = (name, got, expected) => cases.push({ name, got, expected, ok:JSON.stringify(got)===JSON.stringify(expected) });
    await start();
    const on = await sound();
    await page.click('#btnSound');
    check('fresh board sound',await sound(),!on);
    await page.click('#btnPause');
    check('fresh board pause',await shown(),['pause']);
    // The underlying pause button retains focus. A second, non-repeated
    // keyboard activation must not make pause its own Back destination.
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    check('focused covered pause cannot trap Escape',await shown(),[]);
    await start();
    await page.click('#btnSound');
    await page.keyboard.press('Escape'); // sound retains the focus behind pause
    const focusedSound = await sound();
    await page.keyboard.press('Enter');
    check('focused covered sound cannot change preference',await sound(),focusedSound);
    await page.keyboard.press('Escape');
    check('Escape still resumes from covered focus',await shown(),[]);
    await start();
    await page.click('#btnPause');
    const pausedSound = await sound();
    await page.locator('#btnSound').dispatchEvent('click');
    check('covered sound click does not change preference',await sound(),pausedSound);
    await page.locator('#btnPause').dispatchEvent('click');
    await page.keyboard.press('Escape');
    check('queued covered pause cannot trap Escape',await shown(),[]);
    await start();
    await page.evaluate(() => window.__rts.endGame(0,'score'));
    const endedSound = await sound();
    await page.locator('#btnSound').dispatchEvent('click');
    check('finished board sound click ignored',await sound(),endedSound);
    await page.waitForFunction(() => !document.getElementById('over').classList.contains('hidden'));
    const resultSound = await sound();
    await page.locator('#btnSound').dispatchEvent('click');
    check('result covered sound click ignored',await sound(),resultSound);
    await page.click('#rQuit');
    const titleSound = await sound();
    await page.locator('#btnSound').dispatchEvent('click');
    check('hidden title HUD sound click ignored',await sound(),titleSound);
    await start();
    await page.click('#btnPause');
    await page.click('#pResume');
    check('fresh resume',await shown(),[]);
    const liveSound = await sound();
    await page.click('#btnSound');
    check('fresh sound after replacement',await sound(),!liveSound);
    // A learning exercise has a further board control which can advance
    // the tutorial while the pause sheet covers it. It must obey the same
    // common rule, including its normal activation after resuming.
    await page.evaluate(() => {
      const r = window.__rts;
      r.newGame('ai', true, { scenario:r.SCENARIOS.find(sc=>sc.id==='pz-river') });
      r.G.aiOn = false;
    });
    const hint = () => page.evaluate(() => [!!window.__rts.G.hinted, !!window.__rts.G.hintRequested]);
    await page.click('#btnPause');
    const coveredHint = await hint();
    await page.locator('#btnHint').dispatchEvent('click');
    check('covered hint cannot mutate lesson state',await hint(),coveredHint);
    await page.click('#pResume');
    await page.click('#btnHint');
    check('fresh lesson hint',await hint(),[true,true]);
    // The hidden PC key helper stores its setting on click. A queued event
    // on an invisible board control must not write that preference.
    const keys = () => page.evaluate(() => localStorage.getItem('sudam.pckeys'));
    const beforeKeys = await keys();
    await page.locator('#pcKeys').dispatchEvent('click');
    check('hidden board key helper cannot save preference',await keys(),beforeKeys);
    console.log('board control seed '+seed+': '+JSON.stringify(cases));
    assert.deepEqual(errors,[]);
    assert.ok(cases.every(c=>c.ok),'covered or retired board controls accepted');
  } finally { await page.close(); }
};
if (require.main === module) {
  const { chromium } = require('playwright-core');
  (async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try{await module.exports(browser);}finally{await browser.close();}
  })().catch(e=>{console.error(e);process.exitCode=1;});
}
