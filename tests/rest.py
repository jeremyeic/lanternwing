#!/usr/bin/env python3
"""A flight nobody touches must not keep drawing: it slows down after 20 seconds and rests after a minute, and comes back at once with a touch or a move.
The wait is not sat out: age() tells the scene how long ago the last thing happened. 'real' also waits it out once, in a flight between two devices. rest.py [real]
LW_SITE=folder tests the site in another folder."""
import functools, http.server, os, sys, threading, time
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, 'tests'))
from mock_relay import serve_relay
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
site = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=os.environ.get('LW_SITE') or ROOT)); threading.Thread(target=site.serve_forever, daemon=True).start(); rel = serve_relay(0); bad = []
def ok(n, v, d=''): print('ok  ' if v else 'FAIL', n, '' if v else d, flush=True); v or bad.append(n)
# n: pictures, r: calls for a next frame, twice: two pictures in one frame, the second asked for before the first was drawn (two loops side by side). __hold: the computer waits with its move
COUNT = """window.__n=0;window.__r=0;window.__twice=0;{let d=0,at=-1,rs=0;const P=window.WebGL2RenderingContext.prototype,o=P.clear;P.clear=function(...a){d++;return o.apply(this,a);};
const q=window.requestAnimationFrame;window.requestAnimationFrame=f=>{const k=++__r;return q(t=>{const a=d,r=__r;f(t);if(d>a){__n++;if(t===at&&k<=rs)__twice++;at=t;rs=r;}});};}
window.__hold=false;window.__kept=[];{const o=window.setTimeout;window.setTimeout=(f,ms,...a)=>__hold&&typeof f==='function'&&String(f).includes('commit(P.encode(AI.choose')?(__kept.push(f),0):o(f,ms,...a);}
window.__age=ms=>{const t=WORLD._t;if(t.age)t.age(ms);};window.__hide=h=>{Object.defineProperty(document,'hidden',{get:()=>h,configurable:true});document.dispatchEvent(new Event('visibilitychange'));};
window.__shown=()=>{const X=__LW,W=WORLD._t,S=X.S,m=[...document.querySelectorAll('#marks .mk')],at=WORLD.reachAt(S.pos,true);return !W.tw.size&&!W.plays&&W.R.r===S.pos&&W.R.dx===W.D.drift&&W.boats.filter(b=>!b.leave).length===S.boats.reduce((n,b)=>n+b.length,0)&&m.length>0&&m[0].style.top===Math.round(at.y)+'px';};"""
class Dev:
    def __init__(s, b, prefs='{"fx":false,"music":false}', **o):
        s.ctx = b.new_context(viewport={'width': 393, 'height': 852}, service_workers='block', **o); s.errs = []; s.p = s.ctx.new_page(); s.p.on('pageerror', lambda e: s.errs.append(str(e)))
        s.p.add_init_script(COUNT + f"self.__RELAY='http://127.0.0.1:{rel.server_address[1]}';localStorage.getItem('lanternwing.prefs')||localStorage.setItem('lanternwing.prefs','{prefs}')")
        s.p.goto(f'http://127.0.0.1:{site.server_address[1]}/index.html'); s.p.wait_for_function('()=>!!window.__LW'); s.nap(3500)
    def ev(s, x): return s.p.evaluate('()=>{const X=window.__LW;return ' + x + '}')
    def nap(s, ms): s.p.wait_for_timeout(ms)
    def tap(s, q): s.p.evaluate('q=>document.querySelector(q).click()', q)
    def until(s, x, t=10):
        try: s.p.wait_for_function('()=>{const X=window.__LW;return !!(' + x + ')}', timeout=t * 1000); return True
        except Exception: return False
    def rate(s, ms=2000): a, t = s.ev('[__n,__r]'), time.time(); s.nap(ms); z, k = s.ev('[__n,__r]'), time.time() - t; return round((z[0] - a[0]) / k, 1), round((z[1] - a[1]) / k, 1)      # pictures, calls for a frame
    def old(s, sec=65): s.ev(f'__age({sec * 1000})'); s.nap(1300)
    def wakes(s, n, do):
        """From rest: nothing is drawn, then do() brings the picture back within a fifth of a second"""
        s.old(); z = s.rate(500); a = s.ev('__n'); do(); s.nap(200); k = s.ev('__n') - a; r = s.rate(1000); ok(n, z == (0, 0) and k > 0 and r[0] > 8, (z, k, r))
    def touch(s): s.p.mouse.move(200, 300); s.p.mouse.move(205, 305)
    def move(s): s.ev('X.act(X.S.phase==="talk"?{t:"roll"}:X.AI.choose(X.S,1))')

