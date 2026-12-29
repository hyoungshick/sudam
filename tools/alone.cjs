// A browser check run by itself (node tools/x-smoke.cjs) rather than from tools/browser-smoke.cjs: open Chromium, run, close,
// and leave with status 1 if it failed. mod: the module of the check; run: what it does with the browser
module.exports = (mod, run) => {
  if (require.main !== mod) return;
  const { chromium } = require('playwright-core');
  (async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    try { await run(browser); } finally { await browser.close(); }
  })().catch((e) => { console.error(e); process.exitCode = 1; });
};
