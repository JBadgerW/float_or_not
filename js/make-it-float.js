/* Make It Float: a buoyancy simulation about mass vs. volume.
 *
 * Every object is made of the same 100 cm³ of material. The slider sets the
 * object's TOTAL volume (linearly, in cm³); the extra volume is a sealed, empty
 * void in the middle, a scaled-down copy of the outer shape. The mass never
 * changes as the object grows, so its average density m ÷ V falls, and past
 * V = m ÷ ρ_liquid it floats. Because the volume (not the radius) is linear in
 * the slider, the object's size grows like a real 3-D object: as the cube root.
 *
 * The scene, tank, liquid waves and splash effects match the Float or Sink? game
 * (js/app.js), copied here so that the game itself stays untouched.
 * Plain script (no modules) so it also works when opened from the file system.
 */
(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // Scene constants (logical canvas pixels), same as the game
  // ---------------------------------------------------------------------------
  const W = 800, H = 560;
  const TANK = { l: 60, r: 740, top: 140, bottom: 530, wall: 8 };
  const INNER = { l: TANK.l + TANK.wall, r: TANK.r - TANK.wall, bottom: TANK.bottom - TANK.wall };
  const SURF = 280;          // resting liquid surface
  const RAIL_Y = 18;         // crane rail
  const HANG_GAP = 50;       // object bottom sits this far above the surface while hanging
  const G = 1300;            // "slow-motion" gravity, px/s²
  const CA = 0.5;            // added-mass coefficient
  const SUBSTEP = 1 / 240;
  const X0 = 400;            // where the object hangs
  // The hand: dragging the object pulls on it like a stiff spring from the grab point to the pointer.
  const HAND_W2 = 22;        // spring stiffness per unit mass (1/s²): a sinker hangs ~60 px below the pointer in air
  const HAND_ZETA = 0.8;     // damping ratio, so the object follows without swinging
  const HAND_MAX = 240;      // longest pull (px): the hand's force has a limit

  // ---------------------------------------------------------------------------
  // The experiment
  // ---------------------------------------------------------------------------
  const V_MAT = 100;         // cm³ of material in every object
  const V_MIN = 100, V_MAX = 2500;
  const PX_PER_CM = 9;       // drawing scale: the biggest object is about 16 cm across
  const NEUTRAL = 0.0005;    // |ρ_avg/ρ_liquid − 1| below this counts as neutrally buoyant

  const LIQUIDS = {
    water: {
      name: 'Fresh water', rho: 1.00, shown: '1.00',
      top: 'rgba(130,195,245,0.42)', bot: 'rgba(25,95,195,0.62)',
      line: 'rgba(235,248,255,0.95)', ghost: 'rgba(255,255,255,0.6)', drop: 'rgba(150,205,250,0.9)',
      bubbles: true,
    },
    sea: {
      name: 'Sea water', rho: 1.025, shown: '1.025',
      top: 'rgba(110,200,185,0.48)', bot: 'rgba(15,85,115,0.72)',
      line: 'rgba(225,255,245,0.95)', ghost: 'rgba(255,255,255,0.6)', drop: 'rgba(130,210,195,0.9)',
      bubbles: true,
    },
    alcohol: {
      // isopropyl (rubbing) alcohol, the least dense of the common alcohols
      name: 'Isopropyl alcohol', rho: 0.786, shown: '0.786',
      top: 'rgba(215,230,248,0.4)', bot: 'rgba(130,160,205,0.6)',
      line: 'rgba(245,250,255,0.95)', ghost: 'rgba(255,255,255,0.6)', drop: 'rgba(215,228,245,0.9)',
      bubbles: true,
    },
    mercury: {
      name: 'Mercury', rho: 13.6, shown: '13.6',
      top: 'rgba(232,235,240,0.94)', bot: 'rgba(110,116,128,0.96)',
      line: 'rgba(255,255,255,1)', ghost: 'rgba(30,35,45,0.7)', drop: 'rgba(205,210,218,1)',
      bubbles: false,
    },
  };
  const LIQ_ORDER = ['water', 'sea', 'mercury', 'alcohol']; // order the tank sign cycles through

  // Densities in g/cm³ (typical values). hue/sat/light set the cut face's colour.
  // Plastics carry their recycling code, since sink–float tanks are how recyclers sort them.
  const MATERIALS = [
    { key: 'balsa', name: 'Balsa', group: 'Wood', rho: 0.16, kind: 'wood', c: [40, 50, 80] },
    { key: 'oak', name: 'Oak', group: 'Wood', rho: 0.75, kind: 'wood', c: [30, 50, 58] },
    { key: 'ironwood', name: 'Ironwood', group: 'Wood', rho: 1.26, kind: 'wood', c: [18, 42, 30],
      note: 'lignum vitae, one of the densest woods' },
    { key: 'pp', name: 'PP', group: 'Plastic', rho: 0.90, kind: 'plastic', c: [205, 70, 58],
      note: 'polypropylene, recycling code 5: bottle caps, yogurt tubs' },
    { key: 'hdpe', name: 'HDPE', group: 'Plastic', rho: 0.95, kind: 'plastic', c: [140, 45, 50],
      note: 'high-density polyethylene, recycling code 2: milk jugs' },
    { key: 'ps', name: 'PS', group: 'Plastic', rho: 1.05, kind: 'plastic', c: [330, 60, 62],
      note: 'polystyrene, recycling code 6: solid cups and cutlery' },
    { key: 'pet', name: 'PET', group: 'Plastic', rho: 1.38, kind: 'plastic', c: [265, 42, 60],
      note: 'polyethylene terephthalate, recycling code 1: drink bottles' },
    { key: 'ice', name: 'Ice', group: 'Other', rho: 0.917, kind: 'ice', c: [195, 70, 86] },
    { key: 'concrete', name: 'Concrete', group: 'Other', rho: 2.40, kind: 'stone', c: [35, 6, 64] },
    { key: 'aluminum', name: 'Aluminum', group: 'Metal', rho: 2.70, kind: 'metal', c: [210, 10, 78] },
    { key: 'steel', name: 'Steel', group: 'Metal', rho: 7.85, kind: 'metal', c: [215, 10, 56] },
    { key: 'lead', name: 'Lead', group: 'Metal', rho: 11.34, kind: 'metal', c: [225, 9, 40] },
    { key: 'gold', name: 'Gold', group: 'Metal', rho: 19.3, kind: 'metal', c: [46, 82, 52] },
    { key: 'osmium', name: 'Osmium', group: 'Metal', rho: 22.59, kind: 'metal', c: [212, 18, 64],
      note: 'the densest element: a fist-sized solid lump would weigh several kilograms' },
  ];
  const MAT = Object.fromEntries(MATERIALS.map((m) => [m.key, m]));
  const MAT_NAME = { pp: 'Polypropylene (PP)', hdpe: 'HDPE plastic', ps: 'Polystyrene (PS)', pet: 'PET plastic' };
  const matName = (m) => MAT_NAME[m.key] || m.name;

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const rand = (a, b) => a + Math.random() * (b - a);
  const chance = (p) => Math.random() < p;

  /** Format x to n significant figures without exponent notation. */
  function sig(x, n = 3) {
    if (x === 0 || !isFinite(x)) return '0';
    let d = Math.floor(Math.log10(Math.abs(x))) + 1;
    let p = n - d;
    const v = Math.round(x * 10 ** p) / 10 ** p;
    d = Math.floor(Math.log10(Math.abs(v))) + 1;
    p = n - d;
    return p > 0 ? v.toFixed(p) : String(Math.round(v));
  }
  const cm = (x) => x.toFixed(x < 10 ? 2 : 1);

  const store = {
    get(k, fallback) {
      try { const v = localStorage.getItem('make-it-float:' + k); return v == null ? fallback : JSON.parse(v); }
      catch { return fallback; }
    },
    set(k, v) { try { localStorage.setItem('make-it-float:' + k, JSON.stringify(v)); } catch { /* ignore */ } },
  };

  /** A tiny seeded random generator, so textures (speckles, bubbles) stay put from frame to frame. */
  function seeded(seed) {
    return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  }
  const R = seeded(7);
  const SPECKS = Array.from({ length: 90 }, () => ({ x: R(), y: R(), r: 0.6 + R() * 1.3, dark: R() < 0.6 }));
  const ICE_BUBBLES = Array.from({ length: 14 }, () => ({ x: R(), y: R(), r: 0.8 + R() * 1.8 }));

  // ---------------------------------------------------------------------------
  // Shapes: outer size (cm) from total volume, and the horizontal cross-section
  // area at height z∈[0,1] (bottom→top) used for the submerged volume.
  // ---------------------------------------------------------------------------
  const SHAPES = {
    sphere: {
      name: 'Sphere', area: (z) => z * (1 - z),
      size(V) { const r = Math.cbrt((3 * V) / (4 * Math.PI)); return { w: 2 * r, h: 2 * r, dims: [['Radius', r]] }; },
    },
    cube: {
      name: 'Cube', area: () => 1,
      size(V) { const s = Math.cbrt(V); return { w: s, h: s, dims: [['Edge', s]] }; },
    },
    cyl: {
      // Lying on its side (length = 3 × radius); the cut is along its length.
      name: 'Cylinder', area: (z) => Math.sqrt(Math.max(0, z * (1 - z))),
      size(V) { const r = Math.cbrt(V / (3 * Math.PI)); return { w: 3 * r, h: 2 * r, dims: [['Radius', r], ['Length', 3 * r]] }; },
    },
  };
  for (const s of Object.values(SHAPES)) {
    // cumulative submerged-volume fraction vs. relative depth u∈[0,1]
    const N = 400, tbl = new Float64Array(N + 1);
    for (let i = 1; i <= N; i++) tbl[i] = tbl[i - 1] + 0.5 * (s.area((i - 1) / N) + s.area(i / N)) / N;
    for (let i = 1; i <= N; i++) tbl[i] /= tbl[N];
    s.frac = (u) => {
      const x = clamp(u, 0, 1) * N;
      const i = Math.min(N - 1, Math.floor(x));
      return tbl[i] + (tbl[i + 1] - tbl[i]) * (x - i);
    };
  }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  let matKey = MAT[store.get('material')] ? store.get('material') : 'steel';
  let shapeKey = SHAPES[store.get('shape')] ? store.get('shape') : 'sphere';
  let liqKey = 'water'; // always start in fresh water
  let vol = clamp(Math.round(+store.get('volume', V_MIN) || V_MIN), V_MIN, V_MAX);

  let state = 'lowering';   // lowering | hanging | in | leaving
  let stateT = 0;
  let dropQueued = false;
  let hookY = 40;
  let cur = null;           // derived quantities for the current settings

  const body = { x: X0, yb: -10, v: 0, vx: 0, w: 0, h: 0, alpha: 1, r: 1, kq: 0, kl: 0, frac: () => 0, handK: HAND_W2 };
  // While the object is held: the grab point (relative to its centre), the pointer, and the hand's
  // force per unit mass (px/s²) for the arrow.
  let grab = null;
  const hangY = () => SURF - HANG_GAP;

  function derive() {
    const mat = MAT[matKey], shape = SHAPES[shapeKey], liq = LIQUIDS[liqKey];
    const mass = mat.rho * V_MAT;
    const rhoAvg = mass / vol;
    const ratio = rhoAvg / liq.rho;
    return {
      mat, shape, liq, mass, rhoAvg, ratio,
      size: shape.size(vol),
      voidScale: Math.cbrt(Math.max(0, 1 - V_MAT / vol)), // void's linear size ÷ outer size
      threshold: mass / liq.rho,                          // total volume where it starts to float
      floats: ratio < 1 - NEUTRAL,
      neutral: Math.abs(ratio - 1) <= NEUTRAL,
    };
  }

  /** Recompute everything after a setting changes; the object keeps its place in the scene. */
  function refresh() {
    cur = derive();
    const w = cur.size.w * PX_PER_CM, h = cur.size.h * PX_PER_CM;
    if (state === 'in' && body.h > 0) {
      // grow or shrink about the centre, but never through the floor
      const yc = body.yb - body.h / 2;
      body.yb = Math.min(INNER.bottom, yc + h / 2);
      body.x = clamp(body.x, INNER.l + w / 2, INNER.r - w / 2);
    }
    body.w = w; body.h = h;
    body.frac = (depth) => cur.shape.frac(depth / h);
    body.r = 1 / cur.ratio; // ρ_liquid / ρ_object
    // A floater held fully under needs (r − 1) times its weight to hold it there, so the hand's
    // stiffness scales with that: holding it under stretches the arrow about as far as lifting a
    // sinker out of the liquid. Within one setup the arrow's length is proportional to the force.
    body.handK = HAND_W2 * Math.max(1, body.r - 1);

    if (cur.floats) {
      // equilibrium depth where submerged fraction = ρ_obj / ρ_liq
      let lo = 0, hi = h;
      for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (body.frac(mid) < cur.ratio) lo = mid; else hi = mid; }
      const deq = (lo + hi) / 2;
      const slope = Math.max(1e-6, (body.frac(Math.min(h, deq + 1)) - body.frac(Math.max(0, deq - 1))) / 2);
      const omega = Math.sqrt((G * body.r * slope) / (1 + CA));
      body.kl = 2 * 0.16 * omega * (1 + CA); // light damping → visible bobbing
      body.kq = (0.55 * body.r) / h;         // form drag when plunging in
    } else {
      // Terminal speed rises with how much denser the object is than the liquid.
      const excess = Math.max(0, cur.ratio - 1);
      const vt = 55 + 520 * Math.sqrt(Math.min(1, excess / 8));
      body.kq = excess > 0 ? (G * (1 - body.r)) / (vt * vt) : 0;
      body.kl = 1.5;
    }

    store.set('material', matKey); store.set('shape', shapeKey);
    store.set('volume', vol);
    renderUI();
  }

  // ---------------------------------------------------------------------------
  // Physics: same model as the game, with drag applied implicitly so very light
  // objects (balsa in mercury) stay stable.
  // ---------------------------------------------------------------------------
  /** The hand's force per unit mass (px/s²): a damped spring from the grab point to the pointer. */
  function handForce(b) {
    let dx = grab.px - (b.x + grab.ox), dy = grab.py - (b.yb - b.h / 2 + grab.oy);
    const d = Math.hypot(dx, dy);
    if (d > HAND_MAX) { dx *= HAND_MAX / d; dy *= HAND_MAX / d; }
    const c = 2 * HAND_ZETA * Math.sqrt(b.handK);
    return { x: b.handK * dx - c * b.vx, y: b.handK * dy - c * b.v, c };
  }

  function stepBody(b, dt) {
    const prevDepth = clamp(b.yb - SURF, 0, b.h);
    const f = b.frac(prevDepth);
    const m = 1 + CA * b.r * f;
    let ax = 0, ay = G * (1 - b.r * f);
    let damp = 0;
    if (grab) {
      // spring part explicit, damping part implicit (stable even for the stiffest hands)
      const hf = handForce(b);
      ax += hf.x + hf.c * b.vx; ay += hf.y + hf.c * b.v;
      damp = hf.c;
      grab.fx = hf.x; grab.fy = hf.y;
    }
    const speed = Math.hypot(b.v, b.vx);
    const drag = (f > 0 ? b.kq * speed * f + b.kl : 0) + damp;
    b.v = (b.v + (ay / m) * dt) / (1 + (drag / m) * dt);
    b.vx = (b.vx + (ax / m) * dt) / (1 + (drag / m) * dt);
    b.yb += b.v * dt;
    b.x += b.vx * dt;

    if (b.yb >= INNER.bottom) {
      b.yb = INNER.bottom;
      if (b.v > 60) { b.v *= -0.12; bottomPuff(b); } else b.v = Math.min(0, b.v);
      if (!grab) b.vx /= 1 + 4 * dt; // a little friction on the floor
    }
    const top = b.h + 8; // can't lift it off the top of the picture
    if (b.yb < top) { b.yb = top; b.v = Math.max(0, b.v); }
    const lo = INNER.l + b.w / 2, hi = INNER.r - b.w / 2;
    if (b.x < lo) { b.x = lo; if (b.vx < 0) b.vx *= -0.3; }
    if (b.x > hi) { b.x = hi; if (b.vx > 0) b.vx *= -0.3; }
    const depth = clamp(b.yb - SURF, 0, b.h);
    if (prevDepth === 0 && depth > 0 && b.v > 0) splash(b);
    if (depth > 0) couple(b, depth);
  }

  // ---------------------------------------------------------------------------
  // Liquid surface (1-D damped wave equation), droplets and bubbles: as in the game
  // ---------------------------------------------------------------------------
  const NW = 120;
  const DX = (INNER.r - INNER.l) / (NW - 1);
  const wh = new Float64Array(NW), wv = new Float64Array(NW);
  const WAVE_C2 = 210 * 210, WAVE_K = 6, WAVE_D = 1.6;
  let drops = [], bubbles = [];

  const wx = (i) => INNER.l + i * DX;
  function surfaceAt(x) {
    const u = clamp((x - INNER.l) / DX, 0, NW - 1);
    const i = Math.min(NW - 2, Math.floor(u));
    return SURF + wh[i] + (wh[i + 1] - wh[i]) * (u - i);
  }

  function stepWaves(dt) {
    const acc = new Float64Array(NW);
    for (let i = 0; i < NW; i++) {
      const l = wh[i > 0 ? i - 1 : 0], r = wh[i < NW - 1 ? i + 1 : NW - 1];
      acc[i] = (WAVE_C2 * (l + r - 2 * wh[i])) / (DX * DX) - WAVE_K * wh[i] - WAVE_D * wv[i];
    }
    for (let i = 0; i < NW; i++) { wv[i] += acc[i] * dt; wh[i] += wv[i] * dt; }
  }

  function kick(x, halfWidth, dv) {
    for (let i = 0; i < NW; i++) {
      const dx = Math.abs(wx(i) - x);
      if (dx < halfWidth) wv[i] += dv * (0.6 + 0.4 * Math.cos((dx / halfWidth) * Math.PI / 2));
    }
  }

  function splash(b) {
    const v = b.v;
    const heavy = liqKey === 'mercury';
    kick(b.x, b.w / 2 + 6, v * 0.45);
    for (let i = 0; i < NW; i++) {
      const dx = Math.abs(wx(i) - b.x) - b.w / 2;
      if (dx > 0 && dx < 40) wv[i] -= v * 0.25 * (1 - dx / 40);
    }
    const n = Math.min(46, Math.floor(v / (heavy ? 22 : 11)));
    for (let k = 0; k < n; k++) {
      const side = chance(0.5) ? -1 : 1;
      drops.push({
        x: b.x + side * (b.w / 2) * rand(0.6, 1.1), y: SURF - 2,
        vx: side * rand(40, 230), vy: -v * rand(0.25, 0.75) * (heavy ? 0.6 : 1), r: rand(1.5, 4),
      });
    }
    if (LIQUIDS[liqKey].bubbles) {
      for (let k = 0; k < Math.min(25, v / 18); k++) {
        bubbles.push({ x: b.x + rand(-b.w / 2, b.w / 2), y: SURF + rand(5, 50), r: rand(1.5, 4.5), ph: rand(0, 6) });
      }
    }
  }

  function bottomPuff(b) {
    if (!LIQUIDS[liqKey].bubbles) return;
    for (let k = 0; k < 6; k++) {
      bubbles.push({ x: b.x + rand(-b.w / 2, b.w / 2), y: INNER.bottom - rand(2, 10), r: rand(1, 2.5), ph: rand(0, 6) });
    }
  }

  function couple(b, depth) {
    if (depth >= b.h + 5) return;
    for (let i = 0; i < NW; i++) {
      const side = wx(i) - b.x;
      const dx = Math.abs(side) - b.w / 2;
      if (dx > -4 && dx < 22) {
        const fall = 1 - Math.max(0, dx) / 22;
        wv[i] += b.v * SUBSTEP * 1.6 * fall;
        // moving sideways piles liquid up ahead and leaves a dip behind
        wv[i] -= Math.sign(side) * b.vx * SUBSTEP * 1.2 * fall;
      }
    }
  }

  function stepParticles(dt) {
    for (const d of drops) {
      d.vy += G * dt; d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.x < INNER.l + d.r) { d.x = INNER.l + d.r; d.vx = Math.abs(d.vx) * 0.3; }
      if (d.x > INNER.r - d.r) { d.x = INNER.r - d.r; d.vx = -Math.abs(d.vx) * 0.3; }
      if (d.vy > 0 && d.y > surfaceAt(d.x)) { d.dead = true; kick(d.x, 6, 18 * d.r); }
    }
    drops = drops.filter((d) => !d.dead);

    if (state === 'in' && LIQUIDS[liqKey].bubbles && Math.abs(body.v) > 25 && body.yb - body.h > SURF + 4 &&
        chance(Math.abs(body.v) * dt * 0.05)) {
      const side = chance(0.5) ? -1 : 1;
      const y = body.v > 0 ? body.yb - body.h + rand(0, 6) : body.yb - rand(0, 6);
      bubbles.push({ x: body.x + side * body.w * rand(0.15, 0.45), y, r: rand(1.2, 3.5), ph: rand(0, 6) });
    }
    for (const q of bubbles) {
      q.ph += dt * 6;
      q.y -= (45 + q.r * 16) * dt;
      q.x += Math.sin(q.ph) * 12 * dt;
      if (q.y < surfaceAt(q.x) + q.r) { q.dead = true; kick(q.x, 5, -10); }
    }
    bubbles = bubbles.filter((q) => !q.dead);
  }

  // ---------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById('tank');
  const ctx = canvas.getContext('2d');

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const cssW = canvas.clientWidth || W;
    const scale = (cssW / W) * dpr;
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }

  const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${clamp(l, 0, 100)}%,${a})`;

  /** Outline of the shape (outer or void) centred at (cx, cy), w × h pixels. */
  function shapePath(cx, cy, w, h, inset = 0) {
    ctx.beginPath();
    if (shapeKey === 'sphere') ctx.arc(cx, cy, Math.max(0.1, w / 2 - inset), 0, Math.PI * 2);
    else ctx.rect(cx - w / 2 + inset, cy - h / 2 + inset, Math.max(0.1, w - 2 * inset), Math.max(0.1, h - 2 * inset));
  }

  /** The void's drawn size: a scaled copy of the outer shape, with a wall of at least 3 px so it stays visible. */
  function voidSize(b) {
    if (cur.voidScale <= 0) return null;
    const minWall = 3;
    const s = Math.min(cur.voidScale, 1 - (2 * minWall) / Math.min(b.w, b.h));
    return s > 0.02 ? { w: b.w * s, h: b.h * s } : null;
  }

  /** The cut face: the material's colour and texture. */
  function drawCutFace(b, cx, cy) {
    const { w, h } = b;
    const { kind, c: [hue, sat, lt] } = cur.mat;
    const l = cx - w / 2, t = cy - h / 2;

    const g = ctx.createLinearGradient(l, t, l + w, t + h);
    if (kind === 'metal') {
      g.addColorStop(0, hsl(hue, sat, lt + 18)); g.addColorStop(0.45, hsl(hue, sat, lt + 4));
      g.addColorStop(0.55, hsl(hue, sat, lt + 10)); g.addColorStop(1, hsl(hue, sat, lt - 12));
    } else {
      g.addColorStop(0, hsl(hue, sat, lt + 8)); g.addColorStop(1, hsl(hue, sat, lt - 8));
    }
    shapePath(cx, cy, w, h);
    ctx.fillStyle = g;
    ctx.fill();

    ctx.save();
    shapePath(cx, cy, w, h); ctx.clip();
    if (kind === 'wood') {
      // wavy growth rings, a fixed distance apart however big the object is
      ctx.strokeStyle = hsl(hue, sat + 5, lt - 18, 0.5); ctx.lineWidth = 1.2;
      for (let y = t + 3, k = 0; y < t + h; y += 5.5, k++) {
        ctx.beginPath();
        for (let x = l; x <= l + w + 6; x += 6) {
          const yy = y + 1.8 * Math.sin(x * 0.045 + k * 0.9) + 0.8 * Math.sin(x * 0.13 + k * 2.1);
          if (x === l) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
    } else if (kind === 'ice') {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1;
      for (let k = 0; k < 4; k++) {
        ctx.beginPath(); ctx.moveTo(l + w * (0.1 + 0.25 * k), t); ctx.lineTo(l + w * (0.25 * k - 0.15), t + h); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (const p of ICE_BUBBLES) { ctx.beginPath(); ctx.arc(l + p.x * w, t + p.y * h, p.r, 0, Math.PI * 2); ctx.fill(); }
    } else if (kind === 'stone') {
      for (const p of SPECKS) {
        ctx.fillStyle = p.dark ? 'rgba(60,55,50,0.45)' : 'rgba(255,255,255,0.5)';
        ctx.beginPath(); ctx.arc(l + p.x * w, t + p.y * h, p.r, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      // 45° hatching: the drafting sign for "this surface has been cut"
      ctx.strokeStyle = kind === 'metal' ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let d = -h; d < w; d += 7) { ctx.moveTo(l + d, t + h); ctx.lineTo(l + d + h, t); }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** The empty space: we see the inside of the far half, shaded like a hollow. */
  function drawVoid(b, cx, cy, vs) {
    const [hue, sat] = cur.mat.c;
    const { w, h } = vs;
    let g;
    if (shapeKey === 'sphere') {
      // concave: light falls on the lower-right inner wall
      g = ctx.createRadialGradient(cx + w * 0.18, cy + h * 0.2, w * 0.05, cx, cy, w / 2);
      g.addColorStop(0, hsl(hue, sat * 0.4, 38)); g.addColorStop(0.7, hsl(hue, sat * 0.4, 20));
      g.addColorStop(1, hsl(hue, sat * 0.4, 9));
    } else if (shapeKey === 'cyl') {
      // inside of a tube lying on its side: dark near the top and bottom, lit along the middle
      g = ctx.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
      g.addColorStop(0, hsl(hue, sat * 0.4, 8)); g.addColorStop(0.62, hsl(hue, sat * 0.4, 36));
      g.addColorStop(1, hsl(hue, sat * 0.4, 12));
    } else {
      g = ctx.createLinearGradient(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
      g.addColorStop(0, hsl(hue, sat * 0.4, 10)); g.addColorStop(1, hsl(hue, sat * 0.4, 32));
    }
    shapePath(cx, cy, w, h);
    ctx.fillStyle = g;
    ctx.fill();
    if (shapeKey === 'cube' && w > 30 && h > 30) {
      // the box's inside corners, for a sense of depth
      const k = Math.min(w, h) * 0.14;
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
      ctx.beginPath();
      const l = cx - w / 2, t = cy - h / 2;
      ctx.moveTo(l, t); ctx.lineTo(l + k, t + k); ctx.moveTo(l + w, t); ctx.lineTo(l + w - k, t + k);
      ctx.moveTo(l, t + h); ctx.lineTo(l + k, t + h - k); ctx.moveTo(l + w, t + h); ctx.lineTo(l + w - k, t + h - k);
      ctx.rect(l + k, t + k, w - 2 * k, h - 2 * k);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 1;
    shapePath(cx, cy, w, h); ctx.stroke();
    if (Math.min(w, h) > 44) {
      ctx.fillStyle = 'rgba(235,240,248,0.85)';
      ctx.font = `600 ${Math.min(15, Math.round(Math.min(w, h) / 5))}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('empty', cx, cy);
      ctx.textAlign = 'left';
    }
  }

  function drawBody(b) {
    const cx = b.x, cy = b.yb - b.h / 2;
    const [hue, sat, lt] = cur.mat.c;
    ctx.save();
    ctx.globalAlpha = b.alpha;
    drawCutFace(b, cx, cy);
    const vs = voidSize(b);
    if (vs) drawVoid(b, cx, cy, vs);
    shapePath(cx, cy, b.w, b.h);
    ctx.strokeStyle = hsl(hue, sat, Math.min(lt - 30, 25), 0.9);
    ctx.lineWidth = 1;
    ctx.stroke();
    // lifting eyelet
    ctx.beginPath();
    ctx.arc(cx, b.yb - b.h - 4, 4, 0, Math.PI * 2);
    ctx.strokeStyle = '#59616f'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }

  function liquidPath() {
    ctx.beginPath();
    ctx.moveTo(INNER.l, INNER.bottom);
    for (let i = 0; i < NW; i++) ctx.lineTo(wx(i), SURF + wh[i]);
    ctx.lineTo(INNER.r, INNER.bottom);
    ctx.closePath();
  }

  function drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#e9eef5'); g.addColorStop(1, '#d6dde8');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const bg = ctx.createLinearGradient(0, TANK.bottom, 0, H);
    bg.addColorStop(0, '#8a6a4b'); bg.addColorStop(1, '#6b4f36');
    ctx.fillStyle = bg; ctx.fillRect(0, TANK.bottom, W, H - TANK.bottom);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(0, TANK.bottom, W, 2);
    ctx.fillStyle = '#6f7785'; ctx.fillRect(20, RAIL_Y - 5, W - 40, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(20, RAIL_Y - 5, W - 40, 2);
    ctx.fillStyle = 'rgba(205,222,238,0.45)';
    ctx.fillRect(INNER.l, TANK.top, INNER.r - INNER.l, INNER.bottom - TANK.top);

    // caption: what we're looking at
    ctx.fillStyle = '#5a6478';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText('CUT-AWAY VIEW', 24, 46);
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillStyle = '#2b3242';
    ctx.fillText(`${matName(cur.mat)} ${cur.shape.name.toLowerCase()}, cut in half`, 24, 64);
    ctx.font = 'italic 12px system-ui, sans-serif';
    ctx.fillStyle = '#5a6478';
    ctx.textAlign = 'right';
    ctx.fillText('drag the object to push it around', W - 24, 64);
    ctx.textAlign = 'left';
  }

  let plaqueRect = null, plaqueHover = false;

  function drawTankFront() {
    ctx.save();
    ctx.fillStyle = 'rgba(170,200,225,0.55)';
    ctx.fillRect(TANK.l, TANK.top, TANK.wall, TANK.bottom - TANK.top);
    ctx.fillRect(TANK.r - TANK.wall, TANK.top, TANK.wall, TANK.bottom - TANK.top);
    ctx.fillRect(TANK.l, INNER.bottom, TANK.r - TANK.l, TANK.wall);
    ctx.strokeStyle = 'rgba(90,120,150,0.8)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(TANK.l, TANK.top, TANK.r - TANK.l, TANK.bottom - TANK.top);
    ctx.strokeRect(INNER.l, TANK.top, INNER.r - INNER.l, INNER.bottom - TANK.top);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(INNER.l + 14, TANK.top + 10, 6, INNER.bottom - TANK.top - 20);
    ctx.fillRect(INNER.l + 26, TANK.top + 10, 2, INNER.bottom - TANK.top - 20);
    ctx.strokeStyle = 'rgba(70,90,115,0.5)'; ctx.lineWidth = 1;
    for (let y = SURF; y <= INNER.bottom - 10; y += 20) {
      const len = (y - SURF) % 100 === 0 ? 14 : 7;
      ctx.beginPath(); ctx.moveTo(INNER.r, y + 0.5); ctx.lineTo(INNER.r - len, y + 0.5); ctx.stroke();
    }
    // liquid sign: click it (or press L) to change the liquid
    ctx.font = '600 12px system-ui, sans-serif';
    const label = `${LIQUIDS[liqKey].name.toUpperCase()}  ⇄`;
    const tw = ctx.measureText(label).width + 18;
    const px = TANK.r - tw - 30, py = TANK.bottom + 8;
    plaqueRect = { x: px - 4, y: py - 4, w: tw + 8, h: 28 };
    ctx.fillStyle = plaqueHover ? '#fffaf0' : '#f3efe6';
    ctx.strokeStyle = plaqueHover ? '#2f6fde' : '#5b4a36';
    ctx.lineWidth = plaqueHover ? 2 : 1;
    ctx.beginPath(); ctx.roundRect(px, py, tw, 20, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3d3326'; ctx.textBaseline = 'middle';
    ctx.fillText(label, px + 9, py + 10.5);
    ctx.font = 'italic 12px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,248,235,0.85)';
    ctx.textAlign = 'right';
    ctx.fillText('click the sign to change the liquid', px - 10, py + 10.5);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  function drawLiquid() {
    const L = LIQUIDS[liqKey];
    liquidPath();
    const g = ctx.createLinearGradient(0, SURF - 10, 0, INNER.bottom);
    g.addColorStop(0, L.top); g.addColorStop(1, L.bot);
    ctx.fillStyle = g;
    ctx.fill();

    // ghost outline of the submerged part (and its void), so it stays visible in opaque mercury
    if (body.yb > SURF) {
      ctx.save();
      liquidPath(); ctx.clip();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = L.ghost; ctx.lineWidth = 1.5;
      ctx.globalAlpha = body.alpha;
      const cy = body.yb - body.h / 2;
      shapePath(body.x, cy, body.w, body.h); ctx.stroke();
      const vs = voidSize(body);
      if (vs) { ctx.lineWidth = 1; shapePath(body.x, cy, vs.w, vs.h); ctx.stroke(); }
      ctx.restore();
    }

    ctx.beginPath();
    for (let i = 0; i < NW; i++) ctx.lineTo(wx(i), SURF + wh[i]);
    ctx.strokeStyle = L.line; ctx.lineWidth = 2; ctx.stroke();

    for (const q of bubbles) {
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
    }
    ctx.fillStyle = L.drop;
    for (const d of drops) { ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill(); }
  }

  function drawCrane() {
    const x = X0;
    ctx.fillStyle = '#4c5462';
    ctx.beginPath(); ctx.roundRect(x - 16, RAIL_Y - 8, 32, 16, 3); ctx.fill();
    ctx.strokeStyle = '#3c424d'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, RAIL_Y + 8); ctx.lineTo(x, hookY); ctx.stroke();
    ctx.strokeStyle = '#3c424d'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, hookY);
    ctx.lineTo(x, hookY + 6);
    ctx.arc(x - 4, hookY + 6, 4, 0, Math.PI * 0.85);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  /** The hand's push: an arrow from the object's centre, as long as the pull (force ÷ stiffness). */
  function drawPush() {
    if (!grab || grab.fx == null) return;
    const cx = body.x, cy = body.yb - body.h / 2;
    const dx = grab.fx / body.handK, dy = grab.fy / body.handK;
    const len = Math.hypot(dx, dy);
    ctx.save();
    // where the hand holds the object
    ctx.beginPath(); ctx.arc(body.x + grab.ox, cy + grab.oy, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
    ctx.strokeStyle = '#c2410c'; ctx.lineWidth = 1.5; ctx.stroke();
    if (len < 4) {
      ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#ea580c'; ctx.fill();
      ctx.restore();
      return;
    }
    const ux = dx / len, uy = dy / len;
    const head = Math.min(16, len * 0.6);
    const ex = cx + dx, ey = cy + dy, bx = ex - ux * head, by = ey - uy * head;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(cx, cy); ctx.lineTo(bx, by);
      ctx.moveTo(ex, ey);
      ctx.lineTo(bx - uy * head * 0.55, by + ux * head * 0.55);
      ctx.lineTo(bx + uy * head * 0.55, by - ux * head * 0.55);
      ctx.closePath();
    };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    path(); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 8; ctx.stroke();
    path(); ctx.strokeStyle = '#ea580c'; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = '#ea580c'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    drawCrane();
    drawBody(body);
    drawLiquid();
    drawTankFront();
    drawPush();
  }

  // ---------------------------------------------------------------------------
  // Panel
  // ---------------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const el = {
    materials: $('materials'), vol: $('vol'), volOut: $('volOut'), massOut: $('massOut'), ticks: $('ticks'),
    parts: $('parts'), btnDrop: $('btnDrop'), math: $('math'), matPop: $('matPop'),
    volDown: $('volDown'), volUp: $('volUp'), volReset: $('volReset'),
  };
  el.vol.min = V_MIN; el.vol.max = V_MAX;

  // material chips, grouped (no densities shown: right-click a chip to see one)
  const groups = [...new Set(MATERIALS.map((m) => m.group))];
  el.materials.innerHTML = groups.map((g) => `
    <div class="mat-group">
      <span class="mat-group-name">${g}</span>
      <div class="mat-chips">${MATERIALS.filter((m) => m.group === g).map((m) => `
        <button type="button" class="chip" data-mat="${m.key}">
          <span class="chip-dot" style="background:${hsl(...m.c)}"></span>${m.name}
        </button>`).join('')}
      </div>
    </div>`).join('');

  const pct = (V) => (V - V_MIN) / (V_MAX - V_MIN);
  el.ticks.innerHTML = [100, 500, 1000, 1500, 2000, 2500]
    .map((v) => `<span style="left:${pct(v) * 100}%">${v}</span>`).join('');

  // ---- right-click (or long-press, or the context-menu key) on a chip shows its density
  function showDensity(chip) {
    const m = MAT[chip.dataset.mat];
    el.matPop.innerHTML = `<b>${matName(m)}</b>: ${m.rho} g/cm³${m.note ? `<small>${m.note}</small>` : ''}`;
    el.matPop.hidden = false;
    const r = chip.getBoundingClientRect(), pw = el.matPop.offsetWidth, ph = el.matPop.offsetHeight;
    const left = clamp(r.left + r.width / 2 - pw / 2, 8, window.innerWidth - pw - 8);
    const top = r.bottom + 8 + ph > window.innerHeight ? r.top - ph - 8 : r.bottom + 8;
    el.matPop.style.left = `${left}px`;
    el.matPop.style.top = `${top}px`;
  }
  const hideDensity = () => { el.matPop.hidden = true; };

  function renderUI() {
    const c = cur;
    for (const b of el.materials.querySelectorAll('.chip')) b.setAttribute('aria-pressed', String(b.dataset.mat === matKey));
    for (const b of document.querySelectorAll('#shapes button')) b.setAttribute('aria-pressed', String(b.dataset.shape === shapeKey));
    for (const b of document.querySelectorAll('#liquids .seg')) b.setAttribute('aria-pressed', String(b.dataset.liq === liqKey));

    el.vol.value = vol;
    el.volOut.textContent = `${vol} cm³`;
    el.massOut.textContent = `${sig(c.mass, 3)} g`;

    // Reference: the math, and the object's dimensions
    const liq = c.liq;
    const near = Math.abs(c.ratio - 1) < 0.02;
    const rhoStr = sig(c.rhoAvg, near ? 4 : 3);
    const items = [
      `Mass: m = ${c.mat.rho} g/cm³ × ${V_MAT} cm³ of ${c.mat.name.toLowerCase()} = <b>${sig(c.mass, 3)} g</b>`,
      `Volume: V = ${V_MAT} cm³ of material + ${vol - V_MAT} cm³ empty = <b>${vol} cm³</b>`,
      `Average density: ρ = m ÷ V = ${sig(c.mass, 3)} g ÷ ${vol} cm³ = <b>${rhoStr} g/cm³</b>`,
      `${liq.name}: ρ = ${liq.shown} g/cm³`,
    ].map((t) => `<li>${t}</li>`);
    const pctUnder = Math.min(99, Math.max(1, Math.round(c.ratio * 100)));
    items.push(`<li class="conclusion">${c.neutral
      ? `${rhoStr} = ${liq.shown}, so it neither rises nor sinks.`
      : c.floats
        ? `${rhoStr} &lt; ${liq.shown}, so it <span class="f">floats</span>, with about ${pctUnder}% of it below the surface.`
        : `${rhoStr} &gt; ${liq.shown}, so it <span class="s">sinks</span>.`}</li>`);
    el.math.innerHTML = items.join('');
    el.parts.innerHTML =
      c.size.dims.map(([k, v]) => `<dt>${k}</dt><dd>${cm(v)} cm</dd>`).join('') +
      `<dt>Wall</dt><dd>${c.voidScale === 0 ? 'solid all the way through'
        : `${cm(((1 - c.voidScale) * Math.min(c.size.w, c.size.h)) / 2)} cm thick`}</dd>`;

    const inTank = state === 'in';
    el.btnDrop.innerHTML = inTank ? 'Lift it out <kbd>D</kbd>' : 'Drop it in <kbd>D</kbd>';
    canvas.setAttribute('aria-label',
      `Cut-away view of a hollow ${matName(c.mat)} ${c.shape.name.toLowerCase()}, mass ${sig(c.mass, 3)} grams, ` +
      `total volume ${vol} cubic centimetres, ` +
      (inTank ? `in ${liq.name.toLowerCase()}${c.floats ? ', floating' : c.neutral ? ', hovering' : ', on the bottom'}.`
        : `hanging above a tank of ${liq.name.toLowerCase()}.`));
  }

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------
  function setState(s) {
    state = s; stateT = 0;
    if (s !== 'in') endGrab();
    renderUI();
  }

  function setVolume(v) {
    const nv = clamp(Math.round(v), V_MIN, V_MAX);
    if (nv === vol) { el.vol.value = vol; return; }
    vol = nv;
    refresh();
  }

  function setMaterial(k) { if (k !== matKey) { matKey = k; refresh(); } }
  function stepMaterial(dir) {
    const i = MATERIALS.findIndex((m) => m.key === matKey);
    setMaterial(MATERIALS[(i + dir + MATERIALS.length) % MATERIALS.length].key);
  }
  function setShape(k) { if (k !== shapeKey) { shapeKey = k; refresh(); } }
  function setLiquid(k) {
    if (k === liqKey) return;
    liqKey = k;
    drops = []; bubbles = bubbles.filter(() => LIQUIDS[k].bubbles);
    refresh();
    kick((INNER.l + INNER.r) / 2, (INNER.r - INNER.l) / 2, 25);
  }
  const cycleLiquid = () => setLiquid(LIQ_ORDER[(LIQ_ORDER.indexOf(liqKey) + 1) % LIQ_ORDER.length]);

  function dropOrLift() {
    if (state === 'hanging') { body.v = 0; setState('in'); }
    else if (state === 'lowering') { dropQueued = true; }
    else if (state === 'in') { setState('leaving'); }
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------
  function update(dt) {
    stateT += dt;
    switch (state) {
      case 'lowering': {
        const u = Math.min(1, stateT / 0.9);
        const e = 1 - (1 - u) ** 3;
        body.yb = -10 + (hangY() + 10) * e;
        hookY = body.yb - body.h - 8;
        if (u >= 1) {
          if (dropQueued) { dropQueued = false; body.v = 0; setState('in'); } else setState('hanging');
        }
        break;
      }
      case 'hanging':
        body.yb = hangY() + Math.sin(stateT * 2.2) * 1.2;
        hookY = body.yb - body.h - 8;
        break;
      case 'in':
        hookY += (40 - hookY) * Math.min(1, dt * 3);
        break;
      case 'leaving':
        body.alpha = Math.max(0, 1 - stateT / 0.4);
        hookY += (40 - hookY) * Math.min(1, dt * 3);
        if (stateT >= 0.45) {
          body.alpha = 1; body.v = 0; body.vx = 0; body.x = X0; body.yb = -10; hookY = body.yb - body.h - 8;
          setState('lowering');
        }
        break;
    }

    const sim = state === 'in' || state === 'leaving';
    let t = dt;
    while (t > 1e-6) {
      const h = Math.min(SUBSTEP, t);
      if (sim) stepBody(body, h);
      stepWaves(h);
      t -= h;
    }
    stepParticles(dt);
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(1 / 30, (now - last) / 1000);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------------------
  // Wiring
  // ---------------------------------------------------------------------------
  el.materials.addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (b) setMaterial(b.dataset.mat);
  });
  for (const b of document.querySelectorAll('#shapes button')) b.addEventListener('click', () => setShape(b.dataset.shape));
  for (const b of document.querySelectorAll('#liquids .seg')) b.addEventListener('click', () => setLiquid(b.dataset.liq));
  el.vol.addEventListener('input', () => setVolume(+el.vol.value));
  el.volDown.addEventListener('click', () => setVolume(vol - 5));
  el.volUp.addEventListener('click', () => setVolume(vol + 5));
  el.volReset.addEventListener('click', () => setVolume(V_MIN));
  el.btnDrop.addEventListener('click', dropOrLift);

  el.materials.addEventListener('contextmenu', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    e.preventDefault();
    showDensity(b);
  });
  document.addEventListener('pointerdown', (e) => { if (e.button !== 2) hideDensity(); });
  window.addEventListener('scroll', hideDensity, { passive: true });
  el.materials.addEventListener('focusout', hideDensity);

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { hideDensity(); return; }
    if (e.target.matches('input[type=range]') && e.key.startsWith('Arrow')) return; // slider handles its own arrows
    const k = e.key.toLowerCase();
    if (k === 'd') dropOrLift();
    else if (k === 'm') stepMaterial(e.shiftKey ? -1 : 1);
    else if (k === 'l') cycleLiquid();
    else if (k === '+' || k === '=') setVolume(vol + 5);
    else if (k === '-' || k === '_') setVolume(vol - 5);
  });
  window.addEventListener('resize', resizeCanvas);

  const toScene = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const onPlaque = (e) => {
    if (!plaqueRect) return false;
    const { x, y } = toScene(e);
    return x >= plaqueRect.x && x <= plaqueRect.x + plaqueRect.w && y >= plaqueRect.y && y <= plaqueRect.y + plaqueRect.h;
  };
  canvas.addEventListener('click', (e) => { if (onPlaque(e)) cycleLiquid(); });

  /** Is the scene point on the object? Returns the offset from its centre, or null. */
  function onBody(p) {
    if (state === 'leaving' || body.h <= 0) return null;
    const ox = p.x - body.x, oy = p.y - (body.yb - body.h / 2);
    const pad = 4; // a little slack for small objects and fingers
    const hit = shapeKey === 'sphere'
      ? Math.hypot(ox, oy) <= body.w / 2 + pad
      : Math.abs(ox) <= body.w / 2 + pad && Math.abs(oy) <= body.h / 2 + pad;
    return hit ? { ox: clamp(ox, -body.w / 2, body.w / 2), oy: clamp(oy, -body.h / 2, body.h / 2) } : null;
  }

  function endGrab() {
    if (!grab) return;
    if (canvas.hasPointerCapture?.(grab.id)) canvas.releasePointerCapture(grab.id);
    grab = null;
    canvas.style.cursor = '';
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || grab) return;
    const p = toScene(e);
    const hit = onBody(p);
    if (!hit) return;
    e.preventDefault();
    if (state !== 'in') {
      // take it off the hook
      dropQueued = false; body.v = 0; body.vx = 0;
      setState('in');
    }
    grab = { id: e.pointerId, ox: hit.ox, oy: hit.oy, px: p.x, py: p.y, fx: null, fy: null };
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (grab && e.pointerId === grab.id) {
      const p = toScene(e);
      grab.px = p.x; grab.py = p.y;
      return;
    }
    if (e.pointerType !== 'mouse') return;
    plaqueHover = onPlaque(e);
    canvas.style.cursor = plaqueHover ? 'pointer' : onBody(toScene(e)) ? 'grab' : '';
  });
  const letGo = (e) => { if (grab && e.pointerId === grab.id) endGrab(); };
  canvas.addEventListener('pointerup', letGo);
  canvas.addEventListener('pointercancel', letGo);
  canvas.addEventListener('lostpointercapture', letGo);
  window.addEventListener('blur', endGrab);
  canvas.addEventListener('mouseleave', () => { plaqueHover = false; if (!grab) canvas.style.cursor = ''; });

  window.MakeItFloat = { MATERIALS, SHAPES, LIQUIDS, derive: () => cur, body };

  resizeCanvas();
  refresh();
  hookY = body.yb - body.h - 8;
  requestAnimationFrame((t) => { last = t; frame(t); });
})();
