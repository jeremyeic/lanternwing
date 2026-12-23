#!/usr/bin/env python3
"""Look at the game: plays with the computer at phone size and saves pictures. shots.py <folder>"""
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=R)); threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome'); errs = []
    for name, w, h in (('phone', 393, 852), ('small', 360, 640), ('wide', 1180, 820)):
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True, service_workers='block'); g = c.new_page()
        g.on('pageerror', lambda e: errs.append(name + ': ' + str(e))); g.on('console', lambda m: m.type == 'error' and errs.append(name + ': ' + m.text))
        shot = lambda n: g.screenshot(path=f'{OUT}/{name}-{n}.png')
        g.goto(f'http://127.0.0.1:{srv.server_port}/index.html'); g.wait_for_timeout(1200); shot('1-home')
        g.click('[data-act=solosheet]'); g.click('[data-act=solo][data-l="1"]'); g.wait_for_timeout(900); shot('2-talk')
        g.click('[data-act=roll]'); g.wait_for_function('!__LW.playing && __LW.canAct() && __LW.S.phase === "play"', timeout=20000)
        g.click('.mine .die >> nth=1'); g.click('.st-w'); g.wait_for_timeout(250); shot('3-aim'); g.click('[data-act=placeit]')
        for _ in range(60):
            g.wait_for_function('!__LW.playing && (__LW.S.over || __LW.canAct())', timeout=30000)
            if g.evaluate('!!__LW.S.over || __LW.S.bell >= 3'): break
            g.evaluate('__LW.act(__LW.AI.choose(__LW.S, 1))')
        g.wait_for_timeout(500); shot('4-later')
        wide = g.evaluate("[...document.querySelectorAll('#deck *,#top *')].filter(e=>e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).display!=='inline'||e.getBoundingClientRect().right>innerWidth+1).map(e=>e.className||e.tagName).slice(0,8)")
        print(name, 'deck', g.evaluate("Math.round(document.querySelector('#deck').getBoundingClientRect().height)"), 'of', h, 'too wide:', wide, 'state:', g.evaluate('[__LW.S.bell,__LW.S.over,__LW.G.moves.length]')); c.close()
    print('errors:', errs or 'none'); b.close()
