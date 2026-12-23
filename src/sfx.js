// ===== SFX: every sound effect and all the music, made in code with WebAudio (no audio files) =====
// SFX.init()                     once at the start: listens for taps (the first one starts the sound) and for the page being hidden
// SFX.unlock()                   from any tap, as often as you like. iPhones count a finger going up or a click, not one going down
// SFX.play(name, {v, n})         fire and forget. v = loudness 0..1 (1 if left out). n = which one, 1 up: a die's number for
//                                place, lift and lamp, how many are done for float and strap. It lifts the pitch a little
// SFX.music('home'|'flight'|'last'|null)   fades between moods; 'last' picks the tune up at the bar 'flight' had reached
// SFX.on(bool)                   the effects switch.  SFX.musicOn(bool)   the music switch.  Off is silent at once
// SFX.hold(bool)                 silent at once and lets go of the audio session (play by sound uses the microphone)
// SFX.names, SFX.moods, SFX.loop(mood) -> seconds, SFX.stats()
// SFX.render(name, seconds, {n, raw}) -> Promise<Float32Array>   for tests: 'bell', 'music:flight', or several, 'roll+bell+music:last'.
//                                It carries .peak, the higher of the two channels. raw leaves the limiter out
// Nothing here throws, and nothing is created before the first unlock.
//
// An effect is a short recipe in FX made of T (tone), N (noise) and the small instruments under them. Each play is one
// "voice", taken apart when its last source ends. Loudness is levelled in LV; tests/sfx_check.py measures it.
const SFX = (() => {
  'use strict';
  const W = typeof window !== 'undefined' ? window : {}, DOC = typeof document !== 'undefined' ? document : null;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);          // MIDI note to Hz. Everything pitched belongs to E flat major
  const rnd = (a, b) => a + Math.random() * (b - a);
  const num = (v, d, lo, hi) => { v = v == null ? NaN : +v; return v === v ? Math.min(hi, Math.max(lo, v)) : d; };
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const ms = () => W.performance ? performance.now() : Date.now();
  const quiet = p => { try { if (p && p.catch) p.catch(() => {}); } catch (_) {} };
  const seeded = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // ---------- one kit per context: buses, limiter, reverb ----------
  const WAVES = {                                            // harmonic levels, first is the fundamental
    soft: [1, .3, .16, .07, .04],
    reed: [1, .5, .44, .2, .22, .1, .1, .05, .05, .03],      // a small squeezebox
    bass: [1, .72, .44, .28, .15, .08, .04],                 // the upper ones are what a phone can play
  };
  const shared = {};                                         // noise and reverb, made once per sample rate, the same every time
  function buffers(c){
    const r = c.sampleRate; if (shared[r]) return shared[r];
    const mk = (s, ch) => c.createBuffer(ch, Math.floor(s * r), r), rand = seeded(7);
    const noise = mk(2.3, 1), w = noise.getChannelData(0); for (let i = 0; i < w.length; i++) w[i] = rand() * 2 - 1;
    const ir = mk(1.9, 2);                                   // night air over water: a few soft early answers, a tail that darkens
    for (let ch = 0; ch < 2; ch++){ const d = ir.getChannelData(ch), n = d.length; let y = 0;
      for (let i = 0; i < n; i++){ const t = i / n; y += (.42 * Math.pow(1 - t, 3) + .05) * (rand() * 2 - 1 - y); d[i] = y * Math.exp(-5.2 * t) * Math.min(1, i / (.02 * r)) * (1 - t); }
      for (const [at, g] of [[.017, .22], [.029, -.16], [.047, .12]]) d[Math.floor((at + ch * .0031) * r)] += g; }
    return shared[r] = {noise, ir};
  }
  let guard = null;
  function guardCurve(){                                     // the last stop: straight up to 0.6, then bends, never past 0.9
    if (guard) return guard; const n = 2049; guard = new Float32Array(n);
    for (let i = 0; i < n; i++){ const x = (i / (n - 1) * 2 - 1) * 2, v = Math.abs(x); guard[i] = Math.sign(x) * (v < .6 ? v : .6 + .3 * Math.tanh((v - .6) / .3)); }
    return guard;
  }
  const MAKEUP = .78;                                        // undoes the gain a compressor adds by itself (measured by the test)
  function kit(c, raw){
    const g = v => { const n = c.createGain(); n.gain.value = v; return n; }, K = {c, b: buffers(c), waves: {}, fx: g(1), mus: g(1), musWet: g(1), verb: g(1), ret: g(1), master: g(1), off: false};
    const hp = f => { const n = c.createBiquadFilter(); n.type = 'highpass'; n.frequency.value = f; return n; }, wetCut = hp(240), low = hp(45), conv = c.createConvolver();
    conv.buffer = K.b.ir; K.musWet.connect(K.verb); K.verb.connect(wetCut); wetCut.connect(conv); conv.connect(K.ret); K.ret.connect(K.master); K.fx.connect(K.master); K.mus.connect(K.master); K.master.connect(low);
    if (raw){ low.connect(c.destination); return K; }
    const comp = c.createDynamicsCompressor(), P = {threshold: -6, knee: 6, ratio: 12, attack: .003, release: .18}; for (const k in P) comp[k].value = P[k];
    const pre = g(.5 * MAKEUP), clip = c.createWaveShaper(); clip.curve = guardCurve();
    low.connect(comp); comp.connect(pre); pre.connect(clip); clip.connect(c.destination);
    return K;
  }

  // ---------- voices ----------
  let V = null;                                              // the voice being built (a recipe runs start to finish in one go)
  function voice(K, t, o){
    const c = K.c, out = c.createGain(), v = {K, c, t, out, n: [out], src: [], left: 0, name: o.name || '', home: o.home, dead: false};
    out.gain.value = o.gain == null ? 1 : o.gain; out.connect(o.to || K.fx);
    if (o.wet){ const w = c.createGain(); w.gain.value = o.wet; out.connect(w); w.connect(o.wetTo || K.verb); v.n.push(w); }
    if (v.home) v.home.add(v);
    return v;
  }
  function free(v){
    if (v.dead) return; v.dead = true; if (v.home) v.home.delete(v);
    for (const s of v.src){ s.onended = null; try { s.stop(); } catch (_) {} }
    for (const n of v.n) try { n.disconnect(); } catch (_) {}
    v.n = v.src = [];
  }
  function glide(p, to, t, tau){ const v = p.value; p.cancelScheduledValues(0); p.setValueAtTime(v, t); p.setTargetAtTime(to, t, tau); }   // from wherever it is now, so no jump
  function cutoff(v){                                        // out in a few milliseconds, then taken apart
    try { glide(v.out.gain, 0, v.c.currentTime, .004); } catch (_) {}
    if (v.home) v.home.delete(v); setTimeout(() => free(v), 40);
  }
  function build(v, fn, a){ V = v; try { fn(a); } finally { V = null; } if (!v.left) free(v); return v; }
  const keep = n => { V.n.push(n); return n; };
  function start(s, t, end, off){
    const v = V; v.src.push(s); v.n.push(s); v.left++;
    s.onended = () => { if (--v.left <= 0) free(v); };
    off == null ? s.start(t) : s.start(t, off); s.stop(end);
  }
  function path(p, s, t){                                    // a value, or [from, to, seconds, to, seconds…] on exponential ramps
    const one = typeof s === 'number'; p.value = one ? s : s[0];      // set now as well: browsers read the old value for the first few samples
    p.setValueAtTime(p.value, t); if (!one) for (let i = 1; i < s.length; i += 2){ t += s[i + 1]; p.exponentialRampToValueAtTime(s[i], t); }
  }
  // filters (lp, hp, bp, with q) > beat (am: [Hz path, depth]) > envelope (a rise, h hold, d fall, g level) > pan (p)
  function chain(o, t){
    const c = V.c, a = o.a == null ? .002 : o.a, h = o.h || 0, d = o.d == null ? .1 : o.d, pk = o.g == null ? .3 : o.g, G = keep(c.createGain()), g = G.gain, end = t + a + h + d + .01;
    let head = G, last = G;
    g.value = 0; g.setValueAtTime(0, t); g.linearRampToValueAtTime(pk, t + a);      // 0 from the outset: a new gain is 1, and one sample of that is a click
    if (h) g.setValueAtTime(pk, t + a + h);
    g.exponentialRampToValueAtTime(pk * .001, t + a + h + d); g.linearRampToValueAtTime(0, end - .004);
    if (o.am){ const m = keep(c.createGain()), l = c.createOscillator(), x = keep(c.createGain()); m.gain.value = 1 - o.am[1] / 2; x.gain.value = o.am[1] / 2;
      path(l.frequency, o.am[0], t); l.connect(x); x.connect(m.gain); start(l, t, end); m.connect(head); head = m; }
    for (const [k, type] of [['bp', 'bandpass'], ['hp', 'highpass'], ['lp', 'lowpass']]) if (o[k]){ const f = keep(c.createBiquadFilter()); f.type = type; f.Q.value = o.q == null ? .8 : o.q; path(f.frequency, o[k], t); f.connect(head); head = f; }
    if (o.p && c.createStereoPanner){ last = keep(c.createStereoPanner()); last.pan.value = o.p; G.connect(last); }
    last.connect(V.out);
    return {head, end};
  }
  function T(o){                                             // tone: w wave, f pitch path, two: a pair ± cents apart, vib: [Hz, cents]
    const c = V.c, t = V.t + (o.t || 0), {head, end} = chain(o, t), w = o.w || 'sine';
    for (const ct of o.two ? [-o.two, o.two] : [0]){
      const s = c.createOscillator(), H = WAVES[w];
      if (H) s.setPeriodicWave(V.K.waves[w] = V.K.waves[w] || c.createPeriodicWave(new Float32Array(H.length + 1), new Float32Array([0, ...H]))); else s.type = w;
      path(s.frequency, o.f, t); if (ct) s.detune.value = ct;
      if (o.vib){ const l = c.createOscillator(), x = keep(c.createGain()); l.frequency.value = o.vib[0]; x.gain.value = o.vib[1]; l.connect(x); x.connect(s.detune); start(l, t, end); }
      s.connect(head); start(s, t, end);
    }
  }
  function N(o){                                             // noise; at: a fixed place in the noise, for the music
    const s = V.c.createBufferSource(), t = V.t + (o.t || 0), {head, end} = chain(o, t);
    s.buffer = V.K.b.noise; s.loop = true; s.connect(head); start(s, t, end, o.at == null ? rnd(0, 2) : o.at);
  }

  // ---------- small instruments (t, then pitch, then level) ----------
  const wood = (t, f, g, d) => { f *= rnd(.98, 1.02); [[1, 1, 1], [2.71, .42, .5], [4.9, .16, .3]].forEach(([r, k, e]) => T({t, f: f * r, a: .001, d: d * e, g: g * k})); N({t, a: .001, d: .012, g: g * .5, bp: 1500, q: .7}); };
  const enamel = (t, k, g) => { k *= rnd(.97, 1.03); T({t, f: 1850 * k, a: .001, d: .04, g: g * .45}); T({t, f: 2790 * k, a: .001, d: .022, g: g * .2}); N({t, a: .001, d: .01, g: g * .4, bp: 2900 * k, q: 1}); };
  const die = (t, k, g) => { enamel(t, k, g); wood(t + .001, 300 * k, g * .8, .075); };             // enamel on a wooden tray
  const tine = (t, m, g, d, p) => { const f = hz(m); T({t, f, a: .002, d, g, p}); T({t, f: f * 2.005, a: .002, d: d * .45, g: g * .16, p}); T({t, f: f * 5.4, a: .001, d: .05, g: g * .1, p}); };   // a plucked wooden-box tine
  const glow = (t, m, g, a, h, d, o) => T(Object.assign({t, w: 'soft', two: 5, f: hz(m), a, h, d, g, lp: 1900}, o));
  const reed = (t, m, g, h, o) => T(Object.assign({t, w: 'reed', two: 4, f: hz(m), a: .05, h, d: .28, g, lp: 1900, vib: [4.6, 5]}, o));
  const BRASS = [[.5, .3, 1.1], [1, .6, 1], [1.19, .26, .75], [1.5, .2, .55], [2.01, .4, .5], [2.52, .13, .32], [3.02, .11, .26], [4.14, .07, .12]];
  const brass = (t, m, g, d, p) => { for (const [r, k, e] of BRASS) T({t, f: hz(m) * r, a: .0015, d: d * e, g: g * k, p}); N({t, a: .001, d: .02, g: g * .35, bp: 2600}); };
  const drop = (t, f, g) => T({t, f: [f, f * 1.12, .015, f * 2.3, .055], a: .004, h: .02, d: .06, g});      // a bubble closes: the pitch runs up
  const wash = (t, a, h, d, g, f, o) => N(Object.assign({t, a, h, d, g, bp: f, q: .6}, o));             // water along the hull
  const creak = (t, d, g, f, o) => { for (const [b, k] of [[430, 1], [760, .6]]) T(Object.assign({t, w: 'sawtooth', f, a: d * .25, h: d * .3, d: d * .45, g: g * k * 3.2, bp: [b, b * 1.18, d * .5, b * .92, d * .5], q: 7}, o)); };   // slow stick and slip in old timber
  const prop = (t, a, h, d, g, f, beat, p) => { T({t, w: 'soft', two: 7, f, a, h, d, g, am: [beat, .85], lp: 1300, p}); N({t, a, h, d, g: g * 2, bp: 620, q: .8, am: [beat, .95], p}); };
  const canvas = (t, g, d) => { N({t, a: .006, d, g, bp: [900, 320, d], q: .7}); T({t, f: [210, 120, .06], a: .003, d: .1, g: g * .5}); };
  const CLIMB = [0, 2, 4, 7, 9, 12];                         // the steps n lifts a sound by

  // ---------- the effects ----------
  // [level, reverb send]
  const LV = {
    tap: [0.746, 0], roll: [0.83, .06], lift: [1.08, .02], place: [1.02, .05], no: [0.802, .02], 'wings-ok': [0.564, .22], drift: [0.683, .16], hover: [0.753, .1], move: [0.741, .12], surge: [0.74, .14],
    lamp: [0.431, .2], 'boat-off': [0.684, .4], float: [0.725, .14], strap: [0.982, .1], shelf: [0.838, .08], swap: [1.09, .05], overboard: [0.693, .16], bell: [0.918, .3], gust: [1.31, .16], late: [0.772, .3],
    home: [0.546, .3], lost: [0.601, .3], turn: [0.647, .2], join: [0.669, .2],
  };
  const BIG = {home: 4.4, lost: 3};                          // the music steps back for these (seconds)
  const FX = {
    tap(){ wood(0, 520, .5, .05); },
    roll(){ let t = 0; for (let i = 0; i < 11; i++){ die(t, rnd(.86, 1.16), .55 * (1 - i * .055)); t += i < 4 ? rnd(.025, .05) : .045 + i * .008 + rnd(0, .02); }      // four dice tumble and settle
      N({a: .05, h: .2, d: .35, g: .12, bp: [1500, 700, .5]}); },
    lift(n){ enamel(0, 1 + n * .03, .5); T({f: [500, 760, .05], a: .006, d: .06, g: .16}); },
    place(n){ enamel(0, .92 + n * .025, .3); wood(.003, 340 + n * 9, .42, .15); wood(.012, 196, .3, .14); enamel(.055, 1.05, .07); },
    no(){ for (const [t, f] of [[0, 277], [.13, 233]]){ T({t, w: 'soft', f: [f * 1.05, f, .03], a: .006, h: .02, d: .13, g: .4, lp: 1100}); wood(t, f * 1.5, .16, .06); } },
    // the wings agree: canvas fills, three notes rise
    'wings-ok'(){ canvas(0, .5, .22); [70, 75, 79].forEach((m, i) => tine(.09 + i * .12, m, .42 + i * .04, .7 + i * .2, (i - 1) * .25)); glow(.1, 63, .13, .1, .25, .7); },
    drift(){ creak(0, .85, .8, [31, 24, .4, 34, .45]); wash(.05, .3, .1, .6, .32, [380, 700, .35, 300, .6], {p: -.2}); glow(.08, 63, .085, .12, .2, .5, {f: [hz(63), hz(62), .5]}); glow(.08, 56, .085, .12, .2, .5); },
    hover(){ prop(0, .15, .45, .55, .26, 155.6, [9, 7, 1.1], -.35); prop(.03, .15, .45, .55, .24, 156.8, [9.6, 7.3, 1.1], .35); drop(.34, 420, .13); drop(.78, 350, .1); glow(.1, 70, .07, .2, .3, .5); },
    move(){ prop(0, .22, .4, .6, .24, [155.6, 196, .5, 174.6, .7], [9, 17, .5, 11, .7], -.35); prop(.02, .22, .4, .6, .22, [156.8, 197.6, .5, 176, .7], [9.7, 17.8, .5, 11.4, .7], .35);
      wash(.08, .4, .1, .75, .55, [420, 1000, .5, 380, .7]); drop(.95, 460, .12); tine(.62, 75, .13, .5); },
    surge(){ prop(0, .2, .85, .6, .26, [155.6, 261.6, .6, 233, .5, 174.6, .55], [10, 25, .6, 21, .5, 11, .55], -.35); prop(.02, .2, .85, .6, .24, [156.8, 263.5, .6, 235, .5, 176, .55], [10.8, 26, .6, 22, .5, 12, .55], .35);
      wash(.05, .32, .05, .5, .65, [450, 1500, .4, 600, .45], {p: -.3}); wash(.62, .32, .05, .75, .7, [500, 1700, .35, 380, .75], {p: .3}); tine(.4, 75, .16, .4); tine(1, 79, .18, .6); },
    // a shutter clicks, the paper warms; n (the die) says how high the signal is
    lamp(n){ const m = 63 + (n ? [0, 0, 4, 4, 9, 9][n - 1] : 4); wood(0, 760, .22, .03); N({t: .03, a: .05, d: .2, g: .22, bp: [700, 1900, .12, 900, .15]}); [m, m + 7, m + 12].forEach((k, i) => glow(.05 + i * .03, k, .2 - i * .04, .16, .14, .75, {vib: [5.5, 4]})); tine(.06, m + 12, .2, .8); },
    'boat-off'(){ reed(0, 67, .3, .13, {p: .1, lp: 1300}); reed(.27, 72, .3, .32, {p: .3, lp: [1300, 700, .7], d: .5}); reed(.27, 67, .14, .32, {p: .3, lp: 1000, d: .5}); wash(.3, .3, .1, .7, .26, [600, 350, .9], {p: .45}); [.42, .66, .9].forEach((t, i) => drop(t, 480 - i * 40, .12 - i * .03)); },
    float(n){ const k = CLIMB[Math.max(0, n - 1)]; [0, .055, .105].forEach((t, i) => wood(t, 620 + i * 60, .28, .035)); N({t: .15, a: .015, d: .2, g: .42, bp: [1100, 420, .18]}); T({t: .15, f: [240, 130, .07], a: .004, d: .14, g: .45}); drop(.24, 400, .28); tine(.2, 70 + k, .36, .7); },
    strap(n){ const k = CLIMB[Math.max(0, n - 1)]; N({a: .1, h: .03, d: .07, g: 1, bp: [500, 1500, .18], q: 1.6, am: [[24, 58, .18], .8]}); T({w: 'sawtooth', f: [46, 82, .18], a: .09, h: .03, d: .06, g: 1.2, bp: [500, 900, .18], q: 5}); wood(.2, 240, .42, .09); wood(.215, 410, .22, .06); tine(.21, 70 + k, .34, .55); },
    shelf(){ enamel(0, .9, .4); T({f: 330, a: .002, d: .14, g: .4}); wood(.002, 440, .45, .09); tine(.02, 67, .14, .35); },
    swap(){ N({a: .06, d: .1, g: .42, bp: [1000, 1900, .13], q: 1}); enamel(.075, 1.12, .26); wood(.077, 420, .26, .1); N({t: .12, a: .05, d: .09, g: .36, bp: [1800, 900, .12], q: 1}); enamel(.215, .92, .28); wood(.218, 340, .36, .13); },
    overboard(){ T({f: [680, 390, .2], a: .05, d: .15, g: .1}); N({t: .2, a: .004, d: .16, g: .5, bp: [1500, 500, .13]}); drop(.21, 330, .5); drop(.34, 520, .26); drop(.43, 680, .15); wash(.24, .08, .05, .45, .2, [700, 350, .5]); },
    bell(){ brass(0, 75, .4, 1.7, -.08); brass(.3, 75, .48, 2.5, .08); },
    gust(){ wash(0, .5, .1, .85, .8, [360, 1150, .5, 420, .9], {q: 1.5, p: -.25}); wash(.12, .5, .05, .8, .4, [700, 1900, .5, 800, .8], {q: 2, p: .35}); N({t: .3, a: .12, h: .25, d: .35, g: .45, bp: 520, q: .9, am: [[15, 24, .3, 11, .4], .95]}); canvas(.42, .3, .16); },
    // someone is out there: two low notes that don't quite agree, and a timber answers
    late(){ reed(0, 58, .3, .3, {a: .1, lp: 1100, p: .4}); reed(.02, 65, .16, .28, {a: .1, lp: 1000, p: .4}); reed(.5, 57, .3, .42, {a: .1, d: .6, lp: [1100, 600, .9], p: .3}); reed(.52, 63, .16, .4, {a: .1, d: .6, lp: 900, p: .3}); creak(.95, .7, .7, [28, 36, .5]); drop(1.5, 380, .1); },
    // floats touch the water, the tune's first bar turns towards home, and every lantern is lit
    home(){ wash(0, .12, .2, 1.5, .5, [1500, 600, .7, 350, 1]); T({f: [190, 110, .12], a: .006, d: .25, g: .35}); drop(.3, 380, .14); drop(.55, 460, .1);
      const chord = (t, ms, h, d, g) => ms.forEach((m, i) => glow(t + i * .02, m, g, .09, h, d, {p: (i - 1.5) * .25, lp: 1700}));
      chord(.1, [56, 60, 63, 67], .5, .6, .13); chord(1.05, [58, 60, 65, 68], .5, .6, .13); chord(2, [51, 58, 63, 67, 70], .9, 2.3, .14); T({t: 2, w: 'bass', f: hz(39), a: .01, h: .5, d: 1.8, g: .24, lp: 800});
      [[.1, 79], [.58, 70], [.9, 72], [1.05, 74], [1.53, 75], [1.85, 77]].forEach(([t, m]) => { tine(t, m, .4, .9); reed(t, m - 12, .07, .18); });
      tine(2, 79, .46, 1.8); tine(2, 75, .3, 1.6); reed(2, 67, .1, 1, {d: 1.2}); reed(2, 63, .08, 1, {d: 1.2}); brass(2, 75, .16, 2.4);
      [75, 79, 82, 84, 87, 91, 94].forEach((m, i) => tine(2.2 + i * .13, m, .24 - i * .02, 1.1, i % 2 ? .4 : -.4)); brass(3.4, 82, .07, 1.7, .3); },
    // a small sigh from the squeezebox, and the boat sits down in the water
    lost(){ [[0, 67, 60, .28], [.46, 63, 56, .26], [.92, 62, 55, .3]].forEach(([t, a, b, h]) => { reed(t, a, .3, h, {lp: 1500}); glow(t, b, .16, .06, h, .4); });
      reed(1.5, 60, .3, .5, {f: [hz(60), hz(60), .45, hz(58.6), .7], d: .8, lp: [1500, 1300, .4, 500, .9]}); glow(1.5, 51, .18, .06, .6, 1.1); glow(1.5, 56, .16, .06, .6, 1.1);
      creak(1.75, .7, .3, [32, 23, .6]); wash(1.6, .35, .1, .9, .24, [600, 320, 1]); drop(2.28, 300, .22); drop(2.5, 390, .15); drop(2.64, 500, .08); tine(2.75, 67, .1, .9); },
    turn(){ wood(0, 390, .2, .06); tine(0, 70, .42, .5, -.15); tine(.14, 75, .5, .9, .15); glow(.14, 63, .12, .03, .1, .5); },
    // two steps on the deck, then hello
    join(){ wood(0, 210, .5, .09); wood(.17, 235, .55, .09); [67, 70, 75].forEach((m, i) => tine(.32 + i * .1, m, .36 + i * .05, .6 + i * .2, (i - 1) * .3)); brass(.54, 87, .07, 1); glow(.34, 63, .12, .1, .2, .6); },
  };
  const names = Object.keys(LV);

  // ---------- the music ----------
  // One tune in six eighths to the bar, written out in eight-bar sections. Nothing in it is left to chance, so a loop is the same
  // every time round, and notes ring across the join because the player just carries on counting.
  const CH = {                                               // [bass, four notes above it]
    Ab: [44, 60, 63, 67, 70], Gm: [43, 58, 62, 65, 70], Fm: [41, 56, 60, 63, 68], EbB: [46, 58, 63, 67, 74], Bs: [46, 60, 63, 65, 68], Cm: [48, 58, 63, 67, 70], CmB: [46, 60, 63, 67, 72],
    Db: [49, 60, 65, 68, 72], Eb: [51, 58, 63, 65, 67], EbG: [43, 58, 63, 67, 70], Abm: [44, 59, 63, 65, 68], Ped: [39, 58, 63, 65, 70], PedD: [39, 61, 65, 68, 72],
    CmC: [36, 55, 60, 63, 70], DbC: [36, 56, 61, 65, 68], AbC: [36, 56, 60, 63, 67], FmC: [36, 56, 60, 65, 68], BbD: [38, 58, 62, 65, 70], G7: [43, 59, 62, 65, 68], Gs: [43, 60, 62, 65, 67], CmG: [43, 58, 60, 63, 67], Dm5: [38, 56, 60, 65, 68],
  };
  const CALM = {A: 'Ab Ab Gm Gm Fm Fm EbB Bs', a: 'Ab Ab Gm Cm Fm Db Eb Eb', B: 'Cm CmB Ab EbG Fm Cm Db Bs', R: 'Ab Ab Gm Gm Fm Abm EbB Eb', C: 'Ped PedD Ped PedD Cm Cm Fm Bs', D: 'Ab Gm Fm EbG Ab Bs Bs Bs'};
  const TENSE = {A: 'CmC CmC BbD BbD Fm Fm CmG G7', a: 'CmC CmC Gm CmC Fm Db CmG G7', B: 'CmC CmB Ab EbG Fm Dm5 Db CmG', R: 'CmC CmC BbD BbD Fm Abm CmG G7', C: 'CmC DbC CmC DbC AbC AbC FmC G7', D: 'Ab Gm Fm EbG AbC Gs Gs G7'};
  const TUNE = {                                             // [bar, eighth, note, eighths held]. A falls a sixth and climbs back, a step lower each time
    A: [[0, 0, 79, 3], [0, 3, 70, 2], [0, 5, 72, 1], [1, 0, 74, 5], [2, 0, 77, 3], [2, 3, 70, 2], [2, 5, 72, 1], [3, 0, 74, 4], [3, 4, 77, 2], [4, 0, 75, 3], [4, 3, 68, 2], [4, 5, 70, 1], [5, 0, 72, 3], [5, 3, 75, 2], [5, 5, 74, 1], [6, 0, 70, 6]],
    a: [[0, 0, 79, 3], [0, 3, 70, 2], [0, 5, 72, 1], [1, 0, 74, 3], [1, 3, 75, 2], [1, 5, 77, 1], [2, 0, 79, 4], [2, 4, 77, 2], [3, 0, 75, 5], [4, 0, 72, 3], [4, 3, 75, 2], [4, 5, 72, 1], [5, 0, 77, 3], [5, 3, 75, 2], [5, 5, 72, 1], [6, 0, 70, 6]],
    B: [[0, 3, 72, 2], [0, 5, 74, 1], [1, 0, 75, 3], [1, 3, 79, 3], [2, 0, 79, 2], [2, 2, 77, 1], [2, 3, 75, 3], [3, 0, 82, 3], [3, 3, 79, 3], [4, 0, 80, 3], [4, 3, 79, 2], [4, 5, 75, 1], [5, 0, 77, 3], [5, 3, 75, 2], [5, 5, 72, 1], [6, 0, 72, 3], [6, 3, 77, 3], [7, 0, 75, 4]],
    R: [[0, 0, 79, 3], [0, 3, 70, 2], [0, 5, 72, 1], [1, 0, 74, 5], [2, 0, 77, 3], [2, 3, 70, 2], [2, 5, 72, 1], [3, 0, 74, 5], [4, 0, 75, 3], [4, 3, 72, 3], [5, 0, 71, 3], [5, 3, 75, 3], [6, 0, 74, 3], [6, 3, 70, 3], [7, 0, 67, 5]],
    C: [[0, 0, 82, 6], [1, 3, 80, 3], [2, 0, 75, 6], [3, 3, 77, 3], [4, 0, 79, 6], [5, 3, 75, 3], [6, 0, 80, 6]],
    D: [[0, 0, 79, 3], [0, 3, 70, 3], [2, 0, 75, 3], [2, 3, 68, 3], [4, 0, 72, 5], [5, 0, 72, 3], [5, 3, 77, 3], [6, 0, 79, 5]],
  };
  const ARP = {roll: [0, 1, 2, 3, 2, 1], rock: [0, 2, 1, 3, 1, 2], slow: [0, null, 2, null, 3, null], push: [0, 2, 0, 1, 3, 1]};
  // A section: [which, who has the tune (- for nobody), octave, broken-chord pattern, light tick]
  const FORM = [['A', 'tine', 0, 'roll', 1], ['a', 'tine', 0, 'rock', 1], ['B', 'reed', 0, 'roll', 1], ['R', 'reed', -12, 'rock', 1], ['C', 'bell', 0, 'slow', 0], ['D', 'tine', 0, 'roll', 0],
    ['A', '-', 0, 'rock', 1], ['a', 'reed', -12, 'roll', 1], ['B', 'tine', 0, 'rock', 1], ['R', '-', 0, 'roll', 1], ['C', 'bell', 0, 'slow', 0], ['D', '-', 0, 'rock', 0]];
  const SONG = {
    home: {step: .33, level: 0.324, ch: CALM, form: [['A', 'tine', 0, 'slow', 0], ['B', 'reed', 0, 'slow', 0], ['R', 'tine', 0, 'roll', 0], ['C', 'bell', 0, 'slow', 0], ['D', 'tine', 0, 'slow', 0]], pad: 1.25, arp: .8, bass: .7},
    flight: {step: .255, level: 0.359, ch: CALM, form: FORM, pad: .8, arp: 1, bass: .9},
    last: {step: .225, level: 0.371, ch: TENSE, form: FORM.map(([a, b, c, p]) => [a, b, c, p === 'slow' ? 'rock' : 'push', 1]), pad: .8, arp: 1, bass: 1.1, tense: true},
  };
  const TWIN = {flight: 'last', last: 'flight'};             // same form, so one can take over from the other mid-tune
  const bars = q => q.form.length * 8, loop = m => own(SONG, m) ? bars(SONG[m]) * 6 * SONG[m].step : 0;
  const PUSH = [1, .55, .65, .8, .55, .65];                  // how hard each eighth leans
  function writeStep(q, bar, s, ev){                         // everything that begins on this eighth
    const [sec, who, oct, pat, tick] = q.form[bar >> 3], b = bar & 7, st = q.step, L = st * 6, [root, ...four] = CH[q.ch[sec].split(' ')[b]];
    const up = who === '-' ? four : four.map(x => TUNE[sec].some(z => z[0] === b && z[2] + oct === x - 1) ? x - 12 : x);      // a chord note a semitone over the tune moves down out of its way
    if (s === 0){
      ev({wet: .3}, () => up.forEach((m, i) => T({w: 'soft', two: 5 + i, f: hz(m), a: L * .35, h: L * .4, d: L * .75, g: .034 * q.pad, lp: q.tense ? 900 : 1150, am: q.tense ? [1 / st, .5] : null, p: (i - 1.5) * .3})));
      ev({wet: .04}, () => T({w: 'bass', f: hz(root < 41 ? root + 12 : root), a: .02, h: st * 1.2, d: L * .6, g: .15 * q.bass, lp: 620}));
      if (!tick && b % 4 === 0) ev({wet: .1}, () => N({at: .3 + b * .1, a: L * .5, d: L * .9, g: .035, bp: [420, 700, L * .5, 350, L * .8], q: .7, p: b ? .4 : -.4}));      // water against the hull
    }
    if (s === 3 && (tick || q.tense)) ev({}, () => T({w: 'bass', f: hz(root < 41 ? root + 24 : root + 12), a: .012, d: st * 2.4, g: .06 * q.bass, lp: 700}));
    const k = ARP[pat][s];
    if (k != null) ev({wet: .16}, () => { const f = hz(up[k]), g = .085 * q.arp * PUSH[s], d = q.tense ? .4 : .75; T({f, a: .003, d, g, p: (k - 1.5) * .28}); T({f: f * 3.98, a: .001, d: .06, g: g * .2, p: (k - 1.5) * .28}); });
    if (tick && (q.tense || s % 3 === 0 || s === 5)) ev({wet: .05}, () => { const g = (s ? s === 3 ? .022 : .013 : .03) * (q.tense ? 1.5 : 1); N({at: .1, a: .002, d: .03, g, bp: s % 3 ? 2700 : 2100, q: 1.1}); if (q.tense && s % 3 === 0) T({f: s ? 370 : 311, a: .001, d: .05, g: .05}); });
    if (who !== '-') for (const [nb, ns, m0, len] of TUNE[sec]) if (nb === b && ns === s){ const m = m0 + oct, dur = len * st;
      if (who === 'tine') ev({wet: .35}, () => tineM(m, .17, Math.max(.8, dur * 1.5)));
      else if (who === 'reed') ev({wet: .35}, () => T({w: 'reed', two: 4, f: hz(m), a: .07, h: Math.max(.02, dur - .1), d: .3, g: oct ? .085 : .062, lp: 1700, vib: [4.4, 5], p: .12}));
      else ev({wet: .6}, () => { const f = hz(m); T({f, a: .004, d: 2.6, g: .095}); T({f: f * 2.76, a: .002, d: .7, g: .014}); T({f: f * .5, a: .05, d: 1.8, g: .035}); }); }
  }
  const tineM = (m, g, d) => { const f = hz(m); T({f, a: .003, d, g}); T({f: f * 2.005, a: .003, d: d * .4, g: g * .15}); T({f: f * 5.4, a: .001, d: .045, g: g * .06}); };
  const FADE = .35;                                          // how quickly a mood comes and goes (a time constant, seconds)
  function scene(K, mood, t0, bar0, rise){
    const q = SONG[mood], c = K.c, gain = () => { const n = c.createGain(); n.gain.value = 0; return n; }, out = gain(), wet = gain(), vs = new Set(), S = {mood, vs}, total = bars(q) * 6;
    out.connect(K.mus); wet.connect(K.musWet);
    for (const g of [out.gain, wet.gain]){ g.setValueAtTime(0, t0); g.setTargetAtTime(q.level, t0, rise); }
    let i = bar0 * 6; const i0 = i, at = i => t0 + (i - i0) * q.step;
    S.fill = (now, until) => { for (; at(i) < until; i++){ const t = at(i); if (t < now) continue; const s = i % total;
      writeStep(q, Math.floor(s / 6), s % 6, (o, fn) => build(voice(K, t, {to: out, wetTo: wet, wet: o.wet, home: vs}), fn)); } };
    S.line = t => { const n = Math.max(0, Math.ceil((t - t0) / (q.step * 6) - 1e-6)); return {t: t0 + n * q.step * 6, bar: (bar0 + n) % bars(q)}; };      // the next bar line from t
    S.clear = () => { for (const v of [...vs]) free(v); for (const n of [out, wet]) try { n.disconnect(); } catch (_) {} };
    S.end = (t, tau) => { for (const g of [out.gain, wet.gain]) if (t > c.currentTime + .01) g.setTargetAtTime(0, t, tau); else glide(g, 0, c.currentTime, tau); setTimeout(() => { S.clear(); leaving.delete(S); }, (t - c.currentTime + tau * 8) * 1000 + 30); leaving.add(S); };
    return S;
  }
  const leaving = new Set();                                 // scenes on their way out

  // ---------- the live side ----------
  const TICK = 180, AHEAD = 1, MAXV = 12, SAME = 3;          // music is written this far ahead (s), from a coarse timer (ms); most effects at once, and of one kind
  let ctx = null, K = null, held = false, mood = null, fxOn = true, musOn = true, live = null, timer = 0, tried = 0, stuckAt = 0, stuckCt = -1, ready = false;
  const fxv = new Set(), lastAt = {}, mark = {};             // mark: the section each mood comes back in at
  const hidden = () => !!(DOC && DOC.hidden);
  const session = t => { try { if (W.navigator && navigator.audioSession) navigator.audioSession.type = t; } catch (_) {} };
  const safe = f => (...a) => { try { return f(...a); } catch (_) { V = null; } };

  function write(){ if (live && ctx.state === 'running') live.fill(ctx.currentTime, ctx.currentTime + AHEAD); }
  function leave(){ mark[live.mood] = (Math.floor(live.line(ctx.currentTime).bar / 8) + 1) * 8 % bars(SONG[live.mood]); live = null; }
  function band(sharp){                                      // start, change or end the music to match the mood and the switches
    const want = musOn && !K.off ? mood : null, now = ctx.currentTime; if ((live ? live.mood : null) === want) return stopClock();
    let at = now + (live ? .4 : .04), bar = null;
    if (live){
      const old = live, L = old.line(now + .08), twin = TWIN[old.mood] === want; leave();
      if (twin){ at = L.t; bar = L.bar; old.fill(now, at); } // play on to the bar line, then hand over in step
      old.end(twin ? at : now, sharp ? .004 : FADE);
    }
    if (sharp) for (const s of [...leaving]) s.end(now, .004);
    if (want){ live = scene(K, want, at, bar == null ? mark[want] || 0 : bar, bar == null ? .5 : .12); write(); }
    stopClock();
  }
  function stopClock(){ if (live && !timer) timer = setInterval(safe(write), TICK); if (!live && timer){ clearInterval(timer); timer = 0; } }
  function sync(){                                           // run or suspend, whichever is called for now
    if (!ctx) return;
    const g = K.master.gain, t = ctx.currentTime;
    if (!held && !hidden() && (fxOn || musOn)){
      if (K.off){ K.off = false; g.cancelScheduledValues(0); g.setValueAtTime(0, t); g.linearRampToValueAtTime(1, t + .05); }
      if (ctx.state !== 'running'){ tried = ms(); quiet(ctx.resume()); }
      band();
    } else if (!K.off){
      K.off = true; g.cancelScheduledValues(0); g.setValueAtTime(0, t);
      const old = live; if (old){ leave(); old.clear(); } for (const s of [...leaving]) s.clear(); leaving.clear();
      for (const v of [...fxv]) free(v);
      stopClock(); quiet(ctx.suspend());
    }
  }
  function unlock(){
    if (held || hidden() || !(W.AudioContext || W.webkitAudioContext)) return;
    if (!ctx || ctx.state === 'closed'){
      session('ambient');                                    // mixes with the player's own music and obeys the silent switch
      ctx = new (W.AudioContext || W.webkitAudioContext)(); K = kit(ctx); live = null; fxv.clear(); leaving.clear();
      const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start(0);      // older iPhones want a sound inside the tap
      ctx.onstatechange = safe(() => {                       // a quick hold and release can finish out of order
        if (ctx.state === 'running') K.off ? quiet(ctx.suspend()) : write(); else if (!K.off && ctx.state !== 'closed') quiet(ctx.resume()); });
    }
    const now = ms(), ct = ctx.currentTime;                  // after a phone call an iPhone can say "running" with its clock stopped
    if (ctx.state === 'running' && ct === stuckCt && now - stuckAt > 700 && !K.off) quiet(ctx.suspend().then(() => K.off ? 0 : ctx.resume()));
    if (ct !== stuckCt){ stuckCt = ct; stuckAt = now; }
    sync();
  }
  const effect = (K, name, t, v, n, home) => build(voice(K, t, {name, home, gain: LV[name][0] * v, wet: LV[name][1]}), FX[name], n);
  function play(name, o){
    if (!ctx || K.off || !fxOn || !own(FX, name)) return;
    if (ctx.state !== 'running' && ms() - tried > 600) return;                 // it wouldn't sound soon: drop it
    o = o || {}; const t = ctx.currentTime + .004; if (t - (own(lastAt, name) ? lastAt[name] : -9) < .03) return; lastAt[name] = t;
    const same = [...fxv].filter(v => v.name === name); if (same.length >= SAME) cutoff(same[0]);
    if (fxv.size >= MAXV){ const a = [...fxv]; cutoff(a.find(v => !BIG[v.name]) || a[0]); }
    effect(K, name, t, num(o.v, 1, 0, 1), Math.floor(num(o.n, 0, 0, 6)), fxv);
    if (BIG[name]) for (const g of [K.mus.gain, K.musWet.gain]){ glide(g, .3, t, .06); g.setTargetAtTime(1, t + BIG[name], .7); }
  }
  function dry(){ const g = K.ret.gain, t = ctx.currentTime; glide(g, 0, t, .004); g.setTargetAtTime(1, t + 1.6, .25); }      // the echo of what was just switched off goes too
  function hold(v){ v = !!v; if (v === held) return; held = v; if (!v) session('ambient'); sync(); }
  function on(v){ fxOn = !!v; if (ctx && !fxOn && fxv.size){ for (const x of [...fxv]) cutoff(x); dry(); for (const g of [K.mus.gain, K.musWet.gain]) glide(g, 1, ctx.currentTime, .2); } sync(); }
  function musicOn(v){ musOn = !!v; if (ctx && !K.off && !musOn && (live || leaving.size)){ band(true); dry(); } sync(); }
  function music(m){ m = m || null; if (m && !own(SONG, m)) return; mood = m; if (ctx && !K.off) band(); }
  function init(){
    if (ready || !DOC) return; ready = true; const go = safe(unlock), look = safe(sync), P = {capture: true, passive: true};
    for (const e of ['pointerup', 'touchend', 'click', 'keydown']) DOC.addEventListener(e, go, P);
    DOC.addEventListener('visibilitychange', look); W.addEventListener('pagehide', look); W.addEventListener('pageshow', look);
  }
  function render(name, seconds, o){
    const OC = W.OfflineAudioContext || W.webkitOfflineAudioContext, r = 44100, n = Math.ceil(num(seconds, 2, .05, 600) * r), lead = .3, z = Math.round(lead * r), end = lead + n / r; o = o || {};      // the limiter needs a moment to settle
    const blank = () => { const a = new Float32Array(n); a.peak = 0; return a; };
    try {
      const c = new OC(2, n + z, r), k = kit(c, o.raw), list = [];
      for (const p of String(name).split('+')){ const m = p.split(':');
        if (m[0] === 'music'){ if (own(SONG, m[1])) list.push(scene(k, m[1], lead + .25 / r, 0, .05)); }
        else if (own(FX, p)) effect(k, p, lead, num(o.v, 1, 0, 1), Math.floor(num(o.n, 0, 0, 6))); }
      const fill = t => { for (const s of list) s.fill(0, Math.min(end, t + 6)); };
      fill(0); if (list.length && c.suspend) for (let t = 4; t < end; t += 4) quiet(c.suspend(t).then(() => { try { fill(t); } finally { c.resume(); } })); else fill(end);      // a few seconds at a time
      return c.startRendering().then(b => { const L = b.getChannelData(0), R = b.getChannelData(1), a = new Float32Array(n); let pk = 0;
        for (let i = 0; i < n; i++){ const x = L[i + z], y = R[i + z]; a[i] = (x + y) / 2; pk = Math.max(pk, Math.abs(x), Math.abs(y)); } a.peak = pk; return a; }, blank);
    } catch (_) { V = null; return Promise.resolve(blank()); }
  }
  const count = s => { let n = 0; for (const v of s) n += v.n.length; return n; };
  const stats = () => { const all = [...leaving, ...(live ? [live] : [])]; return {state: ctx ? ctx.state : 'none', held, mood, playing: live ? live.mood : null, fx: fxv.size, music: all.reduce((n, s) => n + s.vs.size, 0), nodes: count(fxv) + all.reduce((n, s) => n + count(s.vs), 0)}; };
  return {names, moods: Object.keys(SONG), loop, init: safe(init), unlock: safe(unlock), play: safe(play), music: safe(music), on: safe(on), musicOn: safe(musicOn), hold: safe(hold), render, stats};
})();
