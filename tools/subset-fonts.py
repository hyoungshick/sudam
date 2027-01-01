#!/usr/bin/env python3
# Builds the Japanese and Chinese text faces the game carries with it, so a screen reads the same on every device
# instead of borrowing whatever serif that device happens to have. Only the characters the game actually writes are kept.
# Run again after adding ja/zh text (server/fonttest.mjs says when):  python3 tools/subset-fonts.py
# Source: Noto Serif CJK (SIL Open Font License 1.1), Debian/Ubuntu package fonts-noto-cjk. Needs fonttools and brotli.
import pathlib
from fontTools import subset
from fontTools.ttLib import TTCollection

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = '/usr/share/fonts/opentype/noto/NotoSerifCJK-%s.ttc'
WIDE = [(0x2000, 0x206F), (0x3000, 0x30FF), (0x3400, 0x9FFF), (0xF900, 0xFAFF), (0xFF00, 0xFFEF)]
LANG_FILES = {'ja': ('src/lang/ja.js', 'Sudam Serif JP', 'Noto Serif CJK JP', 'jp'),
              'zh': ('src/lang/zh.js', 'Sudam Serif SC', 'Noto Serif CJK SC', 'sc')}

def wide(path):
    return {ord(c) for c in path.read_text(encoding='utf-8') if any(a <= ord(c) <= b for a, b in WIDE)}

def ranges(cps):
    out = []
    for c in sorted(cps):
        if out and c == out[-1][1] + 1: out[-1][1] = c
        else: out.append([c, c])
    return ','.join('U+%x' % a if a == b else 'U+%x-%x' % (a, b) for a, b in out)

# text written outside the two language files (language names, seals, the rulebook's pictures) goes into both faces
others = [p for p in sorted(ROOT.glob('src/*.js')) + [ROOT / 'index.html', ROOT / 'privacy.html']]
shared = set().union(*(wide(p) for p in others))
css = ['/* made by tools/subset-fonts.py: do not edit by hand */']
for lang, (file, family, source, tag) in LANG_FILES.items():
    want = shared | wide(ROOT / file)
    if lang == 'ja': want |= set(range(0x3041, 0x30FF))  # all kana, for names typed by players
    for weight, style in ((400, 'Regular'), (700, 'Bold')):
        font = next(f for f in TTCollection(SRC % style).fonts if f['name'].getDebugName(1) in (source, source + ' ' + style) or f['name'].getDebugName(16) == source)
        cps = sorted(want & set(font.getBestCmap()))
        opts = subset.Options(); opts.flavor = 'woff2'; opts.layout_features = ['*']; opts.name_IDs = ['*']
        s = subset.Subsetter(opts); s.populate(unicodes=cps); s.subset(font)
        name = 'sudam-serif-%s-%d.woff2' % (tag, weight)
        font.flavor = 'woff2'; font.save(ROOT / 'vendor/fonts' / name)
        css.append("@font-face { font-family: '%s'; font-style: normal; font-display: swap; font-weight: %d; src: url(./fonts/%s) format('woff2'); unicode-range: %s; }" % (family, weight, name, ranges(cps)))
        print(name, len(cps), 'glyphs', (ROOT / 'vendor/fonts' / name).stat().st_size // 1024, 'KB')
# Latin letters and digits keep the face the Korean and English screens use
for weight in (400, 700):
    css.append("@font-face { font-family: 'Sudam Latin'; font-style: normal; font-display: swap; font-weight: %d; src: url(./fonts/gowun-batang-latin-%d-normal.woff2) format('woff2'); unicode-range: U+0000-00FF,U+0131,U+0152-0153; }" % (weight, weight))
(ROOT / 'vendor/fonts-cjk.css').write_text('\n'.join(css) + '\n', encoding='utf-8')
