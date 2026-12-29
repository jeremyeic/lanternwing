#!/usr/bin/env python3
"""Lanternwing end to end: real pages in Chrome, tests/mock_relay.py standing in for the relay. e2e.py [test names]"""
import json, os, shutil, struct, sys, tempfile, threading, time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, 'tests'))
from mock_relay import RELAY, serve_relay
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
site = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=ROOT)); threading.Thread(target=site.serve_forever, daemon=True).start()
rel = serve_relay(0); URL = f'http://127.0.0.1:{site.server_address[1]}/index.html'
FAILS, ERRS = [], []
def check(n, ok, d=''):
    print(('ok   ' if ok else 'FAIL ') + n + ('' if ok else f'  {d}'), flush=True); ok or FAILS.append(n)
class Dev:
    def __init__(s, b, name, prefs='{"fast":true}'):
        s.ctx = b.new_context(viewport={'width': 393, 'height': 852}, has_touch=True, service_workers='block', reduced_motion='reduce'); s.name = name
        s.ctx.add_init_script(f"self.__RELAY='http://127.0.0.1:{rel.server_address[1]}'; if(!localStorage.getItem('lanternwing.prefs')) localStorage.setItem('lanternwing.prefs','{prefs}')"); s.open()
    def open(s, q=''):
        s.p = s.ctx.new_page(); s.p.on('pageerror', lambda e: ERRS.append(f'{s.name}: {e}')); s.p.on('console', lambda m: m.type == 'error' and '404' not in m.text and ERRS.append(f'{s.name}: {m.text}')); s.p.goto(URL + q); s.p.wait_for_timeout(250)
    def ev(s, x): return s.p.evaluate('()=>{const X=window.__LW;return ' + x + '}')
    def wait(s, x, t=12):
        try: s.p.wait_for_function('()=>{const X=window.__LW;return !!(' + x + ')}', timeout=t * 1000); return True
        except Exception: return False
    def tap(s, q): s.p.locator(q).first.click(timeout=6000)
    def host(s, name): s.p.fill('#myname', name); s.tap('[data-act=hostnet]'); s.tap('#lsheet .x'); return s.ev('X.G.gid')
    def join(s, name, code): s.p.fill('#myname', name); s.tap('[data-act=joinnet]'); s.p.fill('#jcode', code); s.tap('[data-act=joingo]')
    def table(s, code): s.tap('[data-act=astable]'); s.p.fill('#tablebox #jcode', code); s.tap('#tablebox [data-act=joingo]')
    def leaks(s): return s.ev("[...document.querySelectorAll('.dice .die:not(.back),.dice [data-d],.dice svg,.dice button')].length")
def same(*d): return len({x.ev('X.G.moves.length+X.P.stateHash(X.S)') for x in d}) == 1
def settle(*d):
    t = time.time()
    while time.time() - t < 12:
        if all(x.ev('!X.playing') for x in d) and same(*d): return True
        time.sleep(.05)
    return False
def fly(devs, stop='false', watch=(), limit=140):
    for _ in range(limit):
        if not settle(*devs, *watch): check('devices agree on the way', False, [x.ev('[X.G.moves.length,X.P.stateHash(X.S),X.playing]') for x in (*devs, *watch)]); return
        for w in watch:
            if w.leaks() and not w.ev('!!X.S.over'): check('the table never shows a die in hand', False); return
        if devs[0].ev('!!X.S.over||' + stop): return
        m = next((d for d in devs if d.ev('X.canAct()')), None)
        if not m: check('somebody can move', False); return
        m.ev('X.act(X.AI.choose(X.S,0))')
def pair(b, name=''):
    a, c = Dev(b, 'Ann'), Dev(b, 'Ben'); code = a.host('Ann'); c.join('Ben', code); return a, c, code, c.wait('X.G&&X.G.mySeat==="B"') and a.wait('X.G.joined')

def t_online(b):
    a, c, code, ok = pair(b); check('joins by code as Spark', ok); check('names agree', a.ev('JSON.stringify(X.G.names)') == c.ev('JSON.stringify(X.G.names)'))
    a.ev('X.act({t:"roll"})'); settle(a, c); check('each sees four dice of their own and none of the other’s', all(d.p.locator('.mine .die:not(.back)').count() == 4 and d.p.locator('.theirs .die:not(.back)').count() == 0 for d in (a, c)))
    fly([a, c]); check('a whole flight ends the same on both', a.ev('JSON.stringify(X.S.over)') == c.ev('JSON.stringify(X.S.over)') and same(a, c)); check('both see how it went', a.p.locator('.fin').count() == 1 and c.p.locator('.fin').count() == 1)
    a.tap('.fin [data-act=again]'); check('the other gets an invite', c.wait('X.ui.invite')); c.tap('[data-act=invjoin]'); check('and joins the next flight', c.wait('X.G.gid!=="' + code + '"&&X.G.mySeat') and a.wait('X.G.joined')); fly([a, c], 'X.G.moves.length>6'); check('the next flight plays', same(a, c))
def t_both_roll(b):
    a, c, _, _ = pair(b); RELAY.lag = .4; a.ev('X.act({t:"roll"})'); c.ev('X.act({t:"roll"})'); time.sleep(1.8); RELAY.lag = 0
    check('both rolling at once counts once', settle(a, c) and a.ev('X.G.moves.length') == 1, (a.ev('X.G.moves'), c.ev('X.G.moves'))); check('and nobody is told off for it', a.p.locator('.toast').count() == 0 or 'Already' not in a.p.inner_text('#ltoast')); fly([a, c], 'X.S.bell>0'); check('play goes on', same(a, c))
