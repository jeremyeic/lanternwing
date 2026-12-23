#!/usr/bin/env python3
"""Lanternwing end to end: real pages in Chrome, tests/mock_relay.py standing in for the relay. e2e.py [test names]"""
import os, shutil, struct, sys, tempfile, threading, time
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
