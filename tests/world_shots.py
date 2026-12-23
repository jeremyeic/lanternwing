"""Pictures of the 3D scene in its main states. Run: ../games-ios/.venv/bin/python tests/world_shots.py OUTDIR [sizes] [states]
The app icon: tests/world_shots.py --icon FILE.png (src/icon.png was made this way)"""
import functools, http.server, io, os, sys, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICON = sys.argv[2] if sys.argv[1] == '--icon' else None; OUT = sys.argv[1]
if not ICON: os.makedirs(OUT, exist_ok=True)
VIEW = "{cam: {x: 0, y: 2.5, z: 12, yaw: 0, pitch: 0, f: 1500, cx: 512, cy: 660}, glow: 1.3, plane: {x: .42, y: 2.55, z: 3.2, yaw: 2.5, roll: -.42, nose: .05}}"
SIZES = {'393': (393, 852, 3), '360': (360, 640, 3), '820': (820, 1180, 2), '1180': (1180, 820, 2)}
pick = sys.argv[2].split(',') if len(sys.argv) > 2 and sys.argv[2] else list(SIZES)
states = sys.argv[3].split(',') if len(sys.argv) > 3 and sys.argv[3] else ['home', 'start', 'mid', 'drift3', 'fog', 'lagoon', 'night', 'win', 'boat', 'reef']
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT)); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'])
    if ICON:
        from PIL import Image
        p = b.new_page(viewport={'width': 1024, 'height': 1024}, device_scale_factor=2); p.goto(f'http://127.0.0.1:{port}/tests/world.html?bare&gfx=high'); p.wait_for_function('self.READY')
        p.evaluate(f"(() => {{ W.board(0); W.sync({{...STATES.start, boats: [], straps: 4, bell: 2}}, {{quiet: true}}); W._t.view({VIEW}); W._t.clock(5000); W._t.setTime(20); W._t.step(.016); }})()"); p.wait_for_timeout(300)
        Image.open(io.BytesIO(p.screenshot())).convert('RGB').resize((1024, 1024), Image.LANCZOS).save(ICON); pick = []
    for s in pick:
        w, h, d = SIZES[s]; c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=d); p = c.new_page(); errs = []
        p.on('console', lambda m: errs.append(m.text) if m.type in ('error', 'warning') else None); p.on('pageerror', lambda e: errs.append(str(e)))
        p.goto(f'http://127.0.0.1:{port}/tests/world.html?gfx={os.environ.get("GFX", "high")}'); p.wait_for_function('self.READY', timeout=20000)
        if s == pick[0]: print(p.evaluate("(() => { const g = W._t.gl.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e && g.getParameter(e.UNMASKED_RENDERER_WEBGL); })()"))
        for st in states:
            p.evaluate("""s => { const home = s === 'home'; document.body.classList.toggle('bare', home); home ? W.home(0) : (W.board(0), W.sync(STATES[s], {quiet: true})); W._t.setTime(20); }""", st); p.wait_for_timeout(450); p.screenshot(path=f'{OUT}/{s}-{st}.png')
        print(s, p.evaluate('W._t.info()'), errs[:6]); c.close()
    b.close()
srv.shutdown()
