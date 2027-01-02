// ===== WORLD: the 3D scene. Pictures only: it knows no rules, and the page works without it. =====
// A flying boat comes up a channel of six reaches to the lagoon. Everything is built once at init and then only moved,
// lit or hidden, so memory stays flat. R holds the numbers being drawn, D the state asked for; sync() sets D and R follows.
// Along the channel is -z (away from the viewer), port is -x (screen left), up is y. Reach r lies at ZS[r].
// No render targets: water is drawn over a mirrored copy of the scene, and every lamp is one of a few hundred instanced glows.
const WORLD = (() => {
  let T = null;
  const ZS = [0, -6.6, -14.2, -23.2, -34, -47.4], U = 1.06, REEFX = 4.5, HZ = 31;    // U: one step of drift; HZ: where the home jetty is
  const SIGC = {l: '#58b4ff', m: '#fff0b8', h: '#ff86d2'};                            // the three signals: round and low, square and middle, pointed and high
  const COL = {helm: '#f2b04a', spark: '#6fd6c0', good: '#7be0c0', bad: '#ff7a66', lamp: '#ffb765'};
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const ease = {io: t => .5 - Math.cos(Math.PI * t) / 2, out: t => 1 - Math.pow(1 - t, 3), in: t => t * t, lin: t => t, back: t => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2)};
  const zAt = r => { if (r <= 0) return -r * 6; const i = Math.floor(r); return i >= 5 ? ZS[5] - (r - 5) * 9 : lerp(ZS[i], ZS[i + 1], r - i); };
  const num = (v, d = 0) => Number.isFinite(+v) ? +v : d;

  let gl = null, canvas = null, scene, cam, W = 393, H = 852, dpr = 1, ready = false, lost = false, paused = false, still = false;
  let level = 'auto', q = 2, raf = 0, last = 0, time = 0, busyUntil = 0, onMove = null, area = null;
  let clock = null; const now = () => clock == null ? performance.now() : clock, live = () => ready && !lost && !paused && !document.hidden;

  // ---------- state ----------
  const blank = () => ({tier: 1, pos: 0, end: 5, boats: ['', '', '', '', '', ''], drift: 0, bell: 0, bells: 6, look: 3, floats: 0, straps: 0, strapsMax: 4, tw: [], over: null});
  let D = blank(), fresh = {}, how = null, ok = false;
  const R = {r: 0, dx: 0, night: .1, dim: 0, fog: 0, look: 3, over: 0, out: 0, dol: 0, hm: 1, gusty: 0, hold: 0,          // held values: always end where D says
    fl0: 0, fl1: 0, fl2: 0, fl3: 0, st0: 0, st1: 0, st2: 0, st3: 0, st4: 0,
    bank: 0, hop: 0, nose: 0, surge: 0, gust: 0, okay: 0, flash: 0, pulse: 0, pop: 0, spinA: 0, spinB: 0, beam: 0};     // passing values: always end at 0
  const PASSING = ['bank', 'hop', 'nose', 'surge', 'gust', 'okay', 'flash', 'pulse', 'pop', 'spinA', 'spinB', 'beam'];
  const count = v => Array.isArray(v) ? v.length : num(v);
  const nightOf = d => clamp([.42, .06, .4, .72, .96][clamp(num(d.tier), 0, 4)] + .16 * d.bell / Math.max(1, d.bells), 0, 1);

  // ---------- tweens: one per value, so a new target always replaces the old one ----------
  const tw = new Map(); let plays = [], seq = 0;
  function to(key, v, ms, e = ease.io, delay = 0, from){
    if (from != null) R[key] = from;
    if (still || ms <= 0 || !live()) { tw.delete(key); R[key] = v; return; } if (from == null) { const w = tw.get(key); if (w ? w.b === v && w.amp == null : R[key] === v) return; }
    tw.set(key, {t0: now() + delay, ms, a: R[key], b: v, e}); wake(ms + delay + 300);
  }
  function wave(key, amp, ms, delay = 0, f = k => Math.sin(Math.PI * k)){            // out and back to 0
    if (still || !live()) { tw.delete(key); R[key] = 0; return; }
    tw.set(key, {t0: now() + delay, ms, a: 0, b: 0, e: f, amp}); wake(ms + delay + 300);
  }
  function run(ms, f, done, delay = 0){ const k = 'x' + (++seq); if (still || !live()) { done && done(); return; } tw.set(k, {t0: now() + delay, ms, f, done}); wake(ms + delay + 300); }
  function tick(t){
    for (const [k, w] of [...tw]) { if (tw.get(k) !== w) continue; const x = (t - w.t0) / w.ms; if (x < 0) continue; const c = Math.min(1, x);
      if (w.f) w.f(c); else R[k] = w.amp != null ? (c >= 1 ? 0 : w.amp * w.e(c)) : lerp(w.a, w.b, w.e(c));
      if (c >= 1) { tw.delete(k); if (w.done) w.done(); } }
  }
  function settle(all = true){                                                        // finish everything now (all = false lets a change of view go on)
    for (const [k, w] of [...tw]) { if (k === 'hm' && !all) continue; tw.delete(k); if (w.f) w.f(1); else R[k] = w.amp != null ? 0 : w.b; if (w.done) w.done(); }
    PASSING.forEach(k => { R[k] = 0; }); release();
  }
  const release = () => { const p = plays; plays = []; p.forEach(f => f()); };
  // To spare the battery: what the players do and the view always move at full speed, but water, wind and the bobbing boats alone are drawn 30 times a second, 20 when nobody has touched
  // the screen for a moment and 15 after 20 seconds (PACE: ms without a touch or a change, ms between pictures), 10 behind a menu. After NAPAT the picture rests. Any touch, key or change
  // wakes it. In between the page sleeps on a timer. nap: that timer, or -1 at rest, where nothing runs at all; due: it has run out
  const PACE = [[20000, 66], [4000, 50], [0, 33]], NAPAT = 60000; let lively = 0, nap = 0, due = false, drawnAt = 0, covered = () => false;
  const unnap = () => { if (nap) { clearTimeout(nap); nap = 0; raf = requestAnimationFrame(frame); } }, touched = () => { const far = now() - lively > PACE[1][0]; lively = now(); if (far) unnap(); };
  const wake = ms => { busyUntil = Math.max(busyUntil, now() + ms); lively = now(); unnap(); }, acting = () => now() < busyUntil || tw.size > 0;
  const every = () => { const calm = now() - lively, c = covered(); return still || calm > (c ? NAPAT / 6 : NAPAT) ? 0 : c ? 100 : PACE.find(p => calm >= p[0] || !p[0])[1]; };      // 0: rest
  function wait(ms){                                                                  // settles by the clock too, so a stopped picture never holds the page up
    if (!live()) return Promise.resolve(); if (still) ms = Math.min(ms, 220);
    return new Promise(res => { let id = 0; const f = () => { clearTimeout(id); plays = plays.filter(x => x !== f); res(); }; id = setTimeout(f, ms); plays.push(f); });
  }

  // ---------- where the camera stands. Plain numbers, so reachAt works with no picture at all ----------
  // The page's panel: along the bottom in portrait, at the bottom right (44%, at most 540 px) in landscape from 700 px up. What it leaves free:
  const region = () => { if (area) return area;
    if (W >= 700 && W > H) { const top = clamp(H * .08, 44, 66); return {x: 0, y: top, w: Math.max(200, W - Math.min(540, W * .44) - 28), h: Math.max(120, H - 62 - top)}; }
    const top = clamp(H * .085, 50, 100); return {x: 0, y: top, w: W, h: Math.max(120, Math.min(H * .535, H - 360) - top)}; };
  const RAD = Math.PI / 180; let pan = 0;                                              // pan: the view leans towards a boat that came down at the side
  const unit = (c, x, y, z) => { x -= c.x; y -= c.y; z -= c.z; const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), X = x * cy - z * sy, Z = x * sy + z * cy, cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), Y = y * cp + Z * sp, d = -(-y * sp + Z * cp); return [X / Math.max(.01, d), -Y / Math.max(.01, d), d]; };
  const project = (c, x, y, z) => { const u = unit(c, x, y, z); return {x: c.cx + u[0] * c.f, y: c.cy + u[1] * c.f, s: c.f / Math.max(.01, u[2]), d: u[2]}; };
  function boardPose(r, dol = 0){
    const A = region(), c = {x: 0, y: lerp(10.2, 5.8, dol), z: lerp(18, 14, dol), yaw: 0, pitch: lerp(-18, -12, dol) * RAD};
    const b = [unit(c, 5.05, 0, 1.4)[0], unit(c, 0, 0, dol > .5 ? 2 : 2.75)[1]], t = unit(c, 0, 1.5, dol > .5 ? -26 : ZS[5] - 4), bw = b[0] * 2, bh = b[1] - t[1]; c.f = Math.min(A.w / bw, A.h / bh, 3000);
    const spare = A.h - bh * c.f; c.cx = A.x + A.w / 2; c.cy = A.y + A.h - spare * .3 - b[1] * c.f; c.z += zAt(r); c.x = dol * pan; return c;
  }
  function homePose(){                                                                // the title view: low over the water, the boat side on, sky above for the title
    const c = {x: 0, y: 2.75, z: HZ + 12.5, yaw: 0, pitch: -3 * RAD}, top = 166, bot = W > H ? H * .475 : H * (H < 700 ? .43 : .452);      // between the title and the first button
    c.f = Math.min(W * 1.78, Math.max(80, bot - top) / 2.75 * 12.6); c.cx = W / 2; c.cy = bot - unit(c, 0, -.2, HZ + .4)[1] * c.f; return c;
  }
  const mix2 = (a, b, k) => { if (k <= 0) return a; if (k >= 1) return b; const o = {}; for (const i in a) o[i] = lerp(a[i], b[i], k); return o; };
  const pose = (r = R.r, dol = R.dol, hm = R.hm) => { if (X.view) return X.view.cam; const h = ease.io(clamp(hm)); return mix2(boardPose(r, dol), homePose(), h); };
  function reachAt(r, moving){                                                        // the middle of the water in reach r, in page pixels, where the view settles (or right now, with moving = true)
    measure(); const c = moving ? pose() : boardPose(D.pos), p = project(c, 0, 0, zAt(num(r))), b = canvas && canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : {left: 0, top: 0};
    return {x: p.x + b.left, y: p.y + b.top, s: p.s, half: REEFX * p.s, on: p.d > 1 && p.y < H && (moving ? R.hm < .5 : true)};
  }

  // ---------- building: small shapes painted per vertex and joined into one mesh ----------
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, rr = (a, b) => a + rnd() * (b - a);
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b); };
  const col = (h, k = 1) => new T.Color(h).multiplyScalar(k);
  function loft(nu, nv, f){                                                           // a skin over a grid of points
    const p = [], ix = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) p.push(...f(i / nu, j / nv));
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
  }
  const G = {                                                                         // unit shapes, only read from
    ball: (a = 14, b = 10) => new T.SphereGeometry(1, a, b), ico: (d = 1) => new T.IcosahedronGeometry(1, d), box: () => new T.BoxGeometry(1, 1, 1),
    cyl: (a = 1, b = 1, n = 8) => new T.CylinderGeometry(a, b, 1, n), cone: (n = 8) => new T.ConeGeometry(1, 1, n), tor: (r = .1, n = 20) => new T.TorusGeometry(1, r, 6, n)
  };
  function kit(){
    const P = [], N = [], C = [], E = [], L = [], F = [], m = new T.Matrix4(), nm = new T.Matrix3(), qt = new T.Quaternion(), v = new T.Vector3(), n = new T.Vector3(), eu = new T.Euler();
    const K = {
      add(g, o = {}){                                                                 // p place, r turn, s size, c colour (or a function), e own light, l reach its light belongs to (-1 none), lamp: seen through fog
        const s = o.s == null ? [1, 1, 1] : Array.isArray(o.s) ? o.s : [o.s, o.s, o.s], p = o.p || [0, 0, 0], r = o.r || [0, 0, 0];
        if (o.d) { const a = g.attributes.position; for (let i = 0; i < a.count; i++) { const w = o.d(a.getX(i), a.getY(i), a.getZ(i)); a.setXYZ(i, w[0], w[1], w[2]); } g.computeVertexNormals(); }
        if (g.index) g = g.toNonIndexed(); if (o.flat) { g.deleteAttribute('normal'); g.computeVertexNormals(); }
        m.compose(v.set(...p), o.q || qt.setFromEuler(eu.set(...r)), new T.Vector3(...s)); if (o.m) m.premultiply(o.m); nm.getNormalMatrix(m);
        const a = g.attributes.position, b = g.attributes.normal, fc = typeof o.c === 'function', fe = typeof o.e === 'function', c0 = fc ? null : col(o.c || '#888'), e0 = o.e && !fe ? o.e : null;
        for (let i = 0; i < a.count; i++) {
          const lx = a.getX(i), ly = a.getY(i), lz = a.getZ(i); v.set(lx, ly, lz).applyMatrix4(m); n.set(b.getX(i), b.getY(i), b.getZ(i)).applyMatrix3(nm).normalize();
          const c = fc ? o.c(v.x, v.y, v.z, n, lx, ly, lz) : c0, e = fe ? o.e(v.x, v.y, v.z, n, lx, ly, lz) : e0;
          P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z); C.push(c.r, c.g, c.b); E.push(e ? e.r : 0, e ? e.g : 0, e ? e.b : 0); L.push(o.l == null ? -1 : o.l); F.push(o.lamp ? 1 : 0);
        } return K;
      },
      rod(a, b, r, c, o = {}){ const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length(); return K.add(G.cyl(o.r2 == null ? 1 : o.r2, 1, o.n || 6), Object.assign({}, o, {p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q: new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()), s: [r, len, r], c})); },
      bake(lights){                                                                   // paint each lamp's light onto what stands near it, so lamps cost nothing to draw
        for (const Q of lights) { const c = col(Q.c, Q.k == null ? 1 : Q.k), R2 = Q.r * Q.r; for (let i = 0; i < P.length; i += 3) { const j = i / 3; if (F[j]) continue; const x = Q.p[0] - P[i], y = Q.p[1] - P[i + 1], z = Q.p[2] - P[i + 2], d2 = x * x + y * y + z * z; if (d2 > R2) continue;
          const d = Math.sqrt(d2) + 1e-4, nl = clamp((N[i] * x + N[i + 1] * y + N[i + 2] * z) / d * .75 + .25), k = nl * Math.pow(1 - d2 / R2, 2) / (1 + d2 * 1.6 / (Q.r * .5)); if (k <= 0) continue;
          E[i] += c.r * k * (C[i] * 1.6 + .04); E[i + 1] += c.g * k * (C[i + 1] * 1.6 + .04); E[i + 2] += c.b * k * (C[i + 2] * 1.6 + .04); if (Q.l != null && L[j] < 0) L[j] = Q.l; } } return K;
      },
      build(){ const g = new T.BufferGeometry(), f = (k, a, n) => g.setAttribute(k, new T.Float32BufferAttribute(a, n)); f('position', P, 3); f('normal', N, 3); f('color', C, 3); f('glow', E, 3); f('lamp', L.map((l, i) => [l, F[i]]).flat(), 2); return g; }
    }; return K;
  }

  // ---------- shared shader values ----------
  const uni = {}, X = {};
  function makeUniforms(){
    const V = (k, v) => { uni[k] = {value: v}; };
    V('uT', 0); V('uFogC', new T.Color()); V('uFogD', .01); V('uUp', new T.Color()); V('uDn', new T.Color()); V('uSunC', new T.Color()); V('uSunD', new T.Vector3(-.35, .45, -.82).normalize()); V('uRim', new T.Color());
    V('uReach', 0); V('uOut', 0); V('uPz', 0); V('uPulse', new T.Vector2(99, 0)); V('uLan', new T.Vector4(0, 0, 0, 1)); V('uLanC', new T.Color());
    V('uZen', new T.Color()); V('uMid', new T.Color()); V('uHor', new T.Color()); V('uDeep', new T.Color()); V('uNight', 0); V('uDim', 0); V('uN', noiseTex());
    V('uCam', new T.Vector3()); V('uHull', new T.Vector4()); V('uBeam', new T.Vector4()); V('uRings', [new T.Vector4(0, 0, 0, 0), new T.Vector4(0, 0, 0, 0)]); V('uZs', ZS.slice()); V('uDx', 0); V('uDrift', 0); V('uOkay', 0); V('uWind', new T.Vector2(0, 0)); V('uGust', 0); V('uWash', 0); V('uHm', 0);
  }
  function noiseTex(){
    const n = 128, a = new Uint8Array(n * n * 4), f = (x, y, p, s) => { const w = (i, j) => hash(((i % p) + p) % p + s, ((j % p) + p) % p + s * 1.7), u = x * p, v = y * p, i = Math.floor(u), j = Math.floor(v), e = u - i, g = v - j, A = e * e * (3 - 2 * e), B = g * g * (3 - 2 * g); return lerp(lerp(w(i, j), w(i + 1, j), A), lerp(w(i, j + 1), w(i + 1, j + 1), A), B); };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n, i = (y * n + x) * 4;
      a[i] = 255 * (f(u, v, 5, 3) * .55 + f(u, v, 11, 9) * .3 + f(u, v, 23, 14) * .15); a[i + 1] = 255 * (f(u, v, 7, 21) * .5 + f(u, v, 15, 27) * .32 + f(u, v, 31, 33) * .18); a[i + 2] = 255 * (f(u, v, 13, 41) * .6 + f(u, v, 29, 45) * .4); a[i + 3] = 255 * hash(x, y); }
    const t = new T.DataTexture(a, n, n, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  const HEAD = `uniform float uT, uFogD, uReach, uOut, uPz, uNight, uDim, uHm; uniform vec3 uFogC, uCam; uniform vec2 uPulse;
    float sq(float x){ return x * x; }
    float litAt(float l, float z){ if (l < -.5) return 1.; float on = l > 40. ? 1. : mix(.34, 1., step(uReach - .5, l) ); on = mix(on, 1., uHm);
      on *= 1. + uPulse.y * exp(-sq((z - uPulse.x) / 5.)); return on * (1. - smoothstep(0., 1., uOut * 2.4 - abs(z - uPz) / 42.)); }
    float fogAt(float d){ return 1. - exp(-uFogD * uFogD * d * d); }
    float hsh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n`;
  const shared = (...k) => { const o = {}; ['uT', 'uFogD', 'uFogC', 'uReach', 'uOut', 'uPz', 'uNight', 'uDim', 'uHm', 'uCam', 'uPulse', ...k].forEach(i => { o[i] = uni[i]; }); return o; };
  const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

  // paint: soft light from the sky, one low sun or moon, a rim, the baked lamp light, and the nose lantern passing by
  function paintMat(mirror, own){
    const m = new T.ShaderMaterial({side: T.DoubleSide, uniforms: Object.assign(shared('uUp', 'uDn', 'uSunC', 'uSunD', 'uRim', 'uLan', 'uLanC'), {uGlow: {value: 1}, uOwn: {value: own ? 1 : 0}}),
      vertexShader: HEAD + `attribute vec3 color, glow; attribute vec2 lamp; varying vec3 vC, vG, vN, vW; varying float vF, vL;
        #ifdef TINTED
        attribute vec3 tint;
        #endif
        void main(){ vec4 p = vec4(position, 1.); vec3 n = normal; vec3 tn = vec3(1.);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
        #ifdef TINTED
          tn = tint;
        #endif
          vec4 w = modelMatrix * p; vN = mat3(modelMatrix) * n; vC = color; vF = lamp.y;
          vG = glow * tn * litAt(lamp.x, w.z); ${mirror ? 'w.x += sin(w.y * 7. + uT * 2.1 + w.z * 3.) * .045 * min(1., -w.y * 2. + .2); w.y *= 1. + .05 * sin(w.x * 3. + uT * 1.7);' : ''}
          vW = w.xyz; vec4 v = viewMatrix * w; vL = -v.z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: HEAD + `uniform vec3 uUp, uDn, uSunC, uSunD, uRim, uLanC; uniform vec4 uLan; uniform float uGlow, uOwn; varying vec3 vC, vG, vN, vW; varying float vF, vL;
        void main(){ if (vW.y ${mirror ? '> .0' : '< -.005'}) discard; vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; ${mirror ? 'n.y = -n.y;' : ''} vec3 v = normalize(uCam - vW);
          vec3 li = mix(uDn, uUp, n.y * .5 + .5) + uSunC * pow(max(0., dot(n, uSunD) * .8 + .2), 1.4);
          vec3 c = vC * li * (1. - .8 * vF); vec3 tl = uLan.xyz - vW; float d2 = dot(tl, tl); if (uOwn < .5) c += (vC + .03) * uLanC * max(0., dot(n, tl) / sqrt(d2 + .01) * .7 + .3) * uLan.w / (1. + d2 * .35);
          c += uRim * pow(1. - abs(dot(n, v)), 3.) * (.35 + .65 * max(0., n.y)) * (1. - vF); c += vG * uGlow;
          c = mix(c, uFogC, fogAt(vL) * mix(1., .28, vF)); ${mirror ? 'c *= .82 * mix(1., .35, smoothstep(0., -3.4, vW.y));' : ''}
          gl_FragColor = vec4(c, 1.);${END} }`});
    return m;
  }

  // sky above the horizon and its reflection below it, on one full-screen triangle
  function makeSky(){
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const m = new T.Mesh(g, new T.ShaderMaterial({depthTest: false, depthWrite: false, uniforms: Object.assign(shared('uZen', 'uMid', 'uHor', 'uN'), {uInv: {value: new T.Matrix4()}, uRot: {value: new T.Matrix4()}}),
      vertexShader: 'uniform mat4 uInv, uRot; varying vec3 vD; void main(){ vec4 p = uInv * vec4(position.xy, 1., 1.); vD = (uRot * vec4(p.xyz / p.w, 0.)).xyz; gl_Position = vec4(position.xy, 1., 1.); }',
      fragmentShader: HEAD + `uniform vec3 uZen, uMid, uHor; uniform sampler2D uN; varying vec3 vD;
        void main(){ vec3 d = normalize(vD); float up = abs(d.y), s = sign(d.y); vec2 a = vec2(d.x / -d.z, up / max(.1, -d.z));
          vec3 c = mix(uHor, uMid, smoothstep(.0, .17, up)); c = mix(c, uZen, smoothstep(.1, .52, up));
          c = mix(c, uFogC, .85 * exp(-up * 26.) * (s > 0. ? .55 : 1.)); c += uHor * .55 * exp(-up * 15.) * exp(-sq(a.x + .28) * 5.) * (1. - uNight * .75);
          float cl = texture2D(uN, vec2(a.x * .32 + uT * .0012, a.y * 1.5 + .13)).r * .62 + texture2D(uN, vec2(a.x * .9 - uT * .0009, a.y * 3.9)).g * .38;
          float cm = smoothstep(.5, .74, cl) * smoothstep(.015, .12, up) * (1. - smoothstep(.3, .75, up)); c = mix(c, mix(uHor * .92 + .03, uZen * 1.7, clamp(up * 3.6 + uNight * .35, 0., 1.)), cm * mix(.55, .4, uNight));
          if (s > 0.) { vec2 g = a * 62., ce = floor(g); float h = hsh(ce); vec2 o = vec2(hsh(ce + 3.), hsh(ce + 7.)) * .6 + .2; float st = smoothstep(.11, .0, length(g - ce - o)) * step(.88, h);
            c += vec3(.85, .9, 1.) * st * (.35 + .65 * sin(uT * (1. + h) * 1.3 + h * 80.) * .5 + .3) * smoothstep(.06, .3, up) * smoothstep(.12, .6, uNight) * (1. - cm);
            vec2 mo = a - vec2(.165, mix(.17, .112, uHm)); float r = length(mo), bite = length(mo - vec2(.0115, .0065)); float disc = smoothstep(.028, .0262, r) * mix(1., smoothstep(.0215, .025, bite), .84);
            c += mix(vec3(1., .86, .68), vec3(.86, .92, 1.), uNight) * (disc * 1.15 + .2 * exp(-r * 15.) + .3 * exp(-r * 48.)) * (1. - uDim * .85) * (1. - cm * .55); }
          else c *= mix(vec3(.52, .5, .62), vec3(.5, .56, .66), uNight);
          c = mix(c, uFogC, clamp(uFogD * 30. - .3, 0., .92) * exp(-up * 5.)); c += (hsh(gl_FragCoord.xy) - .5) * .008; gl_FragColor = vec4(max(c, 0.), 1.);${END} }`})); 
    m.frustumCulled = false; m.renderOrder = -30; scene.add(m); X.sky = m;
  }

  // water: drawn over the mirrored scene, thick where ripples turn away and thin where they don't
  function makeWater(){
    const g = new T.PlaneGeometry(240, 240, 1, 1).rotateX(-Math.PI / 2);
    const m = new T.Mesh(g, new T.ShaderMaterial({depthWrite: false, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,      // the canvas keeps its own alpha at 1, or the page shows through the water
      uniforms: Object.assign(shared('uDeep', 'uHor', 'uMid', 'uN', 'uHull', 'uBeam', 'uRings', 'uZs', 'uLan', 'uLanC', 'uDrift', 'uWash', 'uGust')),
      vertexShader: 'varying vec3 vW; varying float vL; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vec4 v = viewMatrix * w; vL = -v.z; gl_Position = projectionMatrix * v; }',
      fragmentShader: HEAD + `uniform vec3 uDeep, uHor, uMid, uLanC; uniform sampler2D uN; uniform vec4 uHull, uBeam, uLan; uniform vec4 uRings[2]; uniform float uZs[6]; uniform float uDrift, uWash, uGust; varying vec3 vW; varying float vL;
        void main(){ vec2 p = vW.xz; float t = uT; vec3 V = normalize(uCam - vW);
          vec4 a = texture2D(uN, p * vec2(.043, .085) + vec2(t * .006, t * .011)), b = texture2D(uN, p * vec2(.12, .26) + vec2(-t * .012, t * .017)), c = texture2D(uN, p * vec2(.33, .74) + vec2(t * .021, -t * .015));
          float h = a.r * .42 + b.g * .36 + c.b * .22; float crest = smoothstep(.535, .565, h) - smoothstep(.565, .625, h), swell = smoothstep(.38, .66, h);
          float fr = pow(1. - max(0., V.y), 3.); vec3 col = mix(uDeep, mix(uMid, uHor, .45) * .5, fr * .55 + swell * .1); float al = mix(.6, .84, swell);
          col += mix(uMid, uHor, .6) * crest * (.16 + .25 * fr) * exp(-vL * .012);
          // reef shallows down both sides, paler where the sea breaks
          float ax = abs(p.x), ch = smoothstep(16., 8., p.y) * smoothstep(${(ZS[5] + 3).toFixed(1)}, ${(ZS[5] + 9).toFixed(1)}, p.y), rf = smoothstep(3.9, 5., ax + (b.r - .5) * .9) * smoothstep(9., 5.6, ax) * ch;
          float side = smoothstep(.2, 3.2, uDrift * sign(p.x)); vec3 sh = mix(vec3(.10, .20, .23), vec3(.36, .13, .12), .35 + .5 * side); col = mix(col, sh * mix(1.1, .72, uNight), rf * .62);
          float fo = smoothstep(.55, .62, b.r * .45 + c.g * .55 + .035 * sin(t * .9 + p.y)) * rf; col += mix(vec3(.62, .5, .5), vec3(.95, .55, .47), side) * fo * mix(.42, .3, uNight) * (1. + side * .7); al = mix(al, .93, rf * .6);
          // a thread of light across the water at every reach
          float gt = 0.; for (int i = 1; i < 6; i++) { float dz = (p.y - uZs[i]) / (.05 + vL * .0022); if (i < 5) gt += exp(-dz * dz) * litAt(float(i), uZs[i]); } gt *= smoothstep(4.6, 3.6, ax) * (.45 + .55 * smoothstep(.42, .6, c.r)); col += vec3(1., .62, .28) * gt * .5;
          // the lagoon glows
          vec2 lg = (p - vec2(0., uZs[5])) / vec2(6.6, 5.4); float ld = dot(lg, lg), on = litAt(5., uZs[5]); col += vec3(1., .52, .2) * exp(-ld * 1.5) * (.17 + .13 * crest) * on;
          // how far the signal lamp reaches
          float bz = (uBeam.y - p.y) / max(.01, uBeam.y - uBeam.z), bw = .5 + bz * 2.9; float bm = smoothstep(bw, bw * .35, abs(p.x - uBeam.x * (1. - bz * .7))) * smoothstep(0., .08, bz) * smoothstep(1.03, .96, bz); col += vec3(1., .74, .42) * bm * (.03 + .035 * swell + .11 * smoothstep(.07, .0, abs(bz - .985))) * uBeam.w;
          // the nose lantern and the wash under the boat
          vec2 lq = p - uLan.xz; float l2 = dot(lq, lq); col += uLanC * uLan.w * (.028 + .06 * crest) * exp(-l2 * .22) * 1.6;
          vec2 hq = p - uHull.xy; float cy = cos(uHull.w), sy = sin(uHull.w); hq = vec2(hq.x * cy - hq.y * sy, hq.x * sy + hq.y * cy); float hd = length(hq / vec2(.95, 2.15));
          col *= 1. - .5 * exp(-hd * hd * 1.1) * (1. - uHull.z * .3); col += vec3(.55, .62, .7) * uHull.z * (smoothstep(.16, .0, abs(hd - 1.02 - (c.r - .5) * .35)) * .5 + smoothstep(.6, .72, c.g + .12) * smoothstep(2.2, .9, hd) * .25);
          if (uWash > .001) { float bk = hq.y - .5, vv = abs(abs(hq.x) - .55 - bk * .16); col += vec3(.5, .56, .66) * uWash * smoothstep(.0, .8, bk) * exp(-bk * .22) * smoothstep(.5 + bk * .05, .0, vv) * (.25 + .75 * smoothstep(.45, .62, c.g)); }
          for (int i = 0; i < 2; i++) { vec4 r = uRings[i]; if (r.w > .001) { float d = length((p - r.xy)); col += vec3(.72, .84, .86) * r.w * (smoothstep(.34, .0, abs(d - r.z)) + .45 * smoothstep(.26, .0, abs(d - r.z * .66))) * .5; } }
          col += vec3(.7, .76, .85) * uGust * .35 * smoothstep(.55, .66, texture2D(uN, p * vec2(.05, .4) + vec2(-t * .25, 0.)).g);
          float f = fogAt(vL); col = mix(col, uFogC, f); al = mix(al, 1., f * .85); col += (hsh(gl_FragCoord.xy) - .5) * .007; gl_FragColor = vec4(max(col, 0.), al);${END} }`}));
    m.renderOrder = -10; m.frustumCulled = false; scene.add(m); X.water = m;
  }

  // lamps: a soft halo facing the viewer, and a broken streak on the water below. One instanced draw each.
  const GMAX = 220;
  function makeGlows(){
    const quad = new T.PlaneGeometry(2, 2), mk = (mat, order) => { const g = new T.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('iP', X.gP); g.setAttribute('iC', X.gC); g.instanceCount = 0; const m = new T.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m; };
    X.gP = new T.InstancedBufferAttribute(new Float32Array(GMAX * 4), 4).setUsage(T.DynamicDrawUsage); X.gC = new T.InstancedBufferAttribute(new Float32Array(GMAX * 4), 4).setUsage(T.DynamicDrawUsage);
    X.halo = mk(new T.ShaderMaterial({transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: shared(),
      vertexShader: HEAD + 'attribute vec4 iP, iC; varying vec2 vU; varying vec3 vC; void main(){ vU = position.xy; vec4 v = viewMatrix * vec4(iP.xyz, 1.); float f = fogAt(-v.z); vC = iC.rgb * (1. - f * .45); float s = iP.w * (1. + f * .5); v.xyz *= 1. - min(.5, .5 / -v.z); v.xy += position.xy * s; gl_Position = projectionMatrix * v; }',
      fragmentShader: 'varying vec2 vU; varying vec3 vC; void main(){ float r = dot(vU, vU); if (r > 1.) discard; float k = pow(1. - r, 2.) * (.27 + .1 * exp(-r * 7.)); gl_FragColor = vec4(vC * k, 1.); }'}), 6);
    X.glint = mk(new T.ShaderMaterial({depthWrite: false, blending: T.AdditiveBlending, uniforms: shared('uN'),
      vertexShader: HEAD + `attribute vec4 iP, iC; varying vec2 vU, vW; varying vec3 vC; void main(){ vU = position.xy; vec3 L = vec3(iP.x, max(.05, iP.y), iP.z); float k = uCam.y / (uCam.y + L.y); vec2 p = mix(uCam.xz, L.xz, k), d = normalize(uCam.xz - L.xz), s = vec2(-d.y, d.x);
        float dist = length(uCam.xz - L.xz), len = (.75 + iP.w * .5 + dist * .022) * mix(1., 2.2, uHm); p += d * (position.y * len + len * .25) + s * position.x * iP.w * .34; vW = p; vec4 v = viewMatrix * vec4(p.x, .004, p.y, 1.); vC = iC.rgb * iC.a * (1. - fogAt(-v.z)); gl_Position = projectionMatrix * v; }`,
      fragmentShader: HEAD + 'uniform sampler2D uN; varying vec2 vU, vW; varying vec3 vC; void main(){ float n = texture2D(uN, vW * vec2(.21, .85) + vec2(uT * .02, uT * .05)).g; float e = abs(vU.y), w = 1. - e * .45; float k = exp(-sq(vU.x / w + (n - .5) * .9) * 5.) * pow(max(0., 1. - e), 1.1); k *= smoothstep(.36 + e * .16, .56 + e * .1, n) * .95 + .12; gl_FragColor = vec4(vC * k * .8, 1.); }'}), -8);
  }
  let gn = 0; const _c = {};
  const rgb = h => _c[h] || (_c[h] = [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]);
  function glow(x, y, z, c, k, size, glint = 1){ if (gn >= GMAX || k <= .003) return; const i = gn++ * 4, p = X.gP.array, a = X.gC.array; p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = size; a[i] = c[0] * k; a[i + 1] = c[1] * k; a[i + 2] = c[2] * k; a[i + 3] = glint; }
  const fixed = [];                                                                   // lamps that never move: [x, y, z, colour, strength, size, reach, glint]
  const litAt = (l, z) => { if (l < 0) return 1; let on = l > 40 || l >= uni.uReach.value - .5 ? 1 : lerp(.34, 1, uni.uHm.value); const P = uni.uPulse.value; on *= 1 + P.y * Math.exp(-Math.pow((z - P.x) / 5, 2)); return on * (1 - sm(0, 1, R.out * 2.4 - Math.abs(z - uni.uPz.value) / 42)); };

  // ---------- the islands, gates, reef and lagoon: one mesh ----------
  function house(K, L, x, y, z, s, yaw, l){
    const m = new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, yaw, 0)), new T.Vector3(s, s, s)), wall = rnd() < .5 ? '#8d7f8f' : '#77809c', roof = rnd() < .5 ? '#4b3550' : '#3a4560';
    K.add(G.box(), {m, p: [0, .42, 0], s: [1, .85, .8], c: wall});
    K.add(loft(4, 1, (u, v) => { const a = [[-.62, .8], [-.34, 1.12], [0, 1.42], [.34, 1.12], [.62, .8]][Math.round(u * 4)]; return [a[0], a[1], (v - .5) * 1.06]; }), {m, c: roof, flat: true});
    for (const s2 of [-1, 1]) K.add(loft(1, 1, (u, v) => v < .5 ? [(u - .5) * 1.02, .84, s2 * .4] : [0, 1.36, s2 * .4]), {m, c: wall});
    const w = col('#ffb25a', 1.9), win = (p, sz) => K.add(G.box(), {m, p, s: sz, c: '#ffcf8a', e: w, l});
    win([-.22, .46, .41], [.2, .26, .03]); win([.2, .46, .41], [.2, .26, .03]); win([x > 0 ? -.51 : .51, .46, .1], [.03, .26, .22]); K.add(G.box(), {m, p: [.32, 1.3, -.1], s: [.14, .42, .14], c: '#5a4550'});
    const p = new T.Vector3(0, .46, .55).applyMatrix4(m); fixed.push([p.x, p.y, p.z, rgb('#ffab55'), .5, .75 * s, l, .5]); L.push({p: [p.x, p.y, p.z + .15], c: '#ff9a45', k: .8, r: 2.1 * s, l});
  }
  function pine(K, x, y, z, s){
    const lean = .1 + rnd() * .16, c = rnd() < .5 ? '#2f6158' : '#3a5a63'; K.rod([x, y - .15, z], [x + lean * s, y + .7 * s, z], .05 * s, '#4a3540');
    for (let i = 0; i < 3; i++) K.add(G.ico(1), {p: [x + lean * s * (.6 + i * .7), y + (.62 + i * .42) * s, z], s: [(.5 - i * .12) * s, (.27 - i * .03) * s, (.46 - i * .11) * s], r: [0, rnd() * 6, -.12], c: (a, b, d, n) => col(c, .75 + .5 * clamp(n.y)), flat: true});
  }
  function island(K, x, z, r, h, o = {}){
    const sd = rnd() * 50, sq = rr(.7, 1), terr = h > .9, top = [];
    K.add(loft(9, 26, (u, v) => { const a = v * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), w = 1 + .5 * (vn(ca * 1.3 + sd, sa * 1.3 + sd) - .5) + .18 * (vn(ca * 4 + sd, sa * 4) - .5), d = u * w * r;
      let y = h * Math.pow(Math.max(0, 1 - Math.pow(u, 1.9)), .75) * (.72 + .56 * vn(ca * u * 2 + sd, sa * u * 2 + 9)); if (terr) y = lerp(y, Math.round(y / .42) * .42, .7); y -= .34 * Math.pow(u, 6); return [x + ca * d, y - .04, z + sa * d * sq]; }),
      {flat: true, c: (px, y, pz, n) => { const k = .82 + .3 * hash(Math.round(px * 3), Math.round(pz * 3)); return y < .16 ? col('#7d6f78', k) : n.y > .82 && y > .3 ? col(o.top || '#4f7a68', k) : col('#575878', k); }});
    const hgt = (px, pz) => h * Math.pow(Math.max(0, 1 - Math.pow(Math.hypot(px - x, (pz - z) / sq) / r, 1.9)), .75) * .86; return hgt;
  }
  function lantern(K, x, y, z, s, l, c = '#ff8f38', k = .62){                         // a ribbed paper lantern
    const e = col(c, k); K.add(loft(12, 10, (u, v) => { const a = u * Math.PI, b = v * Math.PI * 2, w = Math.sin(a) * (1 - .06 * Math.abs(Math.cos(a * 6))); return [w * Math.cos(b), Math.cos(a) * .92, w * Math.sin(b)]; }), {p: [x, y, z], s, c: '#ffdca6', l, lamp: 1, e: (X0, Y, Z0, n, lx, ly) => e.clone().multiplyScalar(.55 + .45 * (1 - ly * ly) + .22 * (Math.abs(Math.sin(ly * 9)) > .9 ? -1 : .2))});
    K.add(G.cyl(1, 1, 8), {p: [x, y + s * .93, z], s: [s * .4, s * .14, s * .4], c: '#4a3238'}); K.add(G.cyl(1, 1, 8), {p: [x, y - s * .93, z], s: [s * .34, s * .12, s * .34], c: '#4a3238'});
  }
  function makeScenery(){
    const K = kit(), L = []; seed = 4711; X.posts = [];
    // a pair of lantern posts for every reach before the lagoon
    for (let r = 0; r < 5; r++) for (const s of [-1, 1]) { const z = ZS[r], x = s * 5.25, k = 1 + r * .11, hh = 2.15 * k;
      K.add(G.ico(1), {p: [x + s * .1, .02, z], s: [.75 * k, .42, .66 * k], c: '#5f5c78', flat: true, d: (a, b, c) => { const w = .8 + .4 * hash(a * 3, c * 3 + b); return [a * w, b * w, c * w]; }});
      K.rod([x, 0, z], [x - s * .05, hh, z], .07 * k, '#6b4a42'); K.rod([x - s * .02, hh - .12, z], [x - s * .62 * k, hh + .06, z], .045 * k, '#6b4a42'); K.rod([x, hh - .55, z], [x - s * .34 * k, hh - .06, z], .03 * k, '#6b4a42');
      const lx = x - s * .58 * k, ly = hh - .34 * k; lantern(K, lx, ly, z, .27 * k, r); fixed.push([lx, ly, z, rgb('#ff7f2a'), .95, 1.25 * k, r, 1]); L.push({p: [lx, ly, z + .1], c: '#ffae6a', k: 1.05, r: 4.4, l: r}); X.posts.push([x - s * .05, hh, z, r, s]); }
    // reef: teeth of rock down both sides
    for (const s of [-1, 1]) for (let z = 13; z > ZS[5] + 5.5; z -= rr(.62, 1.25)) { const x = s * (REEFX + .05 + rr(-.15, .85)), a = rr(.2, .52); if (ZS.some((g, i) => i < 5 && Math.abs(g - z) < .5)) continue;
      K.add(G.ico(0), {p: [x, a * .16, z], s: [a * .8, a * rr(.8, 1.75), a * .9], r: [rr(-.4, .4), rnd() * 6, s * rr(-.1, .4)], c: (X0, y) => y < .12 ? col('#b98d8b') : col('#4c4660', .8 + rnd() * .4), flat: true}); }
    // islands either side, bigger further out
    const isles = [[-7.9, 5.5, 2, .9], [8.1, 3.4, 2.3, 1.3], [-8.3, -3.2, 2.5, 1.7], [8, -6, 1.9, .8], [-7.6, -10.4, 1.7, .7], [8.9, -13, 3, 2.2], [-9.4, -18, 3.4, 2.5], [7.9, -20.4, 1.9, .8], [8.6, -29, 2.7, 1.7], [-8.1, -27.6, 2.1, 1], [-9.8, -37, 3.6, 2.9], [9.6, -39.5, 3.4, 2.1],
      [-14.5, 1, 3.4, 2.4], [14.8, -3, 3.6, 2.6], [-15.4, -11.5, 4.2, 3], [16.2, -20, 4.6, 3.6], [-16.8, -28, 4.8, 3.4], [15.8, -33, 4.4, 2.8], [-17.8, -45, 5.4, 4.2], [17.6, -49, 5.6, 4.4], [-23, -20, 5, 3.6], [24, -36, 6, 4.6], [-26, -58, 7.5, 5.2], [26, -64, 8, 5.6], [22, -8, 4.4, 3], [-22, -3, 4.2, 2.8]];
    isles.forEach(([x, z, r, h], i) => { const f = island(K, x, z, r, h), reach = clamp(ZS.findIndex((g, j) => j === 5 || z > (ZS[j] + ZS[j + 1]) / 2), 0, 5);
      const n = Math.round(r * 1.5); for (let k = 0; k < n; k++) { const a = rnd() * 6.28, d = rr(.15, .66) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d * .75; pine(K, px, f(px, pz), pz, rr(.75, 1.25) * (1 + Math.abs(z) * .006)); }
      if (i % 2 === 0 || r > 4) { const px = x - Math.sign(x) * r * .34, pz = z + r * .3; house(K, L, px, f(px, pz) - .1, pz, rr(.8, 1.05) * (1 + Math.abs(z) * .012), Math.sign(x) * -.35, reach); } });
    // the lagoon: a ring of lanterns, wide at the front, with the mail jetty at the back
    const zc = ZS[5], ring = (a, s = 1) => [Math.sin(a) * 6.5 * s, zc - Math.cos(a) * 4.7 * s];
    for (let i = 0; i < 15; i++) { const a = lerp(-2.36, 2.36, i / 14), [x, z] = ring(a), hh = 1.75; if (i === 7) continue; K.add(G.ico(1), {p: [x, 0, z], s: [.5, .3, .5], c: '#6a6078', flat: true}); K.rod([x, 0, z], [x, hh, z], .075, '#7a5548'); lantern(K, x, hh + .3, z, .34, 5, '#ff8a34', .68);
      fixed.push([x, hh + .3, z, rgb('#ff7f2a'), .85, 1.3, 5, 1.2]); L.push({p: [x, hh + .2, z], c: '#ffa862', k: .95, r: 4.2, l: 5});
      if (i < 14 && i !== 6 && i !== 7) { const [x2, z2] = ring(lerp(-2.36, 2.36, (i + 1) / 14)); for (let k = 1; k < 5; k++) { const t = k / 5, y = hh + .12 - Math.sin(t * Math.PI) * .42; K.add(G.ico(0), {p: [lerp(x, x2, t), y, lerp(z, z2, t)], s: .09, c: '#ffd9a0', e: col('#ffb45e', 2.4), l: 5, lamp: 1}); if (k % 2) fixed.push([lerp(x, x2, t), y, lerp(z, z2, t), rgb('#ffa750'), .4, .45, 5, 0]); } } }
    const plank = (x0, x1, y, z0, z1, nx) => { for (let i = 0; i < nx; i++) K.add(G.box(), {p: [lerp(x0, x1, (i + .5) / nx), y, (z0 + z1) / 2], s: [Math.abs(x1 - x0) / nx * .92, .1, Math.abs(z1 - z0)], c: col('#9a6f56', .8 + rnd() * .35)}); };
    island(K, 0, zc - 9.6, 5.8, 1.5); plank(-3.4, 3.4, .5, zc - 5.4, zc - 3.9, 16); for (const x of [-3.2, -1.1, 1.1, 3.2]) K.rod([x, -.3, zc - 4], [x, .5, zc - 4], .1, '#5b4040');
    house(K, L, 0, .55, zc - 5.9, 2, 0, 5); house(K, L, -3.7, .7, zc - 7, 1.25, .3, 5); house(K, L, 3.7, .7, zc - 7, 1.25, -.3, 5);
    K.rod([1.5, .5, zc - 5.6], [1.5, 4.6, zc - 5.6], .09, '#7a5548'); lantern(K, 1.5, 4.9, zc - 5.6, .48, 5, '#ff8a34', .7); fixed.push([1.5, 4.9, zc - 5.6, rgb('#ff8630'), 1.1, 2.4, 5, 1]);
    // dark land and a breakwater beyond, to close the view
    for (let i = 0; i < 9; i++) { const a = lerp(-1, 1, i / 8); K.add(G.ico(0), {p: [a * 15, .1, zc - 13 + Math.abs(a) * 4], s: [rr(.8, 1.3), rr(.5, .9), .9], r: [0, rnd() * 6, 0], c: '#4b4964', flat: true}); }
    for (const [x, z, w, h] of [[-46, -128, 40, 21], [4, -150, 46, 15], [54, -132, 42, 24], [31, -156, 30, 17], [-26, -158, 34, 17], [80, -150, 40, 22], [-76, -148, 38, 23], [-104, -110, 40, 27], [108, -112, 42, 24]]) K.add(loft(26, 3, (u, v) => [x + (u - .5) * w * 1.7, v * h * Math.pow(Math.sin(u * Math.PI), .8) * (.45 + .75 * vn(u * 7 + x, 2)) - 1.6, z - v * 4]), {c: '#4a4a70', flat: true});
    homeSet(K, L); K.bake(L); X.land = add(K.build(), X.paint); 
  }
  function homeSet(K, L){                                                             // the mail jetty where the boat waits
    const z = HZ, plank = (x0, x1, y, z0, z1, n) => { for (let i = 0; i < n; i++) K.add(G.box(), {p: [lerp(x0, x1, (i + .5) / n), y + rnd() * .015, (z0 + z1) / 2], s: [(x1 - x0) / n * .93, .1, z1 - z0], c: col('#8f6b58', .75 + rnd() * .4)}); };
    plank(-3.7, 9, .56, z - 3.5, z - 1.95, 40); for (let x = -3.5; x < 9; x += 2.4) for (const w of [z - 3.4, z - 2.05]) K.rod([x, -.6, w], [x, .66, w], .1, '#55424a');
    for (const [x, w, hh, d] of [[-3.45, z - 2.05, 3, 1], [3.3, z - 2.05, 2.7, -1], [1.95, z - 2.1, 0, 0]]) { if (hh) { K.rod([x, .5, w], [x, hh, w], .07, '#6b4a48'); K.rod([x, hh - .08, w], [x + .62 * d, hh + .04, w], .045, '#6b4a48'); K.rod([x, hh - .55, w], [x + .34 * d, hh - .04, w], .03, '#6b4a48'); }
      const lx = hh ? x + .58 * d : x, ly = hh ? hh - .34 : .87; lantern(K, lx, ly, w, hh ? .29 : .22, -1); fixed.push([lx, ly, w, rgb('#ff8430'), .95, hh ? 1.6 : 1, 50, 1.2]); L.push({p: [lx, ly, w + .12], c: '#ffb070', k: 1.05, r: 5}); }
    house(K, L, 2.15, .58, z - 4, 1.35, -.12, 50); island(K, 4.6, z - 7, 3.9, 1.4); [[2.9, z - 7], [5, z - 6.4], [6.4, z - 7.4], [4, z - 8]].forEach(([x, w]) => pine(K, x, 1, w, 1.45));
    for (const [x, w, s] of [[.75, z - 2.7, .5], [1.2, z - 2.95, .56], [.35, z - 3, .52]]) sack(K, [x, .6 + s * .5, w], s); K.add(G.box(), {p: [3.05, .86, z - 2.9], s: [.6, .5, .5], c: '#75584a'}); K.add(G.box(), {p: [3.05, 1.13, z - 2.9], s: [.66, .07, .56], c: '#8f6b58'});
    K.rod([-2.9, .6, z - 2.05], [-2.9, .92, z - 2.05], .09, '#55424a'); X.moor = [-2.9, .84, z - 2.05];
    island(K, -9.2, z - 10, 3.8, 1.9); [[-9.1, z - 10.4], [-8, z - 9.4], [-10.3, z - 9.6]].forEach(([x, w]) => pine(K, x, 1.5, w, 1.4)); house(K, L, -7.9, 1.05, z - 8.6, .95, .4, 50); island(K, -6.4, z - 17, 2.2, .9);
  }
  function sack(K, p, s, o = {}){                                                     // a lumpy canvas mail sack with a tied neck
    K.add(loft(10, 12, (u, v) => { const a = v * Math.PI * 2, y = u, w = (u < .78 ? Math.pow(Math.sin(Math.min(1, u / .78 * .86 + .14) * Math.PI * .92), .55) : lerp(.2, .36, (u - .78) / .22)) * (1 + .1 * Math.sin(a * 3 + u * 5)); return [w * .52 * Math.cos(a), y * 1.15 - .5, w * .52 * Math.sin(a)]; }), Object.assign({p, s, c: (x, y, z, n, lx, ly) => ly > .37 && ly < .47 ? col('#7a5a3e') : col('#c9ab7c', .82 + .3 * hash(Math.round(lx * 6), Math.round(ly * 6)))}, o));
  }

  // ---------- the boat ----------
  const spline = (a, t) => { const x = clamp(t) * (a.length - 1), i = Math.min(a.length - 2, Math.floor(x)), f = x - i, p = a[Math.max(0, i - 1)], q0 = a[i], r = a[i + 1], s = a[Math.min(a.length - 1, i + 2)]; return .5 * (2 * q0 + (r - p) * f + (2 * p - 5 * q0 + 4 * r - s) * f * f + (3 * q0 - p - 3 * r + s) * f * f * f); };
  const BEAM = [.3, .5, .61, .62, .55, .42, .26, .12], SHEER = [.7, .59, .52, .5, .52, .6, .73, .88], KEEL = [.2, -.12, -.25, -.27, -.18, .05, .36, .64], ZB = -1.8, ZT = 2.15;
  const WINGX = 1.92, wingY = u => 1.36 + .17 * Math.sin(Math.min(1, Math.abs(u) * 1.15) * Math.PI * .82) - .06 * u * u;
  const SACKS = [[-.25, .72, .78], [.25, .72, .78], [-.22, .74, 1.27], [.22, .74, 1.27], [0, 1.03, 1.05]], FLOATX = [-1.62, 1.62, -1.06, 1.06];
  function makePlane(){
    const K = kit(), cream = '#efdfbd', wood = ['#a86d45', '#925a38'], amber = col('#ffb45c'), hull = t => [spline(BEAM, t), spline(SHEER, t), spline(KEEL, t), lerp(ZB, ZT, t)];
    K.add(loft(26, 20, (u, v) => { const [b, s, k, z] = hull(u), a = (v * 2 - 1), st = Math.abs(a) * 5, lap = (st - Math.floor(st)) * .022, an = a * Math.PI / 2, x = Math.sign(a) * Math.pow(Math.abs(Math.sin(an)), .72) * (b + lap); return [x, lerp(s, k, Math.pow(Math.max(0, Math.cos(an)), .85)), z]; }),
      {c: (x, y, z, n, lx, ly) => { const t = (z - ZB) / (ZT - ZB), s = spline(SHEER, t), k = spline(KEEL, t), h = (s - y) / Math.max(.1, s - k); return h < .16 ? col('#e9d3a4') : h > .8 ? col('#6fb0a6') : col(wood[Math.floor(h * 7) % 2], .85 + .25 * hash(Math.floor(z * 4), Math.floor(h * 7))); }});
    K.add(loft(1, 24, (u, v) => { const [b, s, k] = hull(0), a = v * Math.PI * 2; return u < .5 ? [0, .45, ZB - .05] : [Math.sin(a) * b, .45 + Math.cos(a) * (s - k) * .5, ZB]; }), {c: '#c08a55'});
    K.add(loft(24, 8, (u, v) => { const [b, s, , z] = hull(u), a = v * 2 - 1; return [a * b, s + .1 * (1 - a * a) * (u < .4 ? 1 : .25) - (u > .47 && u < .87 ? .13 * (1 - a * a * a * a) : 0), z]; }), {c: (x, y, z) => { const t = (z - ZB) / (ZT - ZB); return t < .42 || t > .87 ? col(cream, .9) : col('#5a3b30'); }});
    for (const s of [-1, 1]) K.add(loft(24, 4, (u, v) => { const [b, y, , z] = hull(u), a = v * Math.PI * 2; return [s * (b + .02 + Math.cos(a) * .035), y + .02 + Math.sin(a) * .035, z]; }), {c: '#e8c887'});
    // wing: ribbed canvas lit from inside, like the lanterns
    const NU = 88, prof = [[0, 0], [.08, .1], [.3, .16], [.6, .12], [1, 0], [.6, .02], [.3, .03], [.08, -.03], [0, 0]], rib = u => Math.abs(((u * 6.5 + 50.5) % 1) - .5);
    const wing = (u, v) => { const x = u * 2 - 1, i = Math.round(v * 8), p = prof[i], ed = Math.pow(1 - Math.pow(Math.abs(x), 7), .5), ch = 1.2 * ed * (1 - .16 * x * x), sc = i === 4 ? -.075 * Math.sin(Math.min(1, rib(x) * 2) * Math.PI / 2) * ed : 0; return [x * WINGX, wingY(x) + p[1] * (.6 + .4 * ed) - (p[0] - .3) * ch * .23, -1.18 + (1 - ed) * .5 + p[0] * ch + sc]; };
    K.add(loft(NU, 8, wing), {c: (x) => { const u = x / WINGX, r = rib(u) > .44; return Math.abs(u) > .79 ? col(u < 0 ? '#e09a35' : '#4fbfa8', r ? .5 : 1) : col(cream, r ? .42 : .95); },
      e: (x, y, z) => { const u = x / WINGX, r = rib(u) > .44 ? .22 : 1, a = Math.exp(-Math.pow((Math.abs(u) - .42) * 2.5, 2)) + .55 * Math.exp(-u * u * 9), t = Math.abs(u) > .79; const c = t ? col(u < 0 ? COL.helm : COL.spark, .5 * r) : amber.clone().multiplyScalar((.16 + .62 * a) * r * (.75 + .25 * Math.sin((z + 1.2) * 2.6))); return c; }});
    // struts, engine barrels, tail
    for (const s of [-1, 1]) { K.rod([s * .5, .5, -.75], [s * .92, 1.44, -.85], .035, '#7b5138'); K.rod([s * .5, .5, -.2], [s * .92, 1.33, -.35], .035, '#7b5138'); K.rod([s * .3, .55, -.5], [s * .22, 1.4, -.6], .028, '#7b5138');
      const m = s < 0 ? '#d79a3f' : '#4aa896'; K.add(loft(8, 12, (u, v) => { const a = v * Math.PI * 2, w = [.07, .15, .185, .195, .19, .175, .15, .1, .02][Math.round(u * 8)]; return [s * .98 + Math.cos(a) * w, 1.68 + Math.sin(a) * w, -1.3 + u * .72]; }), {c: (x, y, z) => Math.abs((z + 1.3) % .24 - .06) < .05 ? col('#3a2c30') : col(m)});
      K.rod([s * .98, 1.5, -1.05], [s * .98, 1.62, -1.05], .05, '#5a3b30');
      const fin = new T.Matrix4().compose(new T.Vector3(s * .08, .82, 1.98), new T.Quaternion().setFromEuler(new T.Euler(.15, 0, s * -.95)), new T.Vector3(1, 1, 1));
      K.add(loft(12, 6, (u, v) => { const w = Math.pow(Math.sin(Math.pow(u, .75) * Math.PI * .93 + .12), .8) * .34; return [Math.sin(v * Math.PI * 2) * .03 * (1 - u * .6), u * 1.12, Math.cos(v * Math.PI * 2) * w + u * .22]; }), {m: fin, c: (x, y, z, n, lx, ly) => ly > .74 ? col(m) : Math.abs((ly * 5) % 1 - .5) > .4 ? col(cream, .5) : col(cream), e: (x, y, z, n, lx, ly) => ly > .74 ? col(s < 0 ? COL.helm : COL.spark, .35) : col('#ffb45c', .2)}); }
    // the crook at the nose that carries the lantern high, where both crew and the harbour can see it
    let prev = [0, .66, -1.78]; for (let i = 1; i <= 9; i++) { const a = i / 9 * 2.5, p = [0, .66 + 1.45 * Math.sin(Math.min(a, 1.57)) - (a > 1.57 ? (1 - Math.cos((a - 1.57) * 1.5)) * .22 : 0), -1.78 - .34 * (1 - Math.cos(a)) + .02]; K.rod(prev, p, .04 - i * .0015, '#8a5a3e'); prev = p; } X.nose = [0, prev[1] - .28, prev[2]];
    lantern(K, 0, X.nose[1], X.nose[2], .22, -1, '#ff9640', .55);
    for (const s of [-1, 1]) K.add(G.tor(.16, 14), {p: [s * .24, .57, .26], r: [Math.PI / 2, 0, 0], s: [.2, .2, .2], c: '#e8c887'});                         // two cockpit rings, Helm's to port
    for (const s of [-1, 1]) for (const z of [-1.1, -.7, -.3]) { const t = (z - ZB) / (ZT - ZB); K.add(G.ball(8, 6), {p: [s * (spline(BEAM, t) * .985 + .012), .31, z], s: [.03, .075, .075], c: '#ffd694', e: col('#ffb45c', 1.6)}); }     // portholes
    K.bake([{p: X.nose, c: '#ffab55', k: 1.6, r: 3}, {p: [0, 1.15, -.5], c: '#ff9f48', k: .9, r: 1.9}, {p: [0, 1.4, .9], c: '#ff9f48', k: .5, r: 1.6}]);
    X.plane = new T.Group(); scene.add(X.plane); X.body = add(K.build(), X.paintOwn, X.plane);
    // floats, sacks, straps, crew and propellers are instances, so each can move by itself
    let k = kit(); k.add(G.ball(12, 8), {p: [0, -1.1, 0], s: [.14, .125, .54], c: (x, y, z) => Math.abs(z) < .1 ? col(COL.helm) : col('#f0e0bd'), e: (x, y, z) => Math.abs(z) < .1 ? col(COL.helm, .5) : col('#ffb45c', .12)}); k.rod([0, -1.02, -.16], [0, 0, -.02], .032, '#c79a64'); k.rod([0, -1.02, .2], [0, 0, .02], .032, '#c79a64'); X.float = inst(k.build(), 4, X.paintOwn, X.plane);
    k = kit(); sack(k, [0, 0, 0], .5, {e: (x, y, z, n) => col('#c98f50', .16 * clamp(n.y + .4))}); X.sack = inst(k.build(), 5, X.paintOwn, X.plane);
    k = kit(); k.add(loft(18, 4, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI * 2, w = .29 + Math.cos(b) * .016; return [Math.cos(a) * w, Math.sin(a) * (w + .02) - .02, Math.sin(b) * .055]; }), {c: COL.spark, e: col(COL.spark, .7)}); k.add(loft(18, 4, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI * 2, w = .29 + Math.cos(b) * .016; return [Math.sin(b) * .055, Math.sin(a) * (w + .02) - .02, Math.cos(a) * w]; }), {c: COL.spark, e: col(COL.spark, .7)}); X.strap = inst(k.build(), 5, X.paintOwn, X.plane);
    k = kit(); k.add(G.ball(10, 8), {p: [0, .02, 0], s: [.15, .2, .13], c: '#ffffff', e: col('#ffb45c', .05)}); k.add(G.ball(10, 8), {p: [0, .3, 0], s: .135, c: '#d9a684', e: col('#ffb080', .12)}); k.add(G.ball(10, 6), {p: [0, .355, .015], s: [.15, .105, .155], c: '#ffffff'}); k.add(G.tor(.42, 12), {p: [0, .165, 0], r: [Math.PI / 2, 0, 0], s: [.1, .1, .1], c: '#ffffff'}); X.crew = inst(k.build(), 2, X.paintCrew, X.plane, true);
    X.crew.geometry.attributes.tint.array.set([...col(COL.helm).toArray(), ...col(COL.spark).toArray()]);
    k = kit(); for (const s of [0, Math.PI]) k.add(loft(8, 3, (u, v) => { const w = .1 * Math.sin(Math.pow(u, .7) * Math.PI * .9 + .15), a = .5 - u * .35; return [(v - .5) * 2 * w * Math.cos(a), .06 + u * .5, (v - .5) * 2 * w * Math.sin(a)]; }), {r: [0, 0, s], c: (x, y) => Math.hypot(x, y) > .44 ? col('#f7e7c4') : col('#8a5a3a'), e: col('#ffb45c', .1)}); k.add(G.ball(8, 6), {s: [.07, .07, .1], c: '#e8c887'}); X.prop = inst(k.build(), 2, X.paintOwn, X.plane);
    const dg = new T.CircleGeometry(.6, 32); X.disc = [COL.helm, COL.spark].map((c, i) => { const m = new T.Mesh(dg, new T.ShaderMaterial({transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: {k: {value: 0}, a: {value: 0}, c: {value: new T.Color(c).convertLinearToSRGB()}}, vertexShader: 'varying vec2 u; void main(){ u = position.xy / .6; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float k, a; uniform vec3 c; varying vec2 u; void main(){ float r = length(u), an = atan(u.y, u.x) * 2. + a; float s = .55 + .45 * sin(an); float rim = smoothstep(.72, .92, r) * smoothstep(1., .95, r); float al = (.15 * smoothstep(1., .9, r) * s + rim * .62 * (.6 + .4 * s)) * k; gl_FragColor = vec4(mix(vec3(1., .93, .8), c, smoothstep(.6, .85, r)), al); }'}));
      m.position.set(i ? .98 : -.98, 1.68, -1.4); m.renderOrder = 4; X.plane.add(m); return m; });
    // mooring rope, at home only
    X.rope = add(loft(14, 4, (u, v) => { const a = v * Math.PI * 2, A = X.moor, B = [-2.35, .66, HZ - .55], s = Math.sin(u * Math.PI) * .38; return [lerp(A[0], B[0], u) + Math.cos(a) * .022, lerp(A[1], B[1], u) - s + Math.sin(a) * .022, lerp(A[2], B[2], u)]; }), X.paint, scene, true);
  }

  // ---------- fishing boats: three builds, so the outline alone tells you the signal ----------
  const BMAX = 24;
  function makeBoats(){
    X.boat = {};
    const hull = (K, len, bm, h, c, trim) => { K.add(loft(14, 12, (u, v) => { const t = u * 2 - 1, w = Math.pow(1 - Math.pow(Math.abs(t), 2.6), .6), a = (v * 2 - 1) * Math.PI / 2; return [t * len, lerp(h + .22 * t * t, -.12, Math.pow(Math.cos(a), .8)), Math.sin(a) * bm * w]; }), {c: (x, y) => y > h * .72 + .2 * Math.pow(x / len, 2) ? col(trim) : col(c, .9 + .2 * hash(Math.floor(y * 14), 1))});
      K.add(loft(14, 2, (u, v) => { const t = u * 2 - 1, w = Math.pow(1 - Math.pow(Math.abs(t), 2.6), .6); return [t * len, h - .07 + .2 * t * t, (v * 2 - 1) * bm * w * .95]; }), {c: '#5b4550'}); };
    const fisher = (K, x, y, z, c) => { K.add(G.ball(8, 6), {p: [x, y + .16, z], s: [.13, .2, .13], c}); K.add(G.ball(8, 6), {p: [x, y + .43, z], s: .1, c: '#c99b80'}); K.add(G.ball(8, 6), {p: [x, y + .49, z], s: [.115, .09, .115], c: '#c8b48c'}); K.add(G.ball(6, 4), {p: [x, y + .6, z], s: .04, c: '#efe3c4'}); };
    const lampE = (c, k) => ({c: '#ffffff', e: col(c, k), lamp: 1, l: -1});
    // low: a flat punt pushing a round lamp along at the waterline
    let K = kit(); hull(K, 1.02, .34, .17, '#566b8c', '#b9c6da'); fisher(K, .5, .12, -.02, '#7a86ad'); K.rod([-.95, .1, -.12], [1.25, .95, -.2], .018, '#8a6a55');
    K.add(G.ball(20, 14), {p: [-.12, .27, .62], s: .37, c: '#fff', lamp: 1, e: (x, y, z, n, lx, ly) => col('#3a9dff', .62 + .3 * (1 - ly * ly) - (Math.abs(Math.sin(ly * 7)) > .92 ? .34 : 0))}); K.add(G.tor(.13, 20), {p: [-.12, .02, .62], r: [Math.PI / 2, 0, 0], s: .4, c: '#2e3a55'}); K.rod([-.12, .1, .3], [-.12, .1, .6], .03, '#8a6a55');
    K.bake([{p: [-.12, .4, .62], c: SIGC.l, k: 1.7, r: 1.9}]); X.boat.l = inst(K.build(), BMAX, X.paintTint, scene, true); X.boat.l.userData.at = [-.12, .3, .75];
    // middle: a cabin boat with a square lamp on its roof
    K = kit(); hull(K, 1.05, .42, .3, '#7d5a52', '#e6cf9f'); K.add(G.box(), {p: [.08, .56, -.02], s: [.86, .62, .5], c: '#a08a86'}); K.add(G.box(), {p: [.08, .89, -.02], s: [1.02, .08, .64], c: '#5d4654'}); for (const x of [-.17, .1, .36]) K.add(G.box(), {p: [x, .62, .24], s: [.15, .2, .03], c: '#e8c48a', e: col('#ff9f50', .22)});
    K.add(G.box(), {p: [.08, 1.28, -.02], s: [.6, .6, .6], c: '#fff', lamp: 1, e: (x, y, z, n, lx, ly, lz) => col('#ffe9a8', .66 + .3 * n.z)}); const fr = '#4a3a34'; for (const y of [.97, 1.59]) K.add(G.box(), {p: [.08, y, -.02], s: [.7, .07, .7], c: fr}); for (const x of [-.31, .31]) for (const z of [-.31, .31]) K.add(G.box(), {p: [.08 + x, 1.28, -.02 + z], s: [.07, .62, .07], c: fr}); K.add(G.box(), {p: [.08, 1.28, .285], s: [.035, .6, .03], c: fr}); K.add(G.box(), {p: [.08, 1.28, .285], s: [.6, .035, .03], c: fr});
    fisher(K, -.72, .24, 0, '#b0776a'); K.bake([{p: [.08, 1.3, .1], c: SIGC.m, k: 1.1, r: 1.9}]); X.boat.m = inst(K.build(), BMAX, X.paintTint, scene, true); X.boat.m.userData.at = [.08, 1.28, .3];
    // high: a tall mast with a pointed lamp at the head
    K = kit(); hull(K, 1, .36, .27, '#5e4f7a', '#d9c4e6'); K.rod([0, .1, 0], [0, 2.5, 0], .05, '#a8846a'); K.rod([-.62, .72, 0], [.7, 1.02, 0], .032, '#a8846a'); K.add(loft(12, 6, (u, v) => { const a = v * Math.PI * 2, w = .085 * Math.sin(u * Math.PI * .96 + .06) * (1 + .3 * Math.sin(u * 26)); return [lerp(-.6, .66, u), lerp(.82, 1.1, u) + Math.sin(a) * w, Math.cos(a) * w]; }), {c: '#cfc0c6'}); K.rod([-.95, .4, 0], [0, 2.35, 0], .012, '#9a8a90'); K.rod([.95, .4, 0], [0, 2.35, 0], .012, '#9a8a90'); fisher(K, .5, .2, .06, '#8d6fa6');
    K.add(loft(4, 4, (u, v) => { const w = [0, .24, .33, .18, 0][Math.round(u * 4)], y = [-.36, -.22, -.05, .38, .92][Math.round(u * 4)], a = v * Math.PI * 2 + Math.PI / 4 * 0; return [Math.cos(a) * w * 1.08, y, Math.sin(a) * w * 1.08]; }), {p: [0, 2.72, 0], flat: true, lamp: 1, c: '#fff', e: (x, y, z, n) => col('#ff5cc0', .62 + .3 * n.y + .22 * n.z + .08 * n.x)});
    K.bake([{p: [0, 2.7, .1], c: SIGC.h, k: 1.7, r: 2.7}]); X.boat.h = inst(K.build(), BMAX, X.paintTint, scene, true); X.boat.h.userData.at = [0, 2.85, .1];
  }
  const boats = [];                                                                   // {s signal, r reach, i which of its kind there, x, z, tx, tz, ok gone green, a shown, leave}
  function slot(s, r, i){                                                             // each signal keeps to its own column, so no boat jumps when another leaves
    const x = {l: -2.55, m: 0, h: 2.55}[s], k = r === 5 ? .95 : 1; return [x * k + (s === 'l' ? [0, 1.35, -.95, .5] : s === 'h' ? [0, -1.35, .95, -.5] : [0, 1.3, -1.3, .4])[i % 4] + hash(r * 7, 3) * .3 - .15, zAt(r) + (r === 5 ? 1.2 : 0) + (s === 'm' && r === D.pos && !(D.over && D.over.how === 'boat') ? 1.5 : 0) /* a late one beside us: clear of our own tail */ - [0, 1.7, 1.7, 3][i % 4] + (s === 'l' ? .35 : s === 'h' ? -.3 : 0)];
  }
  const nth = (r, s) => boats.filter(b => !b.leave && b.r === r && b.s === s).length;
  function addBoat(r, s){ const i = nth(r, s), [x, z] = slot(s, r, i), b = {s, r, i, x, z, a: 1, ok: 0, face: hash(r, i + s.charCodeAt(0)) < .5 ? 1 : -1, ph: hash(r * 3, s.charCodeAt(0)) * 6}; if (boats.length < BMAX) boats.push(b); return b; }
  function takeBoat(r, s){ for (let k = boats.length - 1; k >= 0; k--) { const b = boats[k]; if (!b.leave && b.r === r && b.s === s) return b; } return null; }
  const drop = b => { const i = boats.indexOf(b); if (i >= 0) boats.splice(i, 1); };
  function setBoats(list, quiet){                                                     // make the water hold exactly these
    for (const b of [...boats]) if (b.leave) { drop(b); }
    for (let r = 0; r < 6; r++) for (const s of 'lmh') { const want = [...(list[r] || '')].filter(c => c === s).length; let have = nth(r, s);
      while (have > want) { drop(takeBoat(r, s)); have--; fresh.gone = (fresh.gone || []).concat(r + s); } while (have < want) { const b = addBoat(r, s); have++; fresh.came = (fresh.came || []).concat(r + s); if (!quiet) { b.a = 0; run(500, k => { b.a = ease.out(k); }, () => { b.a = 1; }); } } }
    for (const b of boats) { b.a = tw.size ? b.a : 1; }
  }

  // ---------- small things: drift scale, pennants, wind, mist, spray, signal beam ----------
  function makeExtras(){
    const flat = g => g.rotateX(-Math.PI / 2);
    // nine lights on the water under the boat: where she is, where it is safe to land, where the reef begins
    X.scale = new T.Mesh(flat(new T.PlaneGeometry(10 * U, 1.5)), new T.ShaderMaterial({depthWrite: false, transparent: true, uniforms: Object.assign(shared('uDx', 'uOkay')), vertexShader: `varying vec2 u; varying float x0; void main(){ u = vec2(position.x / ${U.toFixed(3)}, position.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: HEAD + `uniform float uDx, uOkay; varying vec2 u; void main(){ float i = clamp(floor(u.x + .5), -4., 4.), ai = abs(i); vec2 p = vec2((u.x - i) * ${U.toFixed(3)}, u.y); float d = length(p * vec2(1., .8)); vec3 g = vec3(.48, .88, .76), y = vec3(.95, .72, .36), b = vec3(1., .46, .38); vec3 c = ai < 1.5 ? g : ai < 3.5 ? y : b;
        float w = clamp(1. - abs(u.x - uDx), 0., 1.), r = .10 + .02 * step(3.5, ai); float dot_ = smoothstep(r + .025, r - .015, d); if (ai > 3.5) { vec2 k = abs(vec2(p.x + p.y * .8, p.x - p.y * .8)) * .75; dot_ = smoothstep(.05, .025, min(k.x, k.y)) * smoothstep(.24, .2, d); }
        float ring = smoothstep(.045, .015, abs(d - .27)) * w, hal = exp(-d * d * 22.) * (.22 + .5 * w); if (i == 0.) ring = max(ring, .55 * smoothstep(.035, .01, abs(d - .2)));
        float al = dot_ * (.55 + .45 * w) + ring + hal * .7 + uOkay * exp(-d * d * 9.) * .8 * step(ai, 1.5); vec3 o = mix(c, vec3(1., .97, .9), ring * .6 * w + dot_ * w * .5); gl_FragColor = vec4(o, clamp(al, 0., 1.) * (1. - uHm) * (1. - uOut)); }`})); X.scale.position.y = .02; X.scale.renderOrder = 1; scene.add(X.scale);
    // pennants on every post
    const P = [], A = []; for (const [x, y, z, r, s] of X.posts) { const n = 6, L = .95 + r * .1; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, w = t => .17 * (1 - t) * (1 + r * .1); [[a, 1], [b, 1], [a, -1], [b, 1], [b, -1], [a, -1]].forEach(([t, k]) => { P.push(x, y + .16 + k * w(t), z); A.push(t * L, (x + z) * 1.7, r % 2); }); } }
    let g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('a', new T.Float32BufferAttribute(A, 3));
    X.flags = new T.Mesh(g, new T.ShaderMaterial({side: T.DoubleSide, uniforms: shared('uWind', 'uUp'), vertexShader: HEAD + 'uniform vec2 uWind; attribute vec3 a; varying float vK, vS, vL, vA; void main(){ vec3 p = position; float t = a.x; vA = t; float f = sin(t * 5.5 - uT * (4. + abs(uWind.x) * 3.) + a.y) * t; float dir = uWind.x; p.x += t * dir; p.z += f * .22 + t * .12; p.y += f * .07 - t * (1. - min(1., abs(dir))) * .8; vS = f; vK = a.z; vec4 v = viewMatrix * vec4(p, 1.); vL = -v.z; gl_Position = projectionMatrix * v; }',
      fragmentShader: HEAD + `uniform vec3 uUp; varying float vK, vS, vL, vA; void main(){ vec3 c = mix(vec3(.80, .30, .26), vec3(.86, .76, .56), vK) * (uUp * 1.5 + .20) * (1. + vS * .5); c = mix(c, uFogC, fogAt(vL)); gl_FragColor = vec4(c, 1.);${END} }`})); X.flags.frustumCulled = false; scene.add(X.flags);
    // wind: thin streaks that cross the channel
    const wn = 34, qd = new T.PlaneGeometry(1, 1), S = new Float32Array(wn * 4); for (let i = 0; i < wn; i++) { S[i * 4] = hash(i, 1); S[i * 4 + 1] = hash(i, 2); S[i * 4 + 2] = hash(i, 3); S[i * 4 + 3] = hash(i, 4); }
    g = new T.InstancedBufferGeometry(); g.index = qd.index; g.setAttribute('position', qd.attributes.position); g.setAttribute('s', new T.InstancedBufferAttribute(S, 4)); g.instanceCount = wn;
    X.wind = new T.Mesh(g, new T.ShaderMaterial({transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: Object.assign(shared('uWind', 'uGust'), {uRun: {value: 0}, uBase: {value: 0}, uFast: {value: 0}}), vertexShader: HEAD + `uniform vec2 uWind; uniform float uRun, uBase, uGust, uFast; attribute vec4 s; varying vec2 u; varying float al; void main(){ u = position.xy + .5; float dir = uWind.y; float k = fract(s.x + uRun * (.6 + s.w * .7)); float z = uBase + 5. - s.y * 34.; vec3 a = vec3(dir * (k - .5) * 17., .35 + s.z * 2.3, z), d = normalize(vec3(dir, .0, .16 + uFast * 3.)); float len = 1.5 + s.w * 1.8 + uGust * 2.; vec3 p = a + d * position.x * len + vec3(0., position.y * (.022 + .016 * s.w) * (1. + uGust), 0.); p.y += sin(p.x * .9 + s.w * 9.) * .09; al = smoothstep(0., .25, k) * smoothstep(1., .75, k) * (.13 + .4 * uGust + .15 * uFast) * (1. - uHm * .75); vec4 v = viewMatrix * vec4(p, 1.); al *= 1. - fogAt(-v.z); gl_Position = projectionMatrix * v; }`,
      fragmentShader: 'varying vec2 u; varying float al; void main(){ float k = sin(u.x * 3.14159) * sin(u.y * 3.14159); gl_FragColor = vec4(.82, .88, .95, k * al); }'})); X.wind.frustumCulled = false; X.wind.renderOrder = 3; scene.add(X.wind);
    // mist: soft banks beyond what the lamps can see
    const mn = 14, M = new Float32Array(mn * 4); for (let i = 0; i < mn; i++) { M[i * 4] = i / mn; M[i * 4 + 1] = hash(i, 11); M[i * 4 + 2] = hash(i, 12); M[i * 4 + 3] = hash(i, 13); }
    g = new T.InstancedBufferGeometry(); g.index = qd.index; g.setAttribute('position', qd.attributes.position); g.setAttribute('s', new T.InstancedBufferAttribute(M, 4)); g.instanceCount = mn;
    X.mist = new T.Mesh(g, new T.ShaderMaterial({transparent: true, depthWrite: false, uniforms: Object.assign(shared('uN'), {uFrom: {value: 0}, uK: {value: 0}, uFrontB: {value: 0}}), vertexShader: HEAD + 'uniform float uFrom, uFrontB; attribute vec4 s; varying vec2 u; varying float vR; varying vec4 vS; void main(){ u = position.xy + .5; vR = s.y; float z = uFrom - s.x * 34.; float w = 15. + s.y * 9.; vec3 p = vec3((s.z - .5) * 15. + sin(uT * .06 + s.w * 6.) * 1.6, .85 + s.w * .8, z) + vec3(position.x * w, position.y * (2.5 + s.y * 1.5), 0.); vS = s; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
      fragmentShader: HEAD + 'uniform sampler2D uN; uniform float uK; varying vec2 u; varying vec4 vS; void main(){ float n = texture2D(uN, vec2(u.x * .55 + vS.z + uT * .006, u.y * .3 + vS.w)).r * .6 + texture2D(uN, vec2(u.x * 1.3 - uT * .01, u.y * .7 + vS.y)).g * .4; vec2 e = u * 2. - 1.; float k = (1. - smoothstep(.35, 1., abs(e.x))) * pow(max(0., 1. - e.y * e.y), 1.4); gl_FragColor = vec4(uFogC * 1.2, k * smoothstep(.12, .7, n) * .78 * uK);' + END + '}'})); X.mist.frustumCulled = false; X.mist.renderOrder = 2; scene.add(X.mist);
    // spray, sparks and splashes
    X.pP = new T.InstancedBufferAttribute(new Float32Array(PMAX * 4), 4).setUsage(T.DynamicDrawUsage); X.pC = new T.InstancedBufferAttribute(new Float32Array(PMAX * 4), 4).setUsage(T.DynamicDrawUsage); g = new T.InstancedBufferGeometry(); g.index = qd.index; g.setAttribute('position', qd.attributes.position); g.setAttribute('iP', X.pP); g.setAttribute('iC', X.pC); g.instanceCount = 0;
    X.parts = new T.Mesh(g, new T.ShaderMaterial({transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, vertexShader: 'attribute vec4 iP, iC; varying vec2 u; varying vec4 c; void main(){ u = position.xy * 2.; c = iC; vec4 v = viewMatrix * vec4(iP.xyz, 1.); v.xy += position.xy * iP.w; gl_Position = projectionMatrix * v; }', fragmentShader: 'varying vec2 u; varying vec4 c; void main(){ float r = dot(u, u); float k = smoothstep(1., .1, r); gl_FragColor = vec4(c.rgb * k, c.a * k); }'})); X.parts.frustumCulled = false; X.parts.renderOrder = 7; scene.add(X.parts);
    X.beam = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({transparent: true, depthWrite: false, depthTest: false, blending: T.AdditiveBlending, uniforms: {a: {value: new T.Vector3()}, b: {value: new T.Vector3()}, c: {value: new T.Vector3()}, k: {value: 0}, uCam: uni.uCam}, vertexShader: 'uniform vec3 a, b, uCam; varying vec2 u; void main(){ u = position.xy + .5; vec3 d = b - a, m = mix(a, b, u.x), s = normalize(cross(d, uCam - m)); gl_Position = projectionMatrix * viewMatrix * vec4(m + s * position.y * mix(.18, 1.3, u.x), 1.); }',
      fragmentShader: 'uniform vec3 c; uniform float k; varying vec2 u; void main(){ float e = 1. - abs(u.y * 2. - 1.); gl_FragColor = vec4(c * k * e * e * (.35 + .5 * u.x), 1.); }'})); X.beam.frustumCulled = false; X.beam.visible = false; X.beam.renderOrder = 5; scene.add(X.beam);
  }
  const PMAX = 150, parts = [];
  function burst(p, c, n, o = {}){ if (still || !live()) return; const [r, g, b] = rgb(c); for (let i = 0; i < n && parts.length < PMAX; i++) { const a = Math.random() * 6.283, s = (o.v || 2) * (.35 + Math.random() * .8), u = (o.up || 2.4) * (.45 + Math.random() * .75); parts.push({x: p[0] + (Math.random() - .5) * (o.w || .4), y: p[1], z: p[2] + (Math.random() - .5) * (o.w || .4), vx: Math.cos(a) * s + (o.dx || 0), vy: u, vz: Math.sin(a) * s * .7, r, g, b, a: o.a == null ? .75 : o.a, s: (o.s || .16) * (.6 + Math.random() * .8), t: 0, life: (o.life || .9) * (.7 + Math.random() * .5), g0: o.g == null ? 6.5 : o.g}); } wake(1800); }
  const splash = (x, z, k = 1) => { burst([x, .06, z], '#dfe9f2', Math.round(26 * k), {v: 1.9 * k, up: 3.5 * k, s: .24, w: 1, a: .7, life: 1}); burst([x, .06, z], '#b9cbdc', Math.round(14 * k), {v: 3 * k, up: 1.5, s: .32, w: .8, a: .45, life: 1.1}); };
  function stepParts(dt){
    let n = 0; const P = X.pP.array, C = X.pC.array; for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.t += dt; if (p.t >= p.life || p.y < -.05 && p.vy < 0) { parts.splice(i, 1); continue; } p.vy -= p.g0 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
    for (const p of parts) { const k = 1 - Math.pow(p.t / p.life, 2), i = n++ * 4; P[i] = p.x; P[i + 1] = p.y; P[i + 2] = p.z; P[i + 3] = p.s * (1 + p.t); C[i] = p.r * k * .8; C[i + 1] = p.g * k * .8; C[i + 2] = p.b * k * .8; C[i + 3] = p.a * k; }
    X.parts.geometry.instanceCount = n; X.parts.visible = n > 0; if (n) { X.pP.needsUpdate = X.pC.needsUpdate = true; }
  }
  const rings = [{x: 0, z: 0, r: 0, a: 0}, {x: 0, z: 0, r: 0, a: 0}]; let ringN = 0;
  function ripple(x, z, size = 5, ms = 1300, amp = .5, delay = 0){ const o = rings[ringN++ % 2]; run(ms, k => { o.x = x; o.z = z; o.r = .4 + size * ease.out(k); o.a = amp * (1 - k); }, () => { o.a = 0; }, delay); }

  // ---------- meshes with a mirrored twin under the water ----------
  const pairs = [];
  function twin(o, mat){ if (!mat) return; const m = o.isInstancedMesh ? new T.InstancedMesh(o.geometry, mat, o.instanceMatrix.count) : new T.Mesh(o.geometry, mat); if (o.isInstancedMesh) { m.instanceMatrix = o.instanceMatrix; } m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.frustumCulled = false; m.renderOrder = -20; scene.add(m); pairs.push([o, m]); }
  function add(g, mat, parent = scene, noTwin = false){ if (!g.attributes.glow) { const n = g.attributes.position.count, w = new T.Color('#d8b98a'); g.setAttribute('color', new T.Float32BufferAttribute(Array.from({length: n}, () => [w.r, w.g, w.b]).flat(), 3)); g.setAttribute('glow', new T.Float32BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('lamp', new T.Float32BufferAttribute(Array.from({length: n}, () => [-1, 0]).flat(), 2)); }
    const m = new T.Mesh(g, mat); m.frustumCulled = false; parent.add(m); if (!noTwin) twin(m, mat.userData.mirror); return m; }
  function inst(g, n, mat, parent, tinted = false){ if (tinted) g.setAttribute('tint', new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3).setUsage(T.DynamicDrawUsage)); const m = new T.InstancedMesh(g, mat, n); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; parent.add(m); twin(m, mat.userData.mirror); return m; }

  // ---------- light by hour: dusk 0 to deep night 1 ----------
  const PAL = {uZen: ['#2f2a5e', '#141a47', '#070b22'], uMid: ['#7b4a80', '#34386f', '#101a40'], uHor: ['#f59a78', '#8b6f9c', '#33507e'], uFogC: ['#94688c', '#514d80', '#1d2c54'], uDeep: ['#1b2350', '#101a3e', '#070e27'], uUp: ['#9a86b8', '#6d78ae', '#4a5f96'], uDn: ['#4b3252', '#2a2a4c', '#141a36'], uSunC: ['#ff9d6e', '#a08fd0', '#7f9fe0'], uRim: ['#ffb08c', '#a898d8', '#7f9cd8']}, STR = {uUp: .62, uDn: .55, uSunC: .85, uRim: .34};
  const palette = {}; function hour(n, dim, fog){
    const s = n * 2, i = s < 1 ? 0 : 1, f = s - i; for (const k in PAL) { const p = palette[k] || (palette[k] = PAL[k].map(h => new T.Color(h))); uni[k].value.copy(p[i]).lerp(p[i + 1], f).multiplyScalar((STR[k] || 1) * (1 - dim * (k === 'uFogC' || k === 'uHor' ? .34 : .3))); }
    if (fog > 0) { const g = uni.uFogC.value, l = (g.r + g.g + g.b) / 3; g.lerp(new T.Color(l * 1.25, l * 1.38, l * 1.6), .5 * fog); } uni.uNight.value = n; uni.uDim.value = dim; uni.uFogD.value = lerp(.0095, .0215, fog); 
  }

  // ---------- the boat's pose, from the held values alone ----------
  const LOSS = {                                                                      // where and how she comes to rest: x and z shifts, turn, lean, nose, depth. Always afloat, always upright enough to stand on
    reef: d => ({x: Math.sign(d || 1) * 4.05, z: 1.5, yaw: Math.sign(d || 1) * -.42, roll: Math.sign(d || 1) * -.24, nose: -.05, y: .06}), boat: () => ({x: null, z: 0, yaw: .7, roll: -.1, nose: 0, y: -.02}), past: () => ({x: 8.7, z: -3.6, yaw: -.75, roll: .12, nose: .06, y: .02}), short: () => ({x: null, z: 0, yaw: .3, roll: .03, nose: 0, y: -.02}),
    floats: () => ({x: null, z: 0, yaw: -.5, roll: .2, nose: -.03, y: -.2}), straps: () => ({x: null, z: 0, yaw: .35, roll: -.06, nose: 0, y: -.04}), crooked: d => ({x: d * U * 1.25, z: .4, yaw: Math.sign(d || 1) * -1, roll: Math.sign(d || 1) * -.16, nose: 0, y: -.03}), hard: () => ({x: null, z: -.4, yaw: -.12, roll: .07, nose: -.2, y: -.08}), home: () => ({x: null, z: -.5, yaw: .16, roll: 0, nose: 0, y: 0})};
  const SHORT = 2.7, P = {x: 0, y: 0, z: 0, yaw: 0, roll: 0, nose: 0};                // SHORT: she pulls up this far before a boat in the way
  function planePose(){
    if (X.view && X.view.plane) return Object.assign(P, X.view.plane); const t = still ? 0 : time, fly = 1 - R.over, bob = Math.sin(t * 1.35) * .07 + Math.sin(t * 2.1 + 1) * .03, h = ease.io(clamp(R.hm));
    P.x = R.dx * U; P.z = zAt(R.r) + R.hold; P.y = .92 - .04 * Math.min(5, R.r) + bob + R.hop; P.yaw = Math.sin(t * .6) * .025; P.roll = R.bank + Math.sin(t * .9) * .03 + R.gust * Math.sin(t * 9) * .12; P.nose = R.nose + Math.sin(t * 1.1) * .012;
    if (R.over > 0) { const e = (LOSS[how] || LOSS.short)(D.drift), k = R.over, dn = ok ? ease.io(clamp(k / .5)) : ease.in(clamp(k / .34)), go = ease.out(clamp(k / .62)), bump = Math.exp(-clamp((k - (ok ? .5 : .34)) * 9, 0, 9)) * (k > (ok ? .5 : .34) ? 1 : 0), fl = Math.sin(t * 1.2) * .03;
      if (e.x != null) P.x = lerp(P.x, e.x, go); P.z += e.z * go; P.yaw = lerp(P.yaw, e.yaw, go); P.roll = lerp(P.roll, e.roll + Math.sin(t * 1.05) * .025, go) + bump * Math.sin(k * 60) * (ok ? .02 : .1); P.nose = lerp(P.nose, e.nose, go) + (ok ? .05 * Math.sin(clamp(k / .5) * Math.PI) : 0); P.y = lerp(P.y, e.y + fl, dn) + bump * Math.abs(Math.sin((k - .34) * 26)) * (ok ? .06 : how === 'hard' ? .55 : .22); }
    if (h > 0) { const hx = -.35, hz = HZ - .1; P.x = lerp(P.x, hx, h); P.z = lerp(P.z, hz, h); P.y = lerp(P.y, .02 + Math.sin(t * 1.1) * .035, h) + Math.sin(h * Math.PI) * 1.2; P.yaw = lerp(P.yaw, 1.12, h); P.roll = lerp(P.roll, Math.sin(t * .9) * .03, h); P.nose = lerp(P.nose, Math.sin(t * .7) * .012, h) + Math.sin(h * Math.PI) * .12; }
    return P;
  }
  let M4, V3, Q4, E3, S3, spinA = 0, spinB = .8, runW = 0;
  const put = (I, i, x, y, z, rx, ry, rz, s, sy) => { M4.compose(V3.set(x, y, z), Q4.setFromEuler(E3.set(rx, ry, rz)), S3.set(s, sy == null ? s : sy, s)); I.setMatrixAt(i, M4); };

  function pushFrame(dt){                                                             // R and time -> the scene
    const p0 = planePose(); pan = R.over > 0 ? p0.x * (how === 'past' ? .7 : .48) : 0; const t = time, c = pose(), h = ease.io(clamp(R.hm)); cam.position.set(c.x, c.y, c.z); cam.quaternion.setFromEuler(E3.set(c.pitch, c.yaw, 0, 'YXZ')); E3.order = 'XYZ'; cam.updateMatrixWorld();
    const nr = .3, k = nr / c.f; cam.projectionMatrix.makePerspective(-c.cx * k, (W - c.cx) * k, c.cy * k, -(H - c.cy) * k, nr, 260); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    uni.uT.value = t; uni.uCam.value.copy(cam.position); uni.uHm.value = h; X.sky.material.uniforms.uInv.value.copy(cam.projectionMatrixInverse); X.sky.material.uniforms.uRot.value.copy(cam.matrixWorld); X.water.position.set(c.x, 0, c.z - 90);
    hour(lerp(R.night, .1, h), R.dim * (1 - h), R.fog * (1 - h));
    const p = planePose(), pl = X.plane; pl.position.set(p.x, p.y, p.z); pl.rotation.set(p.nose, p.yaw, p.roll, 'YXZ'); pl.updateMatrixWorld();
    uni.uReach.value = Math.round(R.r); uni.uOut.value = R.out; uni.uPz.value = p.z; uni.uPulse.value.set(p.z + 4 - R.pulse * 62, R.pulse > 0 && R.pulse < 1 ? 1.3 * Math.sin(Math.PI * R.pulse) : 0);
    const lanK = (1 - R.out) * (1 - .3 * R.dim * (1 - h)) * (1 + R.flash * .8) * (still ? 1 : 1 + .05 * Math.sin(t * 7) * Math.sin(t * 3.1)); V3.set(...X.nose).applyMatrix4(pl.matrixWorld); const lx = V3.x, ly = V3.y, lz = V3.z; uni.uLan.value.set(lx, ly, lz, lanK); uni.uLanC.value.set(1, .56, .24);
    X.paintOwn.uniforms.uGlow.value = X.paintCrew.uniforms.uGlow.value = lerp(1, .16, R.out) * (X.view && X.view.glow || 1); if (X.paintOwn.userData.mirror) X.paintOwn.userData.mirror.uniforms.uGlow.value = lerp(1, .16, R.out);
    const wet = Math.max(sm(.86, 1, h), clamp((R.over - .3) * 5)), L = p; uni.uHull.value.set(L.x, L.z, wet, L.yaw); uni.uWash.value = (1 - wet) * (.32 + .5 * R.surge) * (1 - h); uni.uDx.value = R.dx; uni.uDrift.value = R.dx; uni.uOkay.value = R.okay; uni.uGust.value = R.gust;
    const zEnd = zAt(Math.min(D.end, R.r + R.look)) - (R.r + R.look >= D.end ? 3 : 1.6); uni.uBeam.value.set(p.x, p.z - 2.6, zEnd, (1 - h) * (1 - R.over) * (R.r >= D.end - .05 ? 0 : 1)); rings.forEach((o, i) => uni.uRings.value[i].set(o.x, o.z, o.r, o.a));
    X.scale.position.z = zAt(R.r) + 2.05; X.scale.visible = h < .98 && R.over < .9 && !X.view;
    // moving parts of the boat
    const j = still ? 0 : 1; for (let i = 0; i < 4; i++) { const f = R['fl' + i]; put(X.float, i, FLOATX[i], 1.33 - (1 - f) * .05, lerp(-1.06, -.6, f), (1 - f) * -1.42, 0, 0, lerp(.6, 1, f)); }
    const spill = how === 'straps' ? sm(.3, .75, R.over) : 0; for (let i = 0; i < 5; i++) { const s = R['st' + i], [x, y, z] = SACKS[i], show = i < D.strapsMax ? 1 : 0, w = (1 - s) * j, a = i * 2.4 + 1; let sx = x * (1 + .12 * (1 - s)), sy = y + (1 - s) * .07 + w * Math.abs(Math.sin(t * 2.3 + i)) * .025, sz = z, rz = w * Math.sin(t * 1.9 + i * 1.7) * .13 + (1 - s) * x * -.7;
      if (spill && s < .5) { sx = lerp(sx, Math.cos(a) * (1.5 + i * .25), spill); sz = lerp(sz, Math.sin(a) * 1.9 + .6, spill); sy = lerp(sy, .05 - p.y + Math.sin(t * 1.4 + i) * .03, spill) + Math.sin(spill * Math.PI) * .8; rz = lerp(rz, 1.3, spill); }
      put(X.sack, i, sx, sy, sz, 0, i * 1.3, rz, show * (1 - .05 * s)); put(X.strap, i, sx, sy, sz, 0, .12 * i, 0, show * (s > .01 ? lerp(1.7, 1, s) : 0)); }
    const up = sm(.72, .95, R.over), hail = up * j; for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; put(X.crew, i, lerp(s * .24, s * .42, up), lerp(.66, 1.62, up) + hail * Math.abs(Math.sin(t * (ok ? 5 : 2.6) + i)) * (ok ? .1 : .03), lerp(.27, -.62, up), 0, lerp(0, Math.PI * .9 + s * .3, up) + (1 - up) * .06 * Math.sin(t * .8 + i * 2), hail * Math.sin(t * 3 + i) * .12, lerp(1, 1.18, up)); }
    const air = (1 - h) * (1 - sm(.3, .5, R.over)), sa = air * (17 + 16 * R.spinA + 14 * R.surge), sb = air * (17 + 16 * R.spinB + 14 * R.surge); if (still) { spinA = .5; spinB = .9; } else { const d = Math.min(dt, .08); spinA += sa * d; spinB += sb * d; } if (spinA > 1e4) spinA -= 1e4; if (spinB > 1e4) spinB -= 1e4;
    put(X.prop, 0, -.98, 1.68, -1.37, 0, 0, spinA, 1); put(X.prop, 1, .98, 1.68, -1.37, 0, 0, -spinB, 1); X.disc.forEach((d, i) => { d.material.uniforms.k.value = air * (.75 + .9 * (i ? R.spinB : R.spinA) + .3 * R.surge); d.material.uniforms.a.value = (i ? -spinB : spinA) * .13; d.visible = air > .02; });
    [X.float, X.sack, X.strap, X.crew, X.prop].forEach(o => { o.instanceMatrix.needsUpdate = true; }); X.rope.visible = h > .97;
    // fishing boats
    const n = {l: 0, m: 0, h: 0}, okc = rgb('#7bffd6'); gn = 0;
    for (const f of fixed) { const lit = litAt(f[6], f[2]); if (Math.abs(f[2] - c.z) > 100 || f[2] > c.z + 1) continue; const fl = still ? 1 : 1 + .07 * Math.sin(t * 5.1 + f[0] * 3 + f[2]) * Math.sin(t * 2.3 + f[2]); glow(f[0], f[1], f[2], f[3], f[4] * lit * fl, f[5], f[7]); }
    for (const b of boats) { const I = X.boat[b.s]; if (!I || n[b.s] >= BMAX) continue; const i = n[b.s]++, d = Math.hypot(c.y, c.z - b.z), s = (1 + .62 * clamp((d - 19) / 46)) * b.a, bb = still ? 0 : Math.sin(t * 1.25 + b.ph) * .035, rl = still ? 0 : Math.sin(t * .95 + b.ph * 2) * .035;
      const near = b.r > R.r - .4 && b.r <= R.r + R.look + .4 ? 1 : 0, dm = b.r > R.r + R.look + .4 ? .5 : 1, pu = still || !near ? 1 : 1 + .09 * Math.sin(t * 2.4 + b.ph), kk = dm * pu * (1 - .75 * R.out); put(I, i, b.x, bb, b.z, 0, b.leave ? b.leave * .55 : b.face * .12, rl, s);
      const sc = rgb(SIGC[b.s]), g = b.ok, a = I.geometry.attributes.tint.array, cc = [lerp(sc[0], okc[0], g), lerp(sc[1], okc[1], g), lerp(sc[2], okc[2], g)]; a[i * 3] = kk * lerp(1, .5, g * (b.s === 'l' ? 0 : 1)); a[i * 3 + 1] = kk * (1 + .15 * g); a[i * 3 + 2] = kk * lerp(1, .8, g);
      const w = I.userData.at; glow(b.x + w[0] * s, w[1] * s + bb, b.z + w[2] * s, cc, 1.05 * kk * b.a * (1 + b.ok * .6), 1.35 * s * (1 + g * .5), 1.5); }
    for (const k2 in X.boat) { const I = X.boat[k2]; I.count = n[k2]; I.instanceMatrix.needsUpdate = true; I.geometry.attributes.tint.needsUpdate = true; }
    // the boat's own lamps
    glow(lx, ly, lz, rgb('#ff9238'), 1.25 * lanK, 1.35 + R.flash * .6, 1.4); const wl = (1 - R.out) * .5; for (const s of [-1, 1]) { V3.set(s * .85, 1.5, -.5).applyMatrix4(pl.matrixWorld); glow(V3.x, V3.y, V3.z, rgb('#ffa650'), wl * .8, 1.5, .5); V3.set(s * 1.86, 1.42, -.6).applyMatrix4(pl.matrixWorld); glow(V3.x, V3.y, V3.z, rgb(s < 0 ? COL.helm : COL.spark), (1 - R.out) * (.6 + R.okay * .6), .55, .6); }
    if (R.pop > .01) for (const s of [-1, 1]) { V3.set(s * .24, 1, .3).applyMatrix4(pl.matrixWorld); glow(V3.x, V3.y, V3.z, rgb(s < 0 ? COL.helm : COL.spark), R.pop, .8, 0); }
    if (R.over > .7) { const u = sm(.7, .95, R.over); V3.set(0, 2.05, -.62).applyMatrix4(pl.matrixWorld); glow(V3.x, V3.y, V3.z, rgb('#ffbe70'), u * (ok ? .4 : 1.1), ok ? .9 : 1.2, .8); }       // the crew hold up a light: everyone is fine
    if (ok && R.over > .45) { const u = sm(.45, 1, R.over); for (let i = 0; i < 26; i++) { const sp = .035 + hash(i, 5) * .03, k2 = (hash(i, 6) + (still ? .35 : t * sp)) % 1, y = .8 + k2 * 11, x = (hash(i, 7) - .5) * 13 + Math.sin(t * .3 + i) * .5 * j, z = p.z - 1.5 - hash(i, 8) * 9; glow(x, y, z, rgb(i % 5 ? '#ffa347' : COL.spark), u * 1.1 * Math.sin(Math.PI * Math.min(1, k2 * 1.15 + .04)), .62, k2 < .4 ? .6 : 0); glow(x, y, z, rgb(i % 5 ? '#ffc777' : '#c9fff0'), u * 2.6 * Math.sin(Math.PI * Math.min(1, k2 * 1.15 + .04)), .19, 0); } }
    X.halo.geometry.instanceCount = X.glint.geometry.instanceCount = gn; X.gP.needsUpdate = X.gC.needsUpdate = true;
    // air
    const wd = Math.sin(t * .21) * .1 * j, dir = X.windDir || 1; uni.uWind.value.set(dir * (.62 + .22 * R.gusty + .5 * R.gust + wd), dir); if (!still) runW = (runW + dt * (.075 + .05 * R.gusty + .5 * R.gust + .22 * R.surge)) % 1000; const wu = X.wind.material.uniforms; wu.uRun.value = still ? .35 : runW; wu.uBase.value = zAt(R.r); wu.uFast.value = R.surge; X.wind.visible = h < .95;
    X.mist.material.uniforms.uFrom.value = zAt(Math.min(5, R.r + R.look)) - 2.4; X.mist.material.uniforms.uK.value = R.fog * (1 - h); X.mist.visible = R.fog * (1 - h) > .02; X.beam.visible = R.beam > .01; X.beam.material.uniforms.k.value = R.beam; X.beam.material.uniforms.a.value.set(lx, ly, lz);
    scene.updateMatrixWorld(); if (q > 0) for (const [o, m] of pairs) { m.visible = o.visible && !(o === X.rope); m.matrixWorld.copy(o.matrixWorld); const e = m.matrixWorld.elements; e[1] = -e[1]; e[5] = -e[5]; e[9] = -e[9]; e[13] = -e[13]; if (m.isInstancedMesh) m.count = o.count; } else for (const [, m] of pairs) m.visible = false;
    if (onMove) { const s = [c.x, c.y, c.z, c.f, c.cx, c.cy].map(v => v.toFixed(3)).join(); if (s !== X.seen || now() - X.told > 250) { X.seen = s; X.told = now(); try { onMove(); } catch (_) {} } }
  }

  // ---------- loop ----------
  let judged = 0, sum = 0, skip = 20, drawn = 0, hot = 0;
  function start(){ if (!live() || raf) return; clearTimeout(nap); nap = 0; last = 0; skip = 20; sum = judged = 0; lively = now(); raf = requestAnimationFrame(frame); }
  function stop(){ if (raf) cancelAnimationFrame(raf); clearTimeout(nap); raf = nap = 0; }
  function frame(t){ raf = 0; if (!live()) return; picture(t); next(); }
  function next(){                                                                    // when to draw again: at the next frame, after a nap, or not before something happens
    if (raf || nap) return; if (dirty || acting()) { raf = requestAnimationFrame(frame); return; }
    const e = every(); if (e) nap = setTimeout(() => { nap = 0; due = true; raf = requestAnimationFrame(frame); }, Math.max(0, e - 5 - (performance.now() - drawnAt)));
    else nap = !still && now() - lively < NAPAT ? setTimeout(() => { nap = 0; next(); }, 1000) : -1;      // at rest only because of a menu: look now and then whether it has gone
  }
  function picture(t){
    const gap = t - last; if (last && gap < 12) return;                               // 60 a second is plenty on a 120 Hz screen
    const act = acting(), e = every(); if (!act && !dirty && (!e || !due && last && gap < e - 4)) return; due = false; drawnAt = performance.now();
    const dt = !last || !act && gap > 250 ? .016 : Math.min(act ? .05 : .12, gap / 1000); judge(gap, act); last = t; dirty = false; draw(dt);
  }
  let dirty = true;
  function judge(gap, act){                                                           // only ever lowers, and only from steady running
    if (level !== 'auto' || !act || q === 0) { skip = Math.max(skip, 4); return; } if (skip > 0) { skip--; return; } if (gap > 250) return;
    sum += gap; if (++judged < 45) return; const avg = sum / judged; sum = judged = 0; if (avg > 21) { if (++hot >= 2) { hot = 0; setQ(q - 1); } } else hot = 0;
  }
  function draw(dt){ time = still ? 0 : (time + dt) % 3600; tick(now()); try { pushFrame(dt); stepParts(dt); gl.render(scene, cam); drawn++; } catch (e) { if (!X.err) { X.err = e; console.warn('WORLD', e); } } }
  function setQ(n){ q = n; dpr = Math.min(self.devicePixelRatio || 1, [1.25, 1.5, 2][q]); if (gl && !lost) { gl.setPixelRatio(dpr); gl.setSize(W, H, false); } skip = 20; dirty = true; wake(200); }
  function measure(){ const w = (canvas && canvas.clientWidth) || self.innerWidth || W, h = (canvas && canvas.clientHeight) || self.innerHeight || H; if (w === W && h === H) return false; W = w; H = h; return true; }

  // ---------- what the page calls ----------
  function init(cv, o = {}){
    if (ready || lost) { if ('still' in o) setStill(o.still); if (o.gfx) gfx(o.gfx); return ready; }
    canvas = cv || document.getElementById('world'); still = !!o.still; onMove = o.onMove || null; covered = o.covered || covered; level = o.gfx || 'auto'; T = self.THREE; measure(); if (!T || !canvas) return false;
    try { gl = new T.WebGLRenderer({canvas, antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance'}); } catch (_) { gl = null; return false; }
    try {
      gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.22; gl.setClearColor(0x0b1026, 1); gl.info.autoReset = true; scene = new T.Scene(); cam = new T.Camera(); cam.matrixAutoUpdate = true; M4 = new T.Matrix4(); V3 = new T.Vector3(); Q4 = new T.Quaternion(); E3 = new T.Euler(); S3 = new T.Vector3(); makeUniforms();
      const pm = (own, def) => { const a = paintMat(false, own), b = paintMat(true, own); if (def) { a.defines = {TINTED: 1}; b.defines = {TINTED: 1}; } a.userData.mirror = b; return a; }; X.paint = pm(false); X.paintOwn = pm(true); X.paintTint = pm(false, true); X.paintCrew = pm(true);
      X.paintCrew.vertexShader = X.paintCrew.vertexShader.replace('attribute vec2 lamp;', 'attribute vec2 lamp; attribute vec3 tint;').replace('vC = color;', 'vC = color.r > .99 ? tint : color;'); X.paintCrew.userData.mirror.vertexShader = X.paintCrew.userData.mirror.vertexShader.replace('attribute vec2 lamp;', 'attribute vec2 lamp; attribute vec3 tint;').replace('vC = color;', 'vC = color.r > .99 ? tint : color;');
      makeSky(); makeScenery(); makePlane(); makeBoats(); makeWater(); makeGlows(); makeExtras();
    } catch (e) { console.warn('WORLD', e); try { gl.dispose(); } catch (_) {} gl = null; return false; }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; stop(); settle(); });
    canvas.addEventListener('webglcontextrestored', () => { lost = false; dirty = true; setQ(q); start(); });
    for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel']) self.addEventListener(e, touched, {passive: true, capture: true});
    document.addEventListener('visibilitychange', () => { if (document.hidden) { stop(); settle(); } else { dirty = true; start(); } });
    ready = true; setQ(level === 'low' ? 0 : 2); apply(D, true); start(); return true;
  }
  function gfx(l){ level = l === 'low' || l === 'high' ? l : 'auto'; hot = 0; setQ(l === 'low' ? 0 : 2); }
  function setStill(v){ v = !!v; if (v !== still) { still = v; settle(); parts.length = 0; dirty = true; } }
  function resize(){ measure(); if (gl && !lost) { gl.setPixelRatio(dpr); gl.setSize(W, H, false); } dirty = true; wake(200); }
  function pause(v){ paused = !!v; if (paused) { stop(); settle(); } else { dirty = true; start(); } }

  function apply(m, quiet){                                                           // R goes to where D says, at once or gently
    const ms = quiet ? 0 : 620; if (quiet) PASSING.forEach(k => { tw.delete(k); R[k] = 0; }); const has = t => D.tw.includes(t);
    to('r', D.pos, ms); to('hold', D.over && D.over.how === 'boat' ? SHORT : 0, ms); to('dx', clamp(D.drift, -4.3, 4.3), ms); to('night', nightOf(D), ms ? 1200 : 0); to('dim', has('dim') ? 1 : 0, ms); to('fog', has('fog') ? 1 : 0, ms); to('gusty', has('gust') ? 1 : 0, ms); to('look', D.look, ms);
    for (let i = 0; i < 4; i++) to('fl' + i, i < D.floats ? 1 : 0, ms); for (let i = 0; i < 5; i++) to('st' + i, i < D.straps ? 1 : 0, ms);
    if (D.over) { if (!tw.has('over') && R.over !== 1 || quiet || how !== D.over.how) { how = D.over.how; ok = !!D.over.ok; to('over', 1, quiet ? 0 : 2600, ease.lin); to('out', ok ? 0 : .94, quiet ? 0 : 1700, ease.io, quiet ? 0 : 900); to('dol', 1, quiet ? 0 : 2000); } } else { how = null; ok = false; to('over', 0, 0); to('out', 0, 0); to('dol', 0, ms); }
    setBoats(D.boats, quiet || still); dirty = true;
  }
  function sync(m, o = {}){
    if (!m) return; const old = D, b = blank(), quiet = !!o.quiet || still || !live() || R.hm > .5;
    if (quiet) { settle(false); X.windDir = 1; parts.length = 0; rings.forEach(r => { r.a = 0; }); } else release();      // a gentle sync lets the last splash finish; everything that lasts is steered to the new state
    D = {tier: clamp(num(m.tier, 1), 0, 4), end: clamp(num(m.end, 5), 1, 5), pos: 0, boats: b.boats.map((_, i) => String((m.boats || [])[i] || '')), drift: num(m.drift), bell: num(m.bell), bells: num(m.bells, 6) || 6, look: num(m.look, 3) || 3, floats: clamp(count(m.floats), 0, 4), straps: clamp(count(m.straps), 0, 5), strapsMax: clamp(num(m.strapsMax, 4), 1, 5), tw: Array.isArray(m.tw) ? m.tw.slice() : [], over: m.over ? {ok: !!m.over.ok, how: m.over.how || 'short'} : null};
    D.pos = clamp(num(m.pos), 0, D.end); /* overshooting is told by over.how */ fresh = {fl: D.floats > old.floats, st: D.straps > old.straps}; const flip = old.over && (!D.over || old.over.how !== D.over.how); if (flip) { R.over = 0; R.out = 0; } if (ready) apply(D, quiet); else { R.r = D.pos; } if (o.quiet) fresh = {}; /* a quiet sync is a new start: what plays next is news */
    if (!live()) dirty = true;
  }
  // Each effect knows where it starts, so it looks right whether the page calls play() before sync() or after.
  const FX = {
    wings(f){ const d = num(f.d), a = clamp(num(f.drift), -4.3, 4.3), from = a - d; D.drift = num(f.drift);
      if (d) { to('dx', a, 950, ease.io, 90, Math.abs(R.dx - a) > .05 ? R.dx : from); wave('bank', -Math.sign(d) * (.2 + .07 * Math.min(4, Math.abs(d))), 1150); const s = Math.sign(d); run(700, () => {}, () => burst([a * U + s * 1.4, .1, zAt(R.r)], '#dbe6f0', 10, {v: .8, up: 1.6, dx: s * 1.2, s: .18, a: .5}), 0); return 1250; }
      wave('okay', 1, 900); wave('bank', .1, 800, 0, k => Math.sin(k * 9) * (1 - k)); return 850; },
    props(f){ const n = num(f.n); wave('spinA', 1, 900); wave('spinB', 1, 900); if (!n) { wave('hop', .38, 1200); ripple(R.dx * U, zAt(R.r), 3.6, 1200, .55); ripple(R.dx * U, zAt(R.r), 3.6, 1100, .4, 300); return 1150; } if (n > 1) wave('surge', .7, 1500); return n > 1 ? 480 : 420; },
    move(f){ const a = clamp(num(f.to), 0, D.end), st = R.r < a - .05 ? R.r : a - 1; D.pos = a; to('r', a, 1080, ease.io, 0, st); to('hold', D.boats[a] ? SHORT : 0, 1000); wave('nose', -.13, 1000); if (!tw.has('surge')) wave('surge', .55, 1200); wave('hop', .12, 1050); return 1120; },
    clear(f){ const r = num(f.r), s = String(f.s || 'l'), key = r + s, g = fresh.gone || []; let b; const gi = g.indexOf(key);
      if (gi >= 0) { g.splice(gi, 1); b = addBoat(r, s); } else { b = takeBoat(r, s); if (D.boats[r]) D.boats[r] = D.boats[r].replace(s, ''); } if (!b) return 0;
      if (still || !live()) { drop(b); return 200; } const sd = b.x < -.4 ? -1 : b.x > .4 ? 1 : b.face, x0 = b.x, z0 = b.z, w = X.boat[s].userData.at, sc = rgb(SIGC[s]); b.leave = sd; b.leaveK = 0; X.beam.material.uniforms.b.value.set(b.x + w[0], w[1] * 1.2, b.z + w[2]); X.beam.material.uniforms.c.value.set(...sc);
      wave('beam', 1.1, 620, 0, k => k < .5 ? Math.abs(Math.sin(k * 12.6)) : (1 - k) * 2); wave('flash', 1, 700); run(400, k => { b.ok = k; }, null, 280); run(1130, k => { const e = ease.in(k); b.x = lerp(x0, sd * 9.2, e); b.z = z0 - Math.sin(k * 1.5) * 1.1; b.a = 1 - sm(.72, 1, k); }, () => drop(b), 430); return 1560; },
    late(f){ const r = clamp(num(f.r), 0, 5), s = String(f.s || 'l'), c = fresh.came || [], i = c.indexOf(r + s); let b; if (i >= 0) { c.splice(i, 1); b = takeBoat(r, s); } else { b = addBoat(r, s); D.boats[r] = (D.boats[r] || '') + s; } if (!b || still || !live()) return 200;
      const x1 = b.x, z1 = b.z, sd = x1 >= 0 ? 1 : -1; b.x = sd * 9; run(1350, k => { const e = ease.out(k); b.x = lerp(sd * 9, x1, e); b.z = z1 - (1 - e) * 1.2; b.a = sm(0, .25, k); }, () => { b.x = x1; b.z = z1; b.a = 1; }); ripple(x1, z1, 3, 900, .4, 600); return 1400; },
    gust(f){ X.windDir = num(f.g, 1) < 0 ? -1 : 1; wave('gust', 1, 1400); wave('bank', X.windDir * -.14, 1300, 0, k => Math.sin(k * 10) * (1 - k)); return 1350; },
    bell(f){ D.bell = num(f.n); to('night', nightOf(D), 1400); if (!still && live()) { R.pulse = 0; tw.set('pulse', {t0: now(), ms: 1300, a: 0, b: 1, e: ease.lin, done: () => { R.pulse = 0; }}); wake(1600); } ripple(R.dx * U, zAt(R.r) - 1, 7, 1300, .45); return 1250; },
    roll(){ wave('pop', 1, 620); wave('hop', .16, 620); V3 && [-1, 1].forEach(s => burst([R.dx * U + s * .25, planePose().y + 1, zAt(R.r) + .3], s < 0 ? COL.helm : COL.spark, 5, {v: .7, up: 2.4, s: .13, a: 0, life: .7})); return 640; },
    put(f){ const w = f.w === 'B' ? 1 : -1, c = w < 0 ? COL.helm : COL.spark, y = planePose().y, x = R.dx * U, z = zAt(R.r), sp = (px, py, pz, n = 7) => burst([x + px, y + py, z + pz], c, n, {v: .7, up: 1.3, s: .12, a: 0, life: .6, g: 2.5});
      if (f.s === 'w') { wave('bank', w * -.13, 620); sp(w * 1.7, 1.4, -.6); return 560; } if (f.s === 'p') { wave(w < 0 ? 'spinA' : 'spinB', 1, 800); sp(w * .98, 1.7, -1.4); return 560; }
      if (f.s === 'l') { wave('flash', .8, 520); return 380; }
      if (f.s === 'f') { const i = fresh.fl ? D.floats - 1 : D.floats; fresh.fl = false; if (i >= 0 && i < 4) { D.floats = Math.max(D.floats, i + 1); to('fl' + i, 1, 760, ease.back, 0, 0); sp(FLOATX[i], .5, -.6, 5); wave('hop', -.06, 700); } return 820; }
      if (f.s === 's') { const i = fresh.st ? D.straps - 1 : D.straps; fresh.st = false; if (i >= 0 && i < 5) { D.straps = Math.max(D.straps, i + 1); to('st' + i, 1, 640, ease.back, 0, 0); sp(SACKS[i][0], .9, SACKS[i][2], 6); } return 720; }
      if (f.s === 'o') { burst([x + w * 1.1, y + .6, z + .9], '#f5ead2', 1, {v: .3, up: 1.6, dx: w, s: .3, a: .9, life: .8}); run(420, () => {}, () => { splash(x + w * 1.7, z + .9, .4); ripple(x + w * 1.7, z + .9, 1.5, 800, .5); }); return 780; }
      wave('pop', .7, 420); return 420; },
    over(f){ how = f.how || 'short'; ok = !!f.ok; D.over = {ok, how}; if (how === 'past') { D.pos = D.end; to('r', D.end, 700); } if (how === 'boat') to('hold', SHORT, 500); to('over', 1, 3100, ease.lin, 0, 0); to('dol', 1, 2300); 
      const at = k => { const s = R.over; R.over = k; const p = planePose(), o = [p.x, p.z]; R.over = s; return o; };
      if (ok) { to('out', 0, 0); run(1550, () => {}, () => { const [x, z] = at(.5); splash(x, z + .4, .55); ripple(x, z, 6, 1500, .5); ripple(x, z, 6, 1500, .35, 350); }); run(2000, () => {}, () => wave('okay', 1, 1000)); if (!still && live()) { R.pulse = 0; tw.set('pulse', {t0: now() + 1700, ms: 1500, a: 0, b: 1, e: ease.lin, done: () => { R.pulse = 0; }}); } }
      else { to('out', .94, 1900, ease.io, 1000, 0); run(1050, () => {}, () => { const [x, z] = at(.36); splash(x, z, 1.25); ripple(x, z, 6, 1400, .8); ripple(x, z, 5, 1400, .5, 300); }); if (how === 'reef' || how === 'hard' || how === 'crooked') run(1500, () => {}, () => { const [x, z] = at(.5); splash(x, z - .6, .7); }); }
      return 3400; }
  };
  function play(f){
    if (!ready || !f || !FX[f.k]) return Promise.resolve(); let ms = 0; try { ms = FX[f.k](f) || 0; } catch (e) { console.warn('WORLD', f.k, e); } dirty = true; return ms ? wait(Math.min(ms, f.k === 'over' ? 3500 : 1600)) : Promise.resolve();
  }
  function rush(){ if (!ready) return; settle(); parts.length = 0; rings.forEach(r => { r.a = 0; }); dirty = true; }
  const go = (v, ms) => { if (!ready) { R.hm = v; return Promise.resolve(); } to('hm', v, ms, ease.lin); dirty = true; return ms > 0 && !still ? wait(ms) : Promise.resolve(); };
  const stirs = f => (...a) => { const r = f(...a); if (dirty) wake(0); return r; };  // what a call changed is drawn at once, also when the picture was at rest
  return {init, gfx, resize, pause, sync: stirs(sync), play: stirs(play), rush: stirs(rush), home: stirs((ms = 0) => go(1, ms)), board: stirs((ms = 0) => go(0, ms)), reachAt,
    // extras, all optional: the free part of the page to frame the channel in (or null for the usual), reduced motion on or off later, the signal colours
    frame(a){ area = a && a.w > 40 && a.h > 40 ? {x: +a.x || 0, y: +a.y || 0, w: +a.w, h: +a.h} : null; dirty = true; wake(200); }, still: stirs(setStill), SIGC, get ok(){ return ready && !lost; }, get quality(){ return ['low', 'mid', 'high'][q]; },
    _t: {R, get D(){ return D; }, tw, boats, parts, get plays(){ return plays.length; }, get drawn(){ return drawn; }, get err(){ return X.err; }, get gl(){ return gl; }, info: () => gl && {calls: gl.info.render.calls, tris: gl.info.render.triangles, geos: gl.info.memory.geometries, tex: gl.info.memory.textures, progs: gl.info.programs.length}, step(dt = .016){ if (ready && !lost) draw(dt); }, setTime(t){ time = t; }, age(ms){ lively = now() - ms; }, get time(){ return time; }, clock(t){ clock = t; }, view(v){ X.view = v; }}};
})();