def t_table(b):
    a, c, code, _ = pair(b); t = Dev(b, 'Table'); t.table(code); check('the table joins with no seat', t.wait('X.G&&X.G.table&&X.G.hostSeat&&!X.G.mySeat')); settle(a, c, t); t.tap('[data-act=roll]'); check('either of you can roll on it', settle(a, c, t) and a.ev('X.G.moves.length') == 1)
    check('it shows eight dice, all face down', t.p.locator('.dice .die.back').count() == 8 and t.leaks() == 0); n = t.ev('X.G.moves.length'); t.tap('.st-w'); t.ev('X.act({t:"put",d:0,s:"w"})'); check('no die can be placed on it', t.ev('X.G.moves.length') == n)
    t.ev('X.sees=0'); fly([a, c], watch=[t]); check('it follows the whole flight', settle(a, c, t))
def t_seat(b):
    a, c, code, _ = pair(b); fly([a, c], 'X.G.moves.length>9'); d = Dev(b, 'Ben2'); d.join('Zed', code); check('a flight under way asks who you are', d.wait('X.ui.sheet&&X.ui.sheet.k==="seat"')); d.tap('[data-act=seatpick][data-s=B]'); check('and that device takes the seat over', d.wait('X.G.mySeat==="B"') and settle(a, d)); c.p.close(); fly([a, d], 'X.S.bell>2'); check('play goes on from there', same(a, d))
def t_own_route(b):
    a = Dev(b, 'Ann'); a.tap('[data-act=routes]'); a.tap('[data-act=make]'); a.tap('[data-act=mkb][data-i="2"][data-c=h]'); a.tap('[data-act=mkt][data-t=fog]'); a.tap('[data-act=mktest]'); check('a made route is test-flown', a.wait('/Two cadets/.test(document.querySelector("#mkh").innerText)', 30)); a.tap('[data-act=mksave]'); code = a.host('Ann'); r = a.ev('X.G.route')
    c = Dev(b, 'Ben'); c.join('Ben', code); check('the route reaches the other device', c.wait('X.G&&X.G.mySeat') and c.ev('X.G.route') == r and r[0] == 'z', (r, c.ev('X.G&&X.G.route'))); t = Dev(b, 'Table'); t.table(code); check('and the table', t.wait('X.G.known') and t.ev('X.G.route') == r); fly([a, c], 'X.S.bell>1', [t]); check('and plays', same(a, c, t))
def t_offline(b):
    a, c, _, _ = pair(b); fly([a, c], 'X.G.moves.length>4'); ne = len(ERRS); RELAY.go_down(); m = a if a.ev('X.canAct()') else c; o = c if m is a else a; m.ev('X.act(X.AI.choose(X.S,0))'); time.sleep(1); check('a move made offline waits', m.ev('X.G.moves.length') == o.ev('X.G.moves.length') + 1); RELAY.come_up(); check('and arrives when the internet is back', wait_same(a, c, 45)); ERRS[ne:] = [e for e in ERRS[ne:] if 'WebSocket connection' not in e and 'net::ERR' not in e]   # the browser says so when we pull the plug
    a.p.close(); a.open(); check('closing and opening carries on', a.wait('X.G') and settle(a, c)); fly([a, c]); check('to the end', same(a, c))
def wait_same(a, c, t):
    e = time.time() + t
    while time.time() < e and not same(a, c): time.sleep(.3)
    return same(a, c)
def t_alerts(b):
    a = Dev(b, 'Ann', '{"fast":true,"alerts":true}'); c = Dev(b, 'Ben', '{"fast":true,"alerts":true}'); code = a.host('Ann'); c.join('Ben', code); c.wait('X.G.mySeat'); a.wait('X.G.joined'); fly([a, c], 'X.G.moves.length>2&&X.S.cur==="A"'); a.wait('X.G.alertIds&&X.G.alertIds.B'); n = len(RELAY.alerts); a.ev('X.act(X.AI.choose(X.S,0))'); time.sleep(.8); check('no alert while the other is looking', len(RELAY.alerts) == n)
    fly([a, c], 'X.S.cur==="A"&&X.S.phase==="play"'); c.p.close(); time.sleep(.6); n = len(RELAY.alerts)
    for _ in range(8):
        a.wait('!X.playing'); 
        if a.ev('X.S.cur!=="A"||!!X.S.over'): break
        a.ev('X.act(X.AI.choose(X.S,0))')
    time.sleep(1); al = RELAY.alerts[n:]; check('an alert once they’ve left', len(al) == 1 and al[0]['topic'].startswith('lanternwing-turn-'), al); u = al[0].get('click', '') if al else ''; c.open(u[u.index('?'):] if '?' in u else ''); check('its link opens the flight', c.wait('X.G&&X.G.gid==="' + code + '"') and settle(a, c))
def wav(path, chunks, page=None):
    """Real chirps, as a file for Chrome's fake microphone: half a second of quiet before each."""
    out = [0.0] * 48000
    for t in chunks: out += [0.0] * 24000 + page.evaluate("""async t => { const gg=await ggwave_factory(), p=gg.getDefaultParameters(); p.sampleRateInp=p.sampleRateOut=48000; const i=gg.init(p), w=gg.encode(i,t,gg.ProtocolId.GGWAVE_PROTOCOL_ULTRASOUND_FAST,50); return Array.from(new Float32Array(w.buffer.slice(w.byteOffset,w.byteOffset+w.byteLength))); }""", t)
    d = b''.join(struct.pack('<h', int(max(-1, min(1, x)) * 32767)) for x in out + [0.0] * 48000)
    open(path, 'wb').write(b'RIFF' + struct.pack('<I', 36 + len(d)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, 48000, 96000, 2, 16) + b'data' + struct.pack('<I', len(d)) + d)
