# Renders tools/og/og.html to assets/og/sudam-og.jpg (1200 x 630), the image shown in link previews.
# Run from the repository root: python3 tools/og/render.py
import subprocess, sys, time
from playwright.sync_api import sync_playwright

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '9031'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome') if len(sys.argv) > 1 else p.chromium.launch()
        pg = b.new_page(viewport={'width': 1200, 'height': 630}, device_scale_factor=1)
        pg.goto('http://localhost:9031/tools/og/og.html')
        pg.evaluate("Promise.all([document.fonts.load('220px \"Nanum Brush Script\"', '수담'), document.fonts.load('34px \"Gowun Batang\"', '실시간 바둑')])")
        pg.wait_for_timeout(800)
        pg.screenshot(path='assets/og/sudam-og.jpg', type='jpeg', quality=88)
        b.close()
finally:
    srv.terminate()
print('assets/og/sudam-og.jpg')
