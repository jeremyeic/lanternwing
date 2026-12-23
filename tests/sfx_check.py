#!/usr/bin/env python3
"""Renders every sound and all the music, measures them, then works the switches in a live page.
  ../games-ios/.venv/bin/python tests/sfx_check.py           everything (about three minutes)
  ../games-ios/.venv/bin/python tests/sfx_check.py levels    just the table of levels, with the LV each effect would need
  ../games-ios/.venv/bin/python tests/sfx_check.py live      just the live page"""
import functools, http.server, json, math, os, re, sys, threading
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# loudness wanted, in dB: the loudest 125 ms above 250 Hz, which is about what a phone speaker plays
WANT = {'tap': -28, 'lift': -29, 'hover': -23.5, 'no': -23, 'shelf': -23, 'place': -23, 'swap': -24, 'overboard': -22, 'roll': -22, 'float': -19.5, 'strap': -19.5, 'drift': -22, 'move': -20.5, 'gust': -20, 'late': -21,
        'lamp': -19.5, 'boat-off': -20.5, 'join': -18.5, 'turn': -18.5, 'wings-ok': -18.5, 'bell': -18, 'surge': -19, 'lost': -17.5, 'home': -14.5}
LEN = {'tap': (.02, .3), 'lift': (.03, .3), 'roll': (.5, 1.3), 'home': (3.5, 6.5), 'lost': (2.2, 4.8), 'bell': (1.2, 3.6)}            # seconds; anything else .1 to 2.6
MUSIC = -37                                                       # and the music's average, over the first minute
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=R)); threading.Thread(target=srv.serve_forever, daemon=True).start()
# counts audio contexts, and records everything that reaches a live page's speaker
TAP = """(() => { const C = AudioContext; window.MADE = 0; window.AudioContext = class extends C { constructor(...a){ super(...a); window.MADE++; } };
  const con = AudioNode.prototype.connect; window.REC = []; window.CTX = null;
  const REC_JS = "registerProcessor('rec', class extends AudioWorkletProcessor { process([i]){ const L = i[0], R = i[1] || L, o = new Float32Array(128); if (L) for (let k = 0; k < 128; k++) o[k] = (L[k] + R[k]) / 2; this.port.postMessage({t: currentTime, a: o}); return true; } })";
  AudioNode.prototype.connect = function(d, ...a){ const c = this.context;      // recorded on the audio thread, so a busy page can't tear it
    if (d instanceof AudioDestinationNode && !(c instanceof OfflineAudioContext) && !c.__rec && this instanceof WaveShaperNode){ c.__rec = true; window.CTX = c;
      c.audioWorklet.addModule(URL.createObjectURL(new Blob([REC_JS], {type: 'text/javascript'}))).then(() => { const n = new AudioWorkletNode(c, 'rec', {numberOfOutputs: 0}); n.port.onmessage = e => { REC.push(e.data); if (REC.length > 12000) REC.shift(); }; con.call(this, n); }); }
    return con.call(this, d, ...a); };
  window.span = (t0, t1) => { let e = 0, n = 0, j = 0, pk = 0, p = null; for (const r of REC) if (r.t >= t0 && r.t < t1) for (const x of r.a){ e += x * x; n++; pk = Math.max(pk, Math.abs(x)); if (p !== null) j = Math.max(j, Math.abs(x - p)); p = x; } return {rms: 20 * Math.log10(Math.max(1e-7, Math.sqrt(e / Math.max(1, n)))), jump: j, peak: pk, n}; };
})();"""
bad = []
def ok(c, what):
    print(('ok    ' if c else 'FAIL  ') + what)
    if not c: bad.append(what)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True); pg = b.new_page(); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('request', lambda r: errs.append('asked for ' + r.url) if not re.search(r'/tests/sfx\.html|/src/sfx\.js|favicon|^blob:', r.url) else None)
    pg.route('**/favicon.ico', lambda r: r.fulfill(status=204)); pg.add_init_script(TAP)
    pg.goto(f'http://127.0.0.1:{srv.server_port}/tests/sfx.html'); J = pg.evaluate
    names = J('SFX.names'); design = open(os.path.join(R, 'DESIGN.md'), encoding='utf-8').read()
    asked = re.search(r'Names: (tap[^.]*)\.', design).group(1).split(', ')
    LIVE = 'live' in sys.argv; TABLE = 'levels' in sys.argv; src = open(os.path.join(R, 'src/sfx.js'), encoding='utf-8').read(); lv = {}
    print(f"{'':10} {'raw peak':>8} {'peak':>6} {'all':>6} {'phone':>6} {'want':>6} {'length':>6}   level to use")
    for n in [] if LIVE else names:
        raw = [J('a => measure(...a)', [n, 7 if n in ('home', 'lost') else 4, {'raw': True}]) for _ in range(4)]; m = J('a => measure(...a)', [n, 7]); ph = sum(x['phone'] for x in raw) / 4; rp = max(x['peak'] for x in raw)
        now = float(re.search(r"[{ ]'?" + re.escape(n) + r"'?: \[([\d.]+),", src).group(1)); lv[n] = now * 10 ** ((WANT[n] - ph) / 20)
        print(f"{n:10} {rp:8.3f} {m['peak']:6.3f} {m['full']:6.1f} {m['phone']:6.1f} {WANT[n]:6.1f} {m['len']:6.2f}   {lv[n]:.3g}")
        lo, hi = LEN.get(n, (.1, 2.6))
        if not TABLE:
            t = [w for w, c in {'NaN': m['nan'], 'silent': m['peak'] < .01, 'peak': m['peak'] >= .95, 'leans on the limiter': rp > .75, 'loudness': abs(ph - WANT[n]) > 1.5, 'length': not lo <= m['len'] <= hi, 'starts late': m['first'] > .06, 'never ends': m['end'] > -70, 'clicks': m['spikes'] + sum(x['spikes'] for x in raw) > 2, 'offset': abs(m['dc']) > .002}.items() if c]
            if t: ok(False, f'{n}: ' + ', '.join(t))
    if TABLE: print(json.dumps({k: float(f'{v:.3g}') for k, v in lv.items()}))
    ok(sorted(names) == sorted(asked), 'the names are the ones in DESIGN.md')
    mus = {}
    for m in [] if LIVE else J('SFX.moods'):
        x = J('a => measure(...a)', ['music:' + m, 60]); r = J('a => measure(...a)', ['music:' + m, 60, {'raw': True}]); mus[m] = x['all']
        print(f"music {m:7} raw peak {r['peak']:.3f}  peak {x['peak']:.3f}  average {x['all']:.1f} dB (phone), loudest moment {x['phone']:.1f}")
        if not TABLE: ok(abs(x['all'] - MUSIC) < 1.5, f'{m} sits at {MUSIC} dB')
    if TABLE: b.close(); sys.exit()
    ok(all(J('a => measure(...a)', [n, 3, {'n': k}])['peak'] < .8 for n in ('place', 'lift', 'lamp', 'float', 'strap') for k in (1, 3, 6)), 'n from 1 to 6 is fine')
    for pile in ('home+bell+turn+music:last', 'roll+place+wings-ok+surge+bell+join+music:last', '+'.join(n for n in names) + '+music:last'):
        x = J('a => measure(...a)', [pile, 7]); r = J('a => measure(...a)', [pile, 7, {'raw': True}]); ok(x['peak'] < .95 and not x['nan'], f"at once, {pile.count('+') + 1} of them: {r['peak']:.2f} before the limiter, {x['peak']:.3f} after")
    q = J('''async () => { const go = async raw => { const a = await SFX.render('hover', 2, {v: .05, raw}); let e = 0; for (const x of a) e += x * x; return Math.sqrt(e); }; const r = [0, 0]; for (let i = 0; i < 6; i++){ r[0] += await go(false); r[1] += await go(true); } return r[0] / r[1]; }'''); ok(.93 < q < 1.07, f'the limiter leaves quiet sounds alone (x{q:.3f})')
    for m in [] if LIVE else J('SFX.moods'):
        s = J('m => seam(m)', m); print('      ' + json.dumps({k: round(v, 4) if isinstance(v, float) else v for k, v in s.items()}))
        ok(not s['nan'] and not s['spikes'] and s['same'] < -40 and s['jumpSeam'] <= s['jumpElse'] * 1.05 and s['burstSeam'] <= s['burstElse'] * 1.05 and abs(s['before'] - s['after']) < 9, f"{m}: {s['loop']:.0f} s round, no click at the join or anywhere, the same every time")
        ok(s['top'] - s['low'] < 12, f"{m}: no holes and no outbursts ({s['low']:.0f} to {s['top']:.0f} dB)")
    # ---- a live page ----
    J("SFX.play('bell'); SFX.music('home'); SFX.hold(false)"); pg.wait_for_timeout(200)
    ok(J('MADE') == 0 and J('SFX.stats().state') == 'none', 'nothing exists before the first tap')
    pg.mouse.click(5, 5); pg.wait_for_timeout(2500); ok(J('MADE') == 1 and J('SFX.stats().state') == 'running', 'a tap starts it'); now = lambda: J('CTX.currentTime')
    ok(J('span(CTX.currentTime - 1, CTX.currentTime).rms') > -60, 'music asked for before the tap is playing')
    def silent(js, what, back):
        J("SFX.play('bell'); SFX.play('home')"); pg.wait_for_timeout(300); loud = J('span(CTX.currentTime - .15, CTX.currentTime).rms')
        t = J(f'(() => {{ const t = CTX.currentTime; {js}; return t; }})()'); pg.wait_for_timeout(700); s = J(f'span({t} + .075, {t} + .6)'); st = J('SFX.stats()')
        ok(loud > -50 and s['rms'] < -75, f"{what}: {loud:.0f} dB, then {s['rms']:.0f} within 75 ms"); J(back); pg.wait_for_timeout(2600); return st
    J("SFX.musicOn(false)"); pg.wait_for_timeout(300); st = silent('SFX.on(false)', 'on(false) with no music', 'SFX.on(true)'); ok(st['fx'] == 0, 'and its voices are freed'); pg.wait_for_timeout(4500)
    J('SFX.musicOn(true)'); pg.wait_for_timeout(2500); a = J('span(CTX.currentTime - 1, CTX.currentTime).rms'); t = J("(() => { const t = CTX.currentTime; SFX.musicOn(false); return t; })()"); pg.wait_for_timeout(700); s = J(f'span({t} + .06, {t} + .6)'); st = J('SFX.stats()')
    ok(a > -60 and s['rms'] < -70 and st['music'] == 0, f"musicOn(false) alone: {a:.0f} dB, then {s['rms']:.0f}, voices freed"); J("SFX.musicOn(true); SFX.music('flight')"); pg.wait_for_timeout(3000)
    base = J('span(CTX.currentTime - 2.5, CTX.currentTime)'); J("SFX.play('bell'); SFX.play('home')"); pg.wait_for_timeout(500); a = J('span(CTX.currentTime - .2, CTX.currentTime).rms'); t = J("(() => { const t = CTX.currentTime; SFX.on(false); return t; })()"); pg.wait_for_timeout(2700); s = J(f'span({t} + .075, {t} + .6)'); s2 = J(f'span({t} + 1, {t} + 2.5)')
    ok(a > base['rms'] + 8 and -60 < s['rms'] < base['rms'] + 4 and s['peak'] < base['peak'] * 1.3 and J('SFX.stats().fx') == 0, f"on(false) with music on: {a:.0f} dB, then {s['rms']:.0f}, against {base['rms']:.0f} for the music alone"); ok(abs(s2['rms'] - base['rms']) < 4, f"and the music steps forward again ({s2['rms']:.0f} dB)"); J("SFX.on(true)")
    st = silent('SFX.hold(true)', 'hold(true)', 'SFX.play("bell"); SFX.unlock(); 0'); ok(st['fx'] + st['music'] == 0 and st['state'] == 'suspended', 'held: suspended, nothing left over'); ok(J('SFX.stats().state') == 'suspended' and J('MADE') == 1, 'a tap while held does nothing')
    J('SFX.hold(false)'); pg.wait_for_timeout(2500); ok(J('SFX.stats().state') == 'running' and J('span(CTX.currentTime - 1, CTX.currentTime).rms') > -60, 'let go: the music comes back')
    J('for (let i = 0; i < 7; i++) SFX.hold(i % 2 === 0)'); pg.wait_for_timeout(600); ok(J('SFX.stats().state') == 'suspended', 'hold flicked on and off ends held'); J('SFX.hold(false)'); pg.wait_for_timeout(2500)
    for a, c in (('flight', 'last'), ('last', 'flight'), ('flight', 'home'), ('home', 'last'), ('last', 'home')):
        J(f"SFX.music('{a}')"); pg.wait_for_timeout(4500); t = now(); J(f"SFX.music('{c}')"); pg.wait_for_timeout(5000)
        w = [J(f'span({t} + {i * .5}, {t} + {i * .5 + .5})') for i in range(9)]; ref = J(f'span({t} - 3, {t})'); ok(min(x['rms'] for x in w) > ref['rms'] - 16 and max(x['jump'] for x in w) < .03, f"{a} to {c}: {' '.join(str(round(x['rms'])) for x in w)} dB, biggest step {max(x['jump'] for x in w):.3f} (before: {ref['jump']:.3f})")
    ok(J('SFX.stats().playing') == 'home', 'and the mood is the last one asked for')
    J("SFX.music(null)"); pg.wait_for_timeout(5000); st = J('SFX.stats()'); ok(st['nodes'] == 0, 'music(null) fades out and frees everything')
    mx = J("(async () => { let m = 0, k = 0; for (let i = 0; i < 40; i++){ SFX.play('place'); m = Math.max(m, SFX.stats().fx); k = Math.max(k, SFX.stats().nodes); await sleep(35); } return [m, k]; })()"); pk = J('span(CTX.currentTime - 1.4, CTX.currentTime)'); one = J('a => measure(...a)', ['place', 1])
    ok(mx[0] <= 3 and pk['peak'] < one['peak'] * 2.2, f"40 quick places: {mx[0]} voices, {mx[1]} nodes at most, peak {pk['peak']:.2f} against {one['peak']:.2f} for one")
    J("for (let i = 0; i < 5; i++) for (const n of SFX.names) SFX.play(n)"); st = J('SFX.stats()'); pg.wait_for_timeout(400); x = J('span(CTX.currentTime - .4, CTX.currentTime)'); ok(st['fx'] <= 12 and x['peak'] < .95, f"everything asked for at once: {st['fx']} voices, {st['nodes']} nodes, peak {x['peak']:.2f}")
    pg.wait_for_timeout(8000); ok(J('SFX.stats().nodes') == 0, 'and all of it is freed')
    J("for (const x of [undefined, null, 'nope', '__proto__', 'constructor', 7, {}]){ SFX.play(x); SFX.music(x); } SFX.play('tap', null); SFX.play('tap', {v: 'x', n: NaN}); SFX.play('lamp', {v: -4, n: 99}); SFX.play('lamp', {v: Infinity, n: -3}); SFX.hold(); SFX.on(true); SFX.musicOn(true); SFX.init(); SFX.unlock()"); r = J("Promise.all([SFX.render('nope', 1), SFX.render(null, 'x'), SFX.render('music:zz', 1)]).then(a => a.map(x => x.length + ':' + x.peak))"); ok(all(x.endswith(':0') for x in r), 'odd arguments are shrugged off')
    J("SFX.music('flight')"); pg.wait_for_timeout(12000); st = J('SFX.stats()'); ok(st['nodes'] < 500, f"a flight in full swing: {st['music']} voices, {st['nodes']} nodes")
    pg.close(run_before_unload=False); pg2 = b.new_page(); pg2.on('pageerror', lambda e: errs.append(str(e))); pg2.add_init_script('delete window.AudioContext; delete window.webkitAudioContext; delete window.OfflineAudioContext; delete window.StereoPannerNode;')
    pg2.goto(f'http://127.0.0.1:{srv.server_port}/tests/sfx.html'); pg2.mouse.click(5, 5); pg2.click('#fx-bell'); ok(pg2.evaluate("SFX.render('bell', 1).then(a => a.length)") == 44100, 'a browser with no WebAudio: silent, no errors')
    ok('</scr' + 'ipt' not in src and 'fetch(' not in src and 'import ' not in src, 'plain script'); ok(not errs, 'no console errors ' + str(errs[:4])); b.close()
print('SFX CHECK: ' + ('all passed' if not bad else f'{len(bad)} FAILED')); sys.exit(1 if bad else 0)