class Ear(Dev):
    """A device whose microphone hears a file. What it chirps is kept in window.__sndLog."""
    def __init__(s, name, folder, hears, prefs='{"fast":true}'):
        s.name = name; s.ctx = PW.chromium.launch_persistent_context(folder, channel='chrome', headless=True, viewport={'width': 393, 'height': 852}, service_workers='block', reduced_motion='reduce', permissions=['microphone'],
            args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + hears, '--autoplay-policy=no-user-gesture-required'])
        s.ctx.add_init_script("window.__sndLog=[]; if(!localStorage.getItem('lanternwing.prefs')) localStorage.setItem('lanternwing.prefs','" + prefs + "')"); s.open()
    def said(s, n): return s.p.evaluate('window.__sndLog') if s.wait(f'window.__sndLog.length>={n}&&!X.SND.sending&&!X.SND.queued', 60) else []
def t_sound(b):
    """By sound, with no internet: a route of your own, so the invite needs its two route lines to arrive first."""
    tmp = tempfile.mkdtemp(prefix='lw-snd-'); f = lambda n: os.path.join(tmp, n); wav(f('quiet.wav'), [])
    try:
        made = Dev(b, 'x').ev('(()=>{const R=X.E.routeOf("e");return X.E.routeCode({wind:R.wind,boats:R.boats,calm:R.calm,tw:["fog"]})})()')
        a = Ear('SoundA', f('A'), f('quiet.wav'), '{"fast":true,"route":"' + made + '"}'); a.p.fill('#myname', 'Ann'); a.tap('[data-act=soundsheet]'); a.tap('[data-act=hostsnd]'); check('hosting by sound starts', a.wait('X.G&&X.SND.started', 20) and a.ev('X.G.route') == made); a.tap('#lsheet .x')
        a.tap('#deck [data-act=roll]'); a.wait('!X.playing&&X.S.phase==="play"'); a.ev('X.act(X.AI.choose(X.S,0))'); a.wait('!X.playing'); said = a.said(3); n, h = a.ev('X.G.moves.length'), a.ev('X.P.stateHash(X.S)'); check('it chirps the route, the invite and the moves', len(said) >= 3, said); wav(f('toB.wav'), said, a.p); a.ctx.close()
        c = Ear('SoundB', f('B'), f('toB.wav')); c.p.fill('#myname', 'Ben'); c.tap('[data-act=soundsheet]'); c.tap('[data-act=joinsnd]'); check('the other device joins from the chirps alone, on the same route', c.wait(f'X.G&&X.G.moves.length>={n}', 90) and c.ev('X.P.stateHash(X.S)') == h and c.ev('X.G.route') == made, c.ev('[X.G&&X.G.moves,X.G&&X.G.route]'))
        c.wait('!X.playing&&X.canAct()'); c.ev('X.act(X.AI.choose(X.S,0))'); n += 1; h = c.ev('X.P.stateHash(X.S)'); said = c.said(1); check('the top bar can chirp again', c.p.locator('[data-act=qresend]').count() == 1); wav(f('toA.wav'), said, c.p); c.ctx.close()
        a = Ear('SoundA', f('A'), f('toA.wav')); check('reopening offers to turn sound on', a.p.locator('[data-act=soundon]').count() == 1); a.tap('[data-act=soundon]'); check('the host hears the answer', a.wait(f'X.G.moves.length>={n}', 60) and a.ev('X.P.stateHash(X.S)') == h, a.ev('X.G.moves')); check('and who it is', a.ev('X.G.names.B') == 'Ben', a.ev('X.G.names')); a.ctx.close()
    finally: shutil.rmtree(tmp, ignore_errors=True)
def t_solo(b):
    for seat in 'AB':
        a = Dev(b, 'Solo'); a.tap(f'[data-act=hseat][data-s={seat}]'); a.tap('[data-act=solosheet]'); a.tap('[data-act=solo][data-l="0"]')
        for _ in range(90):
            if not a.wait('!X.playing&&(X.canAct()||X.S.over)', 15): check('the crewmate moves', False); break
            if a.ev('!!X.S.over'): break
            a.ev('X.act(X.AI.choose(X.S,0))')
        check(f'a flight with the computer, as {seat}', a.ev('!!X.S.over') and a.wait('document.querySelector(".fin")')); check('and it goes in the logbook', a.ev('JSON.parse(localStorage.getItem("lanternwing.book")).a.n') == 1); a.ctx.close()
