#!/usr/bin/env python3
"""Pictures of every sheet, the end of a flight and the table, and a check that nothing is cut off. sheets.py <folder> [width height]"""
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True); W, H = (int(x) for x in (sys.argv[2:4] or (393, 852)))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=R)); threading.Thread(target=srv.serve_forever, daemon=True).start()
BAD = """[...document.querySelectorAll('#lsheet *,#lbase *,#home *,#top *,#deck *')].filter(e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width&&(r.right>innerWidth+1||r.left<-1||(e.scrollWidth>e.clientWidth+2&&c.display!=='inline'&&c.overflowX!=='auto'&&c.overflowX!=='hidden'))}).map(e=>(e.className||e.tagName)+':'+e.textContent.slice(0,24)).slice(0,5)"""
SMALL = """[...document.querySelectorAll('button,input')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&(r.height<43||r.width<43)&&!e.closest('.toc')&&!e.classList.contains('swt')&&!e.closest('.seg')&&!e.classList.contains('die')}).map(e=>(e.dataset.act||e.id)+' '+Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height)).slice(0,6)"""
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome'); errs = []; c = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=2, has_touch=True, service_workers='block', reduced_motion='reduce'); g = c.new_page()
    g.on('pageerror', lambda e: errs.append(str(e))); g.goto(f'http://127.0.0.1:{srv.server_port}/index.html'); g.wait_for_timeout(900)
    def shot(n): g.wait_for_timeout(200); g.screenshot(path=f'{OUT}/{n}.png'); print(n, 'cut off:', g.evaluate(BAD) or '-', 'small buttons:', g.evaluate(SMALL) or '-')
    def sheet(act, n):
        g.evaluate(f"document.querySelector('[data-act={act}]').click()"); shot(n); x = g.locator('#lsheet .x'); x.count() and x.first.click()
    for act, n in (('routes', 'routes'), ('solosheet', 'solo'), ('settings', 'settings'), ('guide', 'guide'), ('lessons', 'lessons'), ('soundsheet', 'sound')): sheet(act, n)
    g.evaluate("document.querySelector('[data-act=routes]').click()"); g.evaluate("document.querySelector('[data-act=make]').click()"); shot('make'); g.locator('#lsheet .x').first.click()
    g.evaluate("document.querySelector('#home').scrollTop=9999"); shot('home-bottom')
    g.evaluate("document.querySelector('[data-act=local]').click()"); g.wait_for_timeout(300); sheet('menu', 'menu'); g.evaluate("__LW.act({t:'roll'})"); g.wait_for_function('!__LW.playing'); shot('pass'); g.evaluate("document.querySelector('[data-act=peek]').click()"); shot('peek')
    for _ in range(140):
        g.wait_for_function('!__LW.playing', timeout=20000)
        if g.evaluate('!!__LW.S.over'): break
        g.evaluate('__LW.act(__LW.AI.choose(__LW.S,0))')
    g.wait_for_timeout(600); shot('over'); g.evaluate("document.querySelector('[data-act=closeover]').click()"); sheet('menu', 'menu-over')
    g.evaluate("document.querySelector('#top [data-act=menu]').click()"); g.evaluate("document.querySelector('#lsheet [data-act=log]').click()"); shot('log'); print('errors:', errs or 'none'); b.close()
