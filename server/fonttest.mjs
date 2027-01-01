// The game carries its own Japanese and Chinese faces, cut down to the characters it writes. A new sentence with a
// character they lack would be drawn in whatever the device has, a different face in the middle of a line.
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const css = read('vendor/fonts-cjk.css'), fail = [];
for (const [lang, family, tag] of [['ja', 'Sudam Serif JP', 'jp'], ['zh', 'Sudam Serif SC', 'sc']]) {
  for (const weight of [400, 700]) {
    const face = css.split('\n').find((l) => l.includes(`sudam-serif-${tag}-${weight}.woff2`));
    if (!face || !face.includes(family)) { fail.push(`no ${family} ${weight} face`); continue; }
    const ranges = face.match(/unicode-range: ([^;]+);/)[1].split(',').map((r) => r.slice(2).split('-').map((h) => parseInt(h, 16)));
    const has = (c) => ranges.some(([a, b = a]) => c >= a && c <= b);
    const missing = [...new Set(read(`src/lang/${lang}.js`))].filter((ch) => /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(ch) && !has(ch.codePointAt(0)));
    if (missing.length) fail.push(`${family} ${weight} lacks ${missing.join('')} (run python3 tools/subset-fonts.py)`);
  }
  if (!read('sw.js').includes(`sudam-serif-${tag}-400.woff2`)) fail.push(`${family} is not kept for offline play`);
}
if (fail.length) { console.error(fail.join('\n')); process.exit(1); }
console.log('fonts: every Japanese and Chinese character the game writes is in its own face');