def t_one_device(b):
    a = Dev(b, 'One'); a.tap('[data-act=local]'); a.tap('[data-act=roll]'); a.wait('!X.playing&&X.S.phase==="play"'); check('dice stay hidden on a shared device', a.leaks() == 0); a.tap('[data-act=peek]'); check('until you ask, and only yours', a.p.locator('.mine .die:not(.back)').count() == 4 and a.p.locator('.theirs .die:not(.back)').count() == 0)
    a.tap('.mine .die'); a.tap('.st-w'); check('placing asks first', a.ev('X.G.moves.length') == 1 and a.p.locator('[data-act=placeit]').count() == 1); a.tap('[data-act=placeit]'); a.wait('!X.playing'); check('then the next player’s dice are hidden', a.ev('X.G.moves.length') == 2 and a.leaks() == 0)
    a.tap('[data-act=peek]'); d = a.p.locator('.mine .die').first.bounding_box(); s = a.p.locator('.st-w').bounding_box(); m = a.p.mouse; m.move(d['x'] + 20, d['y'] + 20); m.down(); m.move(d['x'] + 40, d['y'] - 40, steps=4); m.move(s['x'] + 60, s['y'] + 50, steps=6); m.up(); a.wait('!X.playing'); check('a die can be dragged into place', a.ev('X.S.wing.B!=null'), a.ev('X.G.moves')); check('the dragged picture is gone', a.p.locator('.ghost').count() == 0)
def t_lessons(b):
    """Every lesson from the first card to the last, by taps: the driver only does what the card asks."""
    a = Dev(b, 'Learner'); a.tap('[data-act=lesson]'); n = seen = 0; last = None; busy = '!!(X.playing||X.G&&X.G.lesson&&X.G.lesson.go)'
    for _ in range(400):
        if a.ev('X.ui.home'): break
        if a.ev(busy): time.sleep(.08); continue
        k = a.ev('[X.G.lesson.n,X.G.lesson.i]')
        if k != last: last = k; seen += 1; n = 0
        n += 1
        if n > 40: check(f'lesson step {k} can be finished', False, a.p.inner_text('#lesson')); return
        if a.p.locator('#lesson [data-act=lesend]').count(): a.tap('#lesson [data-act=lesend]'); continue
        w = a.ev('(s=>s&&s.want)(X.lstep())')
        if not w: a.tap('#lesson [data-act=lesnext]')
        elif w['t'] == 'roll': a.tap('#deck [data-act=roll]')
        else:
            a.tap(f'.mine .die[data-d="{w["d"]}"]'); a.p.locator(f'[data-act=st][data-s={w["s"]}]' if w['t'] == 'put' else f'[data-act=swap][data-i="{w["i"]}"]').first.click(); a.tap('[data-act=placeit]')
        time.sleep(.05)
    check(f'all three lessons play through to home ({seen} steps)', a.ev('X.ui.home') and seen > 30, seen); check('and Learn to fly makes way on the home screen', a.p.locator('[data-act=lesson]').count() == 0); check('lessons don’t count in the logbook or the list of flights', a.ev('Object.keys(X.games).length') == 0 and a.ev('localStorage.getItem("lanternwing.book")') in (None, '{}'))
def t_taps(b):
    """Whole flights on one device by tapping only: what lights up is what the rules allow, on every turn."""
    import random; rnd = random.Random(int(os.environ.get('SEED', '7'))); tot = 0; ends = {}
    for route in os.environ.get('ROUTES', 'aeghil'):
        a = Dev(b, 'Taps ' + route, '{"fast":true,"route":"' + route + '"}'); a.tap('[data-act=local]'); check(f'route {route} opens', a.ev('X.S.route') == route)
        for _ in range(140):
            if not a.wait('!X.playing', 15): check('the page settles', False); break
            if a.ev('!!X.S.over'): break
            if a.ev('X.S.phase') == 'talk': a.tap('#deck [data-act=roll]'); continue
            if a.p.locator('[data-act=peek]').count(): a.tap('[data-act=peek]')
            for i in rnd.sample(range(4), 4):
                if not a.p.locator(f'.mine .die[data-d="{i}"]').count(): continue
                if a.ev('X.ui.sel') != i: a.p.locator(f'.mine .die[data-d="{i}"]').click()
                lit = a.ev("[...document.querySelectorAll('[data-act=st]')].filter(e=>e.classList.contains('can')||e.classList.contains('over')&&!e.classList.contains('off')).map(e=>e.dataset.s).sort().join('')")
                ok = a.ev(f"[...new Set(X.E.legal(X.S).filter(m=>m.t==='put'&&(D=>D[m.d]===D[{i}])(X.S.dice[X.S.cur])).map(m=>m.s))].sort().join('')")
                if lit != ok: check(f'lit places are the legal ones (route {route}, bell {a.ev("X.S.bell")+1})', False, (i, lit, ok)); return
                tot += 1
                if ok: break
            n = a.ev('X.G.moves.length'); good = a.ev("(m=>m&&m.t==='put'?[m.d,m.s]:null)(X.AI.choose(X.S,0))"); pick = good if good and rnd.random() < .75 else [a.ev('X.ui.sel'), rnd.choice(ok)]
            if a.ev('X.ui.sel') != pick[0]: a.p.locator(f'.mine .die[data-d="{pick[0]}"]').click()
            a.p.locator(f'[data-act=st][data-s={pick[1]}]').first.click(position={'x': 12, 'y': 12}); a.tap('[data-act=placeit]')
            if not a.wait(f'X.G.moves.length==={n}+1', 5): check('the tap placed the die', False, (pick, a.p.inner_text('#ltoast'))); return
        how = a.ev('X.S.over&&X.S.over.how'); ends[how] = ends.get(how, 0) + 1; check(f'route {route}: flown to the end by taps ({how})', a.wait('document.querySelector(".fin")')); a.ctx.close()
    check(f'{tot} dice checked against the rules, endings {ends}', tot > 60, tot)