with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome', args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'])
    for v in ('auto', 'high'):
        d = Dev(b, '{"fx":false,"music":false,"gfx":"%s"}' % v)
        for where in ('home', 'flight'):
            if where == 'flight': d.touch(); d.tap('[data-act=solosheet]'); d.tap('[data-act=solo][data-l="0"]'); d.nap(1500); d.move(); d.until('X.canAct()&&!X.playing', 20); d.nap(3000)
            r0 = d.rate(); ok(f'{v}, {where}: moving at first', 8 < r0[0] < 42, r0); d.old(25); r1 = d.rate(); ok(f'{v}, {where}: slower after 20 seconds, and no frames asked for in vain', 4 < r1[0] < 19 and r1[0] <= r0[0] and r1[1] < r1[0] * 1.3, (r0, r1))
            d.old(); r2 = d.rate(); ok(f'{v}, {where}: rests after a minute, nothing runs', r2 == (0, 0), r2); print('      pictures and calls for a frame, a second:', r0, r1, r2)
            d.wakes(f'{v}, {where}: a touch wakes it', d.touch); d.wakes(f'{v}, {where}: a key wakes it', lambda: d.p.keyboard.press('Shift'))
        if v == 'high': ok(f'{v}: no page errors', not d.errs, d.errs[:2]); d.ctx.close(); continue
        d.old(); a = d.ev('WORLD._t.time||0'); d.nap(3000); d.touch(); d.nap(100); z = d.ev('WORLD._t.time||0'); ok('the water and the boats go on from where they stood', 0 < z - a < .25, z - a)
        d.wakes('coming back from the background wakes it', lambda: (d.ev('__hide(true)'), d.nap(300), d.ev('__hide(false)'))); d.wakes('another size wakes it', lambda: d.p.set_viewport_size({'width': 430, 'height': 800})); ok('the labels follow the new size', d.until('__shown()', 3)); d.p.set_viewport_size({'width': 393, 'height': 852})
        # a menu in front
        d.tap('[data-act=menu]'); d.nap(900); r = d.rate(); ok('about 10 a second behind a menu', 4 < r[0] < 13, r); d.old(12); r = d.rate(); ok('none behind a menu after 10 seconds', r == (0, 0), r); d.ev("(X.ui.sheet=null,render())"); d.nap(1300); r = d.rate(1000); ok('the menu goes without a touch: moving again', r[0] > 8, r)
        # your moves from rest, and the crewmate's, which find the picture at rest too
        for k in range(3):
            d.until('X.canAct()&&!X.playing', 20); d.nap(1200); d.ev('(__hold=true)'); d.old(); z = d.rate(500); a = d.ev('__n'); d.move(); d.nap(500); p = d.ev('__n') - a; ok(f'your move {k + 1} from rest is acted out at full speed', z == (0, 0) and p > 15, (z, p))
            while d.until('!X.playing') and d.ev('X.canAct()'): d.move()                       # the next bell's roll is anybody's
            got = d.until('__kept.length>0&&!X.playing'); d.nap(1800); n = d.ev('X.G.moves.length'); d.old(); z = d.rate(500); a = d.ev('__n'); d.ev('(__hold=false,__kept.pop()())'); end = d.until(f'X.G.moves.length>{n}&&!X.playing', 20); won = d.until('__shown()', 6)
            r = (got, z, end, won, d.ev('__n') - a); ok(f'the crewmate’s move {k + 1} from rest is shown and ends', got and z == (0, 0) and end and won and r[4] > 15, r); d.ev('(__kept.length=0)')
        ok('never two pictures in one frame', d.ev('__twice') == 0, d.ev('__twice')); d.nap(1500)
        q = d.ev('WORLD.quality'); d.ev('__age(25000)'); d.nap(7000); ok('the slow pace does not lower the sharpness', d.ev('WORLD.quality') == q, (q, d.ev('WORLD.quality')))
        d.old(); d.ev("(self.__x=WORLD._t.gl.getContext().getExtension('WEBGL_lose_context')).loseContext()"); d.nap(500); a = d.ev('__n'); d.ev('__x.restoreContext()'); d.nap(900); ok('a restored graphics chip wakes it', d.ev('__n') > a and d.ev('WORLD.ok'), d.ev('__n') - a)
        d.nap(1500); d.wakes('going home from rest', lambda: d.ev('goHome()')); ok('and the view gets there', d.until('WORLD._t.R.hm===1&&!WORLD._t.tw.size', 5)); ok('no page errors', not d.errs, d.errs[:2]); d.ctx.close()
    # reduced motion: nothing moves by itself, and a move is still drawn
    d = Dev(b, reduced_motion='reduce'); r = d.rate(); ok('reduced motion, home: nothing runs', r == (0, 0), r); d.tap('[data-act=local]'); d.nap(1500); a = d.ev('__n'); z = d.rate(); d.move(); d.nap(700); k = d.ev('__n') - a; ok('reduced motion: at rest in a flight, and a move is drawn', z == (0, 0) and 0 < k < 40, (z, k)); d.nap(600); r = d.rate(); ok('reduced motion: and it rests again', r == (0, 0), r); ok('reduced motion: no page errors', not d.errs, d.errs[:2]); d.ctx.close()
    # two devices: the other's move finds this one at rest
    a, c = Dev(b), Dev(b); a.p.fill('#myname', 'Ann'); a.tap('[data-act=hostnet]'); a.until('X.G'); a.tap('#lsheet .x'); code = a.ev('X.G.gid'); c.p.fill('#myname', 'Ben'); c.tap('[data-act=joinnet]'); c.p.fill('#jcode', code); c.tap('[data-act=joingo]'); ok('two devices in one flight', c.until('X.G&&X.G.mySeat==="B"&&X.S') and a.until('X.G.joined')); a.nap(2500)
    for k in range(5):
        m, w = (a, c) if a.ev('X.canAct()') else (c, a); n = w.ev('X.G.moves.length'); w.nap(1200); w.old(); z = w.rate(500); p0 = w.ev('__n'); m.move(); got = w.until(f'X.G.moves.length>{n}&&!X.playing', 12) and w.until('__shown()', 6); p1 = w.ev('__n') - p0
        ok(f'move {k + 1} of the other device from rest is shown and ends', z == (0, 0) and got and p1 > 0, (z, got, p1)); m.until('!X.playing')
    if 'real' in sys.argv:
        a.touch(); c.touch(); a.nap(75000); r, r2 = a.rate(5000), c.rate(5000); ok('left alone for over a minute, both devices rest by themselves', r == r2 == (0, 0), (r, r2)); a.p.bring_to_front(); q0 = a.ev('__n'); a.touch(); a.nap(300); ok('and a touch brings it back', a.ev('__n') > q0)
    ok('no page errors with two devices', not a.errs and not c.errs, (a.errs + c.errs)[:2]); b.close()
print('all passed' if not bad else f'{len(bad)} failed: {bad}'); sys.exit(bool(bad))