# ---------- Pocket Table: deleting from its home page, and its own sound settings (games-ios/docs/LAYOUT.md sections 4 and 5) ----------
# The app's bridges, standing in: they only keep what the page sends, in window.__sent.
APP = """(() => { window.__sent = []; const h = n => ({postMessage: m => { try { window.__sent.push([n, JSON.parse(JSON.stringify(m))]); } catch (_) {} }});
  window.webkit = {messageHandlers: {app: h('app'), nearby: h('nearby')}}; })();"""
# Counts what a page does that ?applist / ?appdelete must not: storage writes (by key), connections, sound, WebGL, frames, a service worker.
WATCH = """(() => { const F = window.__did = {set: [], ws: 0, fetch: 0, xhr: 0, audio: 0, gl: 0, raf: 0, sw: 0}, SP = Storage.prototype;
  const si = SP.setItem, ri = SP.removeItem, cl = SP.clear;
  SP.setItem = function(k, v){ F.set.push(k); return si.call(this, k, v); }; SP.removeItem = function(k){ F.set.push('-' + k); return ri.call(this, k); }; SP.clear = function(){ F.set.push('*'); return cl.call(this); };
  const WS = window.WebSocket; window.WebSocket = function(...a){ F.ws++; return new WS(...a); };
  const fe = window.fetch; window.fetch = function(...a){ F.fetch++; return fe.apply(this, a); };
  const xo = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function(...a){ F.xhr++; return xo.apply(this, a); };
  const AC = window.AudioContext; window.AudioContext = class extends AC { constructor(...a){ super(...a); F.audio++; } };
  const gc = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function(t, ...a){ if (/webgl/.test(t)) F.gl++; return gc.call(this, t, ...a); };
  const ra = window.requestAnimationFrame; window.requestAnimationFrame = function(f){ F.raf++; return ra.call(window, f); };
  if (navigator.serviceWorker){ const r = navigator.serviceWorker.register.bind(navigator.serviceWorker); navigator.serviceWorker.register = (...a) => { F.sw++; return r(...a); }; } })();"""
DUMP = "JSON.stringify(Object.fromEntries(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])))"
def app_ctx(b, audio=None, app=True, player=None, saved=None):
    ctx = b.new_context(viewport={'width': 393, 'height': 852}, has_touch=True, service_workers='block', reduced_motion='reduce')
    ctx.add_init_script(f"self.__RELAY='http://127.0.0.1:{rel.server_address[1]}'; if(!localStorage.getItem('lanternwing.prefs')) localStorage.setItem('lanternwing.prefs','{{\"fast\":true}}')")
    if saved is not None: ctx.add_init_script("if(!localStorage.getItem('lanternwing.name')) localStorage.setItem('lanternwing.name', %s)" % json.dumps(json.dumps(saved)))
    if app: ctx.add_init_script(APP)
    if audio is not None: ctx.add_init_script('window.__appAudio=' + json.dumps(audio))
    if player is not None: ctx.add_init_script('window.__appPlayer=' + json.dumps(player))
    ctx.add_init_script(WATCH); return ctx
def app_page(ctx, q='', name='app'):
    pg = ctx.new_page(); stop = ('appdelete:', 'applist:')                 # how ?appdelete and ?applist stop the page, on purpose
    pg.on('pageerror', lambda e: any(x in str(e) for x in stop) or ERRS.append(f'{name}: {e}')); pg.on('console', lambda m: m.type == 'error' and '404' not in m.text and not any(x in m.text for x in stop) and ERRS.append(f'{name}: {m.text}'))
    pg.goto(URL + q); pg.wait_for_timeout(250); return pg
def lw(pg, x): return pg.evaluate('()=>{const X=window.__LW;return ' + x + '}')
def sent(pg, op=None): return [m for m in pg.evaluate('window.__sent||[]') if op is None or (m[1] or {}).get('op') == op]
def ids(m): return sorted(e['id'] for e in m[1]['list'])
def three_flights(pg):
    """A flight on one device, one with the computer and one hosted nearby, each left for the home screen: their codes."""
    home = lambda: (pg.locator('#lsheet .x').count() and pg.locator('#lsheet .x').first.click(), pg.locator('[data-act=menu]').first.click(), pg.locator('#lsheet [data-act=home]').first.click())
    pg.fill('#myname', 'Ann'); pg.locator('[data-act=local]').first.click(); pg.wait_for_function('()=>window.__LW.G&&!window.__LW.ui.home'); local = lw(pg, 'X.G.gid'); home()
    pg.locator('[data-act=solosheet]').first.click(); pg.locator('[data-act=solo][data-l="0"]').first.click(); pg.wait_for_function('()=>window.__LW.G&&window.__LW.G.ai&&!window.__LW.ui.home'); ai = lw(pg, 'X.G.gid'); home()
    pg.locator('[data-act=hostnear]').first.click(); pg.wait_for_function('()=>window.__LW.G&&!window.__LW.ui.home'); near = lw(pg, 'X.G.gid'); home()
    pg.wait_for_function('()=>window.__LW.ui.home'); return local, ai, near
def t_app_delete(b):
    ctx = app_ctx(b); pg = app_page(ctx); local, ai, near = three_flights(pg); pg.wait_for_timeout(400)
    check('app: three kinds of flight saved', lw(pg, 'Object.keys(X.games).length') == 3 and pg.evaluate(f'JSON.parse(localStorage.getItem("near.gids")).includes("{near}")') and lw(pg, f'!!X.games["{ai}"].ai&&X.games["{local}"].role==="local"'))
    og = sent(pg, 'ongoing'); check('app: every list it tells says it can delete', og and all(m[1].get('canDelete') is True for m in og), og[-1:]); check('app: the last list has all three', og and ids(og[-1]) == sorted([local, ai, near]), og[-1:])
    check('app: an unknown code is not deleted', pg.evaluate('window.__deleteSaved("zzzzz")') is False and pg.evaluate('window.__deleteSaved("__proto__")') is False and lw(pg, 'Object.keys(X.games).length') == 3)
    for gid, kind in ((near, 'hosted nearby'), (ai, 'with the computer')):
        n = len(sent(pg, 'ongoing')); ok = pg.evaluate(f'window.__deleteSaved("{gid}")'); pg.wait_for_timeout(500); og = sent(pg, 'ongoing')
        st = pg.evaluate(f'(g=>[g in JSON.parse(localStorage.getItem("lanternwing.games")), JSON.parse(localStorage.getItem("near.gids")||"[]").includes(g), JSON.parse(localStorage.getItem("near.hosts")||"[]").includes(g)])("{gid}")')
        check(f'app: __deleteSaved deletes a flight {kind}', ok is True and lw(pg, f'!("{gid}" in X.games)') and st == [False, False, False], (ok, st))
        check(f'app: and tells the new list once', len(og) == n + 1 and gid not in ids(og[-1]) and og[-1][1].get('canDelete') is True, og[n:])
    check('app: the home screen lists what is left', pg.locator('#home [data-act=gdel]').count() == 1)
    pg.evaluate(f'window.__openSaved("{local}")'); pg.wait_for_function('()=>!window.__LW.ui.home'); ok = pg.evaluate(f'window.__deleteSaved("{local}")'); pg.wait_for_timeout(500)
    check('app: deleting the open flight goes home first', ok is True and lw(pg, 'X.ui.home&&!X.G&&Object.keys(X.games).length===0') and pg.locator('#home [data-act=gdel]').count() == 0 and pg.evaluate('localStorage.getItem("lanternwing.games")') == '{}')
    check('app: and the list is empty', ids(sent(pg, 'ongoing')[-1]) == [])
    # the trash button itself still works the same
    pg.locator('[data-act=local]').first.click(); pg.wait_for_function('()=>!window.__LW.ui.home'); pg.locator('[data-act=menu]').first.click(); pg.locator('#lsheet [data-act=home]').first.click()
    pg.locator('#home [data-act=gdel]').first.click(); pg.locator('#lsheet [data-act=confirmok]').first.click(); pg.wait_for_timeout(400)
    check('app: the trash button deletes as before', lw(pg, 'Object.keys(X.games).length') == 0 and ids(sent(pg, 'ongoing')[-1]) == [])
    # a flight hosted nearby, open on the page, its log switched once (a version other than the first): home first, so it closes with that version
    pg.locator('[data-act=hostnear]').first.click(); pg.wait_for_function('()=>window.__LW.G&&!window.__LW.ui.home'); gid = lw(pg, 'X.G.gid')
    if pg.locator('#lsheet .x').count(): pg.locator('#lsheet .x').first.click()
    lw(pg, f'(X.games["{gid}"].ver="000002",1)'); n = len(sent(pg)); ok = pg.evaluate(f'window.__deleteSaved("{gid}")'); pg.wait_for_timeout(500)
    closes = [m[1] for m in sent(pg)[n:] if m[0] == 'nearby' and m[1].get('op') == 'close']
    st = pg.evaluate(f'(g=>[g in JSON.parse(localStorage.getItem("lanternwing.games")), JSON.parse(localStorage.getItem("near.gids")||"[]").includes(g), JSON.parse(localStorage.getItem("near.hosts")||"[]").includes(g)])("{gid}")')
    check('app: deleting the open nearby flight goes home, and it and its marks go', ok is True and lw(pg, 'X.ui.home&&!X.G&&Object.keys(X.games).length===0') and st == [False, False, False], (ok, st))
    check('app: and it leaves the nearby flight first, with its own version', len(closes) == 1 and closes[0].get('gid') == gid and closes[0].get('ver') == '000002', sent(pg)[n:])
    ctx.close()
def t_app_appdelete(b):
    ctx = app_ctx(b); pg = app_page(ctx); local, ai, near = three_flights(pg); pg.wait_for_timeout(400); pg.close()
    q = app_page(ctx, '?applist=1', 'applist'); q.wait_for_timeout(800); before = json.loads(q.evaluate(DUMP)); did = q.evaluate('window.__did'); og = sent(q, 'ongoing')
    check('?applist=1 still writes nothing and connects to nothing', did['set'] == [] and not any(did[k] for k in ('ws', 'fetch', 'xhr', 'audio', 'gl', 'sw')), did)
    check('?applist=1 tells the list once, and that it can delete', len(og) == 1 and og[0][1].get('canDelete') is True and ids(og[0]) == sorted([local, ai, near]) and len(sent(q)) == 1, sent(q)); q.close()
    keys = ('lanternwing.games', 'near.gids', 'near.hosts')
    for gid, kind, left in ((near, 'hosted nearby', [local, ai]), (local, 'on one device', [ai])):
        q = app_page(ctx, '?appdelete=' + gid, 'appdelete'); q.wait_for_timeout(1200); after = json.loads(q.evaluate(DUMP)); did = q.evaluate('window.__did'); og = sent(q, 'ongoing')
        check(f'?appdelete deletes a flight {kind} and tells the list once', len(og) == 1 and og[0][1].get('canDelete') is True and ids(og[0]) == sorted(left) and len(sent(q)) == 1, sent(q))
        want = dict(before); g = json.loads(want['lanternwing.games']); g.pop(gid); want['lanternwing.games'] = json.dumps(g, separators=(',', ':'))
        for k in ('near.gids', 'near.hosts'):
            if k in want: want[k] = json.dumps([x for x in json.loads(want[k]) if x != gid], separators=(',', ':'))
        check(f'?appdelete ({kind}): only that flight goes, everything else stays as it was', after == want, {k: (before.get(k), after.get(k)) for k in set(before) | set(after) if before.get(k) != after.get(k)})
        check(f'?appdelete ({kind}): writes nothing else, no connection, sound, scene, frames or service worker', set(did['set']) <= set(keys) and 'lanternwing.games' in did['set'] and not any(did[k] for k in ('ws', 'fetch', 'xhr', 'audio', 'gl', 'raf', 'sw')), did)
        check(f'?appdelete ({kind}): the game itself never starts', q.evaluate('typeof window.__LW') == 'undefined' and q.evaluate('document.getElementById("home").innerHTML') == '')
        before = after; q.close()
    q = app_page(ctx, '?appdelete=zzzzz', 'appdelete'); q.wait_for_timeout(1000); did = q.evaluate('window.__did'); og = sent(q, 'ongoing')
    check('?appdelete with an unknown code writes nothing and still tells the list once', did['set'] == [] and len(og) == 1 and ids(og[0]) == [ai] and json.loads(q.evaluate(DUMP)) == before, (did, og)); q.close(); ctx.close()
    # The website has no app: ?appdelete does nothing there and the page runs as before
    ctx = app_ctx(b, app=False); pg = app_page(ctx, '', 'web'); pg.locator('[data-act=solosheet]').first.click(); pg.locator('[data-act=solo][data-l="0"]').first.click(); pg.wait_for_function('()=>window.__LW.G&&!window.__LW.ui.home'); gid = lw(pg, 'X.G.gid'); pg.close()
    pg = app_page(ctx, '?appdelete=' + gid, 'web'); pg.wait_for_function('()=>window.__LW&&window.__LW.G', timeout=10000)
    check('website: ?appdelete is ignored, the flight opens as before', lw(pg, f'X.G.gid==="{gid}"&&("{gid}" in X.games)')); ctx.close()
def t_app_sound(b):
    def start(audio):
        ctx = app_ctx(b, audio); pg = app_page(ctx, '', 'sound'); pg.locator('[data-act=hseat][data-s=B]').first.click(); pg.wait_for_timeout(700); return ctx, pg
    st = lambda pg: pg.evaluate('SFX.stats()')
    def tell(pg, audio, ms=400): pg.evaluate(f'window.__appAudio={json.dumps(audio)}; dispatchEvent(new Event("appaudio"))'); pg.wait_for_timeout(ms)
    def bell(pg): pg.evaluate("SFX.play('bell')"); pg.wait_for_timeout(60); return st(pg)['fx']
    ctx, pg = start(None); s = st(pg); f = bell(pg)
    check('sound, no app settings: the home music and the effects play', s['playing'] == 'home' and f >= 1, (s, f)); ctx.close()
    ctx, pg = start({'fx': True, 'music': False}); s = st(pg); f = bell(pg)
    check('sound, app music off: no music starts, effects still play', s['mood'] == 'home' and s['playing'] is None and f >= 1, (s, f))
    check('sound: the own switches keep their saved values', pg.evaluate('JSON.parse(localStorage.getItem("lanternwing.prefs"))').get('music', True) is True)
    pg.locator('[data-act=settings]').first.click(); check('sound: Settings says the app has the music off', pg.locator('#lsheet').inner_text().count('Off in Pocket Table’s settings') == 1)
    tell(pg, {'fx': True, 'music': True}); check('sound: app music on again, the music starts', st(pg)['playing'] == 'home', st(pg)); check('sound: and Settings no longer says it is off', 'Pocket Table' not in pg.locator('#lsheet').inner_text())
    tell(pg, {'fx': True, 'music': False}); check('sound: app music off, the music stops at once', st(pg)['playing'] is None and st(pg)['music'] == 0, st(pg)); ctx.close()
    ctx, pg = start({'fx': False, 'music': True}); s = st(pg); f = bell(pg)
    check('sound, app effects off: no effect plays, the music does', s['playing'] == 'home' and s['fx'] == 0 and f == 0, (s, f))
    tell(pg, {'fx': True, 'music': True}); f = bell(pg); check('sound: app effects on again, effects play', f >= 1, f)
    pg.evaluate("SFX.play('home')"); pg.wait_for_timeout(60); tell(pg, {'fx': False, 'music': True}, 300); s = st(pg)
    check('sound: app effects off, the effects stop at once and the music plays on', s['fx'] == 0 and s['playing'] == 'home', s); ctx.close()
def t_app_name(b):
    """Pocket Table's one name for every game (LAYOUT.md section 6)."""
    names = lambda pg: [m[1]['name'] for m in sent(pg, 'name')]
    saved = lambda pg: pg.evaluate('JSON.parse(localStorage.getItem("lanternwing.name")||"null")')
    box = lambda pg: pg.input_value('#myname')
    def tell(pg, name): pg.evaluate('(n)=>{ window.__appPlayer={name:n}; dispatchEvent(new Event("appplayer")); }', name); pg.wait_for_timeout(150)
    ctx = app_ctx(b, player={'name': 'Jeremy Long!'}, saved='Old'); pg = app_page(ctx, '', 'name')
    check('name: the app’s name is the name here, cleaned and shortened as the box does, and saved', box(pg) == 'Jeremy L' and saved(pg) == 'Jeremy L', (box(pg), saved(pg)))
    check('name: and nothing is told back at start', names(pg) == [], names(pg))
    pg.locator('[data-act=local]').first.click(); pg.wait_for_function('()=>window.__LW.G&&!window.__LW.ui.home'); gid = lw(pg, 'X.G.gid')
    check('name: a new flight uses it', 'Jeremy L' in lw(pg, 'Object.values(X.G.names)'), lw(pg, 'X.G.names'))
    pg.locator('[data-act=menu]').first.click(); pg.locator('#lsheet [data-act=players]').first.click(); pg.fill('#rnB', 'Kim'); pg.locator('#lsheet [data-act=rename]').first.click(); pg.wait_for_timeout(600)
    check('name: the other seat’s name on one device is not the app’s', names(pg) == [] and 'Kim' in lw(pg, 'Object.values(X.G.names)'), names(pg))
    pg.locator('[data-act=menu]').first.click(); pg.locator('#lsheet [data-act=home]').first.click(); pg.wait_for_function('()=>window.__LW.ui.home')
    tell(pg, 'Ana'); check('name: appplayer: the box and the saved name follow', box(pg) == 'Ana' and saved(pg) == 'Ana', (box(pg), saved(pg)))
    check('name: and the flight already started keeps its names', lw(pg, f'X.games["{gid}"].names').get('A') == 'Jeremy L' or lw(pg, f'X.games["{gid}"].names').get('B') == 'Jeremy L', lw(pg, f'X.games["{gid}"].names'))
    check('name: and nothing is told back', names(pg) == [], names(pg))
    pg.locator('#myname').click(); pg.keyboard.press('ControlOrMeta+a'); pg.keyboard.type('Bea!x', delay=60); pg.wait_for_timeout(800)
    check('name: typing a name tells the app once, cleaned, a moment after the last key', names(pg) == ['Beax'] and saved(pg) == 'Beax', names(pg))
    tell(pg, 'Zed'); check('name: an app name is not taken while the player is typing in the box', box(pg) == 'Bea!x' and saved(pg) == 'Beax', (box(pg), saved(pg)))
    pg.locator('h1').first.click(); tell(pg, 'Zed'); check('name: but is once they have stopped', box(pg) == 'Zed' and saved(pg) == 'Zed' and names(pg) == ['Beax'], (box(pg), names(pg)))
    pg.locator('[data-act=hostnet]').first.click(); pg.wait_for_function('()=>window.__LW.G&&!window.__LW.ui.home')
    check('name: hosting uses the app’s name', lw(pg, 'X.G.names[X.G.mySeat]') == 'Zed', lw(pg, 'X.G.names')); ctx.close()
    ctx = app_ctx(b, player={'name': ''}, saved='Cyd'); pg = app_page(ctx, '', 'name'); pg.wait_for_timeout(300)
    check('name: the app has none: the saved name is told once at start', names(pg) == ['Cyd'] and box(pg) == 'Cyd', names(pg))
    for q in ('?applist=1', '?appdelete=zzzzz'):
        x = app_page(ctx, q, 'name'); x.wait_for_timeout(600); check(f'name: not in {q} loads', names(x) == [] and x.evaluate('window.__did.set') == [], (names(x), x.evaluate('window.__did.set'))); x.close()
    ctx.close()
    ctx = app_ctx(b, player={'name': 'Eve'}, saved='Cyd')
    for q in ('?applist=1', '?appdelete=zzzzz'):
        x = app_page(ctx, q, 'name'); x.wait_for_timeout(600); check(f'name: {q} doesn’t take the app’s name either', x.evaluate('JSON.parse(localStorage.getItem("lanternwing.name"))') == 'Cyd' and x.evaluate('window.__did.set') == [], x.evaluate('window.__did.set')); x.close()
    ctx.close()
    ctx = app_ctx(b, player={'name': ''}); pg = app_page(ctx, '', 'name'); pg.wait_for_timeout(300); check('name: no name anywhere: nothing is told', names(pg) == [], names(pg)); ctx.close()
    ctx = app_ctx(b, app=False, saved='Dee'); pg = app_page(ctx, '', 'web'); pg.locator('#myname').fill('Fay'); pg.locator('[data-act=local]').first.click(); pg.wait_for_function('()=>window.__LW.G&&!window.__LW.ui.home')
    check('website: the name box works as before', 'Fay' in lw(pg, 'Object.values(X.G.names)'), lw(pg, 'X.G.names'))
    check('website: and it is saved as before', pg.evaluate('JSON.parse(localStorage.getItem("lanternwing.name"))') == 'Fay'); ctx.close()
with sync_playwright() as p:
    PW = p; b = p.chromium.launch(channel='chrome'); want = sys.argv[1:]
    for n, f in list(globals().items()):
        if n.startswith('t_') and (not want or n[2:] in want):
            print('--', n[2:]); 
            try: f(b)
            except Exception as e: check(n[2:] + ' ran to the end', False, repr(e)[:400])
            for c in b.contexts: c.close()
    b.close()
check('no errors on any page', not ERRS, ERRS[:5]); print('FAILED: ' + ', '.join(FAILS) if FAILS else 'all passed'); sys.exit(bool(FAILS))
