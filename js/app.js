/* Float or Sink? — a density & buoyancy activity.
 * Plain script (no modules) so it also works when opened from the file system.
 */
(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // Scene constants (logical canvas pixels)
  // ---------------------------------------------------------------------------
  const W = 800, H = 560;
  const TANK = { l: 60, r: 740, top: 140, bottom: 530, wall: 8 };
  const INNER = { l: TANK.l + TANK.wall, r: TANK.r - TANK.wall, bottom: TANK.bottom - TANK.wall };
  const SURF = 280;          // resting liquid surface
  const RAIL_Y = 18;         // crane rail
  const HANG_GAP = 70;       // object bottom sits this far above the surface while hanging
  const G = 1300;            // "slow-motion" gravity, px/s²
  const CA = 0.5;            // added-mass coefficient
  const DWELL = 6;           // seconds the result stays up before auto-advancing (practice)
  const ROUND_DWELL = 0;     // none during a timed round: go straight to the next object
  const SUBSTEP = 1 / 240;

  const LIQUIDS = {
    water: {
      name: 'Fresh water', rho: 1.00,
      top: 'rgba(130,195,245,0.42)', bot: 'rgba(25,95,195,0.62)',
      line: 'rgba(235,248,255,0.95)', ghost: 'rgba(255,255,255,0.6)', drop: 'rgba(150,205,250,0.9)',
      bubbles: true,
    },
    sea: {
      name: 'Sea water', rho: 1.025,
      top: 'rgba(110,200,185,0.48)', bot: 'rgba(15,85,115,0.72)',
      line: 'rgba(225,255,245,0.95)', ghost: 'rgba(255,255,255,0.6)', drop: 'rgba(130,210,195,0.9)',
      bubbles: true,
    },
    alcohol: {
      // isopropyl (rubbing) alcohol, the least dense of the common alcohols
      name: 'Isopropyl alcohol', rho: 0.786,
      top: 'rgba(215,230,248,0.4)', bot: 'rgba(130,160,205,0.6)',
      line: 'rgba(245,250,255,0.95)', ghost: 'rgba(255,255,255,0.6)', drop: 'rgba(215,228,245,0.9)',
      bubbles: true,
    },
    mercury: {
      name: 'Mercury', rho: 13.6,
      top: 'rgba(232,235,240,0.94)', bot: 'rgba(110,116,128,0.96)',
      line: 'rgba(255,255,255,1)', ghost: 'rgba(30,35,45,0.7)', drop: 'rgba(205,210,218,1)',
      bubbles: false,
    },
  };

  // Liquid densities as shown to students, by unit
  const LIQ_SHOWN = {
    'g/cm³': { water: '1.00', sea: '1.025', mercury: '13.6', alcohol: '0.786' },
    'g/mL':  { water: '1.00', sea: '1.025', mercury: '13.6', alcohol: '0.786' },
    'kg/L':  { water: '1.00', sea: '1.025', mercury: '13.6', alcohol: '0.786' },
    'kg/m³': { water: '1000', sea: '1025', mercury: '13 600', alcohol: '786' },
    'lb/ft³': { water: '62.4', sea: '64.0', mercury: '849', alcohol: '49.1' },
  };
  const LIQ_VALUE = {
    'g/cm³': { water: 1, sea: 1.025, mercury: 13.6, alcohol: 0.786 },
    'g/mL':  { water: 1, sea: 1.025, mercury: 13.6, alcohol: 0.786 },
    'kg/L':  { water: 1, sea: 1.025, mercury: 13.6, alcohol: 0.786 },
    'kg/m³': { water: 1000, sea: 1025, mercury: 13600, alcohol: 786 },
    'lb/ft³': { water: 62.4, sea: 64.0, mercury: 849, alcohol: 49.1 },
  };

  const LEVELS = {
    1: 'Level 1 — The object’s density is given. Compare it with the liquid.',
    2: 'Level 2 — Mass and volume are given. Find the density, then compare it with the liquid.',
    3: 'Level 3 — Mass and volume are given, but the liquid may be sea water or mercury.',
    4: 'Level 4 — Dimensions (metric) and mass are given. Find the volume, then the density.',
    5: 'Level 5 — Dimensions and mass are in Imperial units. Find the volume, then the density.',
  };

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  const rand = (a, b) => a + Math.random() * (b - a);
  const logRand = (a, b) => Math.exp(rand(Math.log(a), Math.log(b)));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const chance = (p) => Math.random() < p;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  /** Format x to n significant figures without exponent notation. */
  function sig(x, n = 3) {
    if (x === 0 || !isFinite(x)) return '0';
    let d = Math.floor(Math.log10(Math.abs(x))) + 1;
    let p = n - d;
    let v = Math.round(x * 10 ** p) / 10 ** p;
    d = Math.floor(Math.log10(Math.abs(v))) + 1; // rounding may add a digit (9.996 → 10.0)
    p = n - d;
    return p > 0 ? v.toFixed(p) : String(Math.round(v));
  }

  /** Format a length: 1 decimal from 1–100, 2 decimals below 1, whole numbers above 100. */
  function dimStr(x) {
    if (x >= 100) return String(Math.round(x));
    if (x >= 1) return x.toFixed(1);
    return x.toFixed(2);
  }

  /** Trim a computed number (e.g. a half-diameter) to at most 3 decimals. */
  const trim = (x) => String(+x.toFixed(3));

  function pickWeighted(weights) {
    let u = Math.random() * Object.values(weights).reduce((a, b) => a + b, 0);
    for (const [k, w] of Object.entries(weights)) { if ((u -= w) <= 0) return k; }
    return Object.keys(weights)[0];
  }

  const store = {
    get(k, fallback) {
      try { const v = localStorage.getItem('float-or-sink:' + k); return v == null ? fallback : JSON.parse(v); }
      catch { return fallback; }
    },
    set(k, v) { try { localStorage.setItem('float-or-sink:' + k, JSON.stringify(v)); } catch { /* ignore */ } },
  };

  // ---------------------------------------------------------------------------
  // Shapes
  //   area(z):  relative horizontal cross-section area at height z∈[0,1] (bottom→top)
  //   side(d):  width & height of the side-view silhouette
  // ---------------------------------------------------------------------------
  const SHAPES = {
    sphere: {
      name: 'Sphere', area: (z) => z * (1 - z),
      ratios: () => ({ r: 0.5 }),
      side: (d) => ({ w: 2 * d.r, h: 2 * d.r }),
      vol: (d) => (4 / 3) * Math.PI * d.r ** 3,
      formula: 'V = ⁴⁄₃πr³',
      sub: (d) => `⁴⁄₃π(${d.r})³`,
      dims: [['r', 'Radius', 'Diameter']],
    },
    cube: {
      name: 'Cube', area: () => 1,
      ratios: () => ({ s: 1 }),
      side: (d) => ({ w: d.s, h: d.s }),
      vol: (d) => d.s ** 3,
      formula: 'V = s³',
      sub: (d) => `(${d.s})³`,
      dims: [['s', 'Edge length']],
    },
    rect: {
      name: 'Rectangular prism', area: () => 1,
      ratios: () => ({ l: rand(0.8, 1.7), w: rand(0.5, 1.3), h: rand(0.45, 1.1) }),
      side: (d) => ({ w: d.l, h: d.h }),
      vol: (d) => d.l * d.w * d.h,
      formula: 'V = l × w × h',
      sub: (d) => `${d.l} × ${d.w} × ${d.h}`,
      dims: [['l', 'Length'], ['w', 'Width'], ['h', 'Height']],
    },
    tri: {
      name: 'Triangular prism', area: (z) => 1 - z,
      ratios: () => ({ b: rand(0.9, 1.4), h: rand(0.6, 1.15), L: rand(0.8, 2) }),
      side: (d) => ({ w: d.b, h: d.h }),
      vol: (d) => 0.5 * d.b * d.h * d.L,
      formula: 'V = ½ × b × h × L',
      sub: (d) => `½ × ${d.b} × ${d.h} × ${d.L}`,
      dims: [['b', 'Triangle base'], ['h', 'Triangle height'], ['L', 'Prism length']],
    },
    cyl: {
      name: 'Cylinder', area: () => 1,
      ratios: () => ({ r: rand(0.3, 0.6), h: rand(0.6, 1.8) }),
      side: (d) => ({ w: 2 * d.r, h: d.h }),
      vol: (d) => Math.PI * d.r ** 2 * d.h,
      formula: 'V = πr²h',
      sub: (d) => `π(${d.r})²(${d.h})`,
      dims: [['r', 'Radius', 'Diameter'], ['h', 'Height']],
    },
    cone: {
      name: 'Cone', area: (z) => (1 - z) ** 2,
      ratios: () => ({ r: rand(0.4, 0.65), h: rand(0.8, 1.6) }),
      side: (d) => ({ w: 2 * d.r, h: d.h }),
      vol: (d) => (Math.PI * d.r ** 2 * d.h) / 3,
      formula: 'V = ⅓πr²h',
      sub: (d) => `⅓π(${d.r})²(${d.h})`,
      dims: [['r', 'Base radius', 'Base diameter'], ['h', 'Height']],
    },
    pyramid: {
      name: 'Square pyramid', area: (z) => (1 - z) ** 2,
      ratios: () => ({ s: rand(0.9, 1.3), h: rand(0.6, 1.3) }),
      side: (d) => ({ w: d.s, h: d.h }),
      vol: (d) => (d.s ** 2 * d.h) / 3,
      formula: 'V = ⅓s²h',
      sub: (d) => `⅓(${d.s})²(${d.h})`,
      dims: [['s', 'Base edge'], ['h', 'Height']],
    },
  };

  // Base colours (hue, saturation) — deliberately unrelated to density so colour is no hint.
  const PALETTE = [[8, 62], [26, 70], [44, 75], [140, 40], [175, 45], [205, 55], [228, 40], [265, 40], [330, 45], [30, 25], [210, 10]];

  // ---------------------------------------------------------------------------
  // Problem generation
  // ---------------------------------------------------------------------------
  const FLOAT_SHARE = 0.5; // floaters : sinkers = 1 : 1

  function targetDensity(liq) {
    const L = LIQUIDS[liq].rho;
    const floats = chance(FLOAT_SHARE);
    if (liq === 'mercury') return floats ? rand(1.2, 13.0) : rand(14.2, 21.4);
    if (floats) {
      if (liq === 'sea' && chance(0.2)) return rand(1.002, 1.012); // sinks in fresh water, floats in sea water
      return chance(0.55) ? rand(0.12, 0.9) * L : rand(0.9, 0.985) * L;
    }
    const u = Math.random();
    if (u < 0.45) return rand(1.015, 1.12) * L;
    if (u < 0.8) return rand(1.12, 3.0) * L;
    return rand(3.0, 11.4);
  }

  function chooseLiquid(level) {
    if (level <= 2) return 'water';
    if (level === 3) return chance(0.5) ? 'sea' : 'mercury';
    return pickWeighted({ water: 0.4, sea: 0.3, mercury: 0.3 });
  }

  /** liq: force a liquid (from the clickable tank sign); otherwise use the level's usual liquids. */
  function makeProblem(level, liq) {
    for (let i = 0; i < 500; i++) {
      const p = tryProblem(level, liq || chooseLiquid(level));
      if (p) return p;
    }
    throw new Error('Could not generate a problem');
  }

  function tryProblem(level, liqKey) {
    const shapeKey = pick(Object.keys(SHAPES));
    const shape = SHAPES[shapeKey];
    const target = targetDensity(liqKey);
    let proportions = shape.ratios();

    const given = [['Shape', shape.name]];
    const steps = [];
    let rho;          // density in g/cm³, computed from the numbers shown
    let rhoShown;     // density in the comparison unit, as a number
    let unit;         // comparison unit

    if (level === 1) {
      const s = sig(target, 3);
      rho = +s; rhoShown = rho; unit = 'g/cm³';
      given.push(['Density', `${s} g/cm³`]);
      steps.push(`Object: ρ = ${s} g/cm³`);
    } else if (level === 2 || level === 3) {
      const Vcm = logRand(4, 150000);
      const opts = [];
      if (Vcm < 3000) opts.push('g-cm3', 'g-mL');
      if (Vcm >= 3000 && Vcm < 20000) opts.push('g-cm3');
      if (Vcm >= 800) opts.push('kg-L');
      if (Vcm >= 20000) opts.push('kg-m3');
      const U = {
        'g-cm3': { mU: 'g', mF: 1, vU: 'cm³', vF: 1, rU: 'g/cm³' },
        'g-mL': { mU: 'g', mF: 1, vU: 'mL', vF: 1, rU: 'g/mL' },
        'kg-L': { mU: 'kg', mF: 1000, vU: 'L', vF: 1000, rU: 'kg/L' },
        'kg-m3': { mU: 'kg', mF: 1000, vU: 'm³', vF: 1e6, rU: 'kg/m³' },
      }[pick(opts)];
      const mStr = sig((target * Vcm) / U.mF, 3);
      const vStr = sig(Vcm / U.vF, 3);
      const m = +mStr, v = +vStr;
      rhoShown = m / v; unit = U.rU;
      rho = (m * U.mF) / (v * U.vF);
      given.push(['Mass', `${mStr} ${U.mU}`], ['Volume', `${vStr} ${U.vU}`]);
      steps.push(`ρ = m ÷ V = ${mStr} ${U.mU} ÷ ${vStr} ${U.vU} = <b>${sig(rhoShown, 3)} ${U.rU}</b>`);
    } else {
      // Levels 4 & 5: dimensions + mass
      const imperial = level === 5;
      const sys = imperial ? (chance(0.15) ? 'ft' : 'in') : (chance(0.15) ? 'm' : 'cm');
      const toCm = { cm: 1, m: 100, in: 2.54, ft: 30.48 }[sys];
      const c = { cm: logRand(2.5, 30), m: rand(0.35, 1.2), in: logRand(1, 12), ft: rand(1, 3) }[sys];

      // Build displayed dimensions, then parse back so all maths uses what students see.
      const d = {};
      const dimLines = [];
      for (const [key, label, altLabel] of shape.dims) {
        const raw = c * proportions[key];
        if (altLabel && chance(0.5)) {
          const dStr = dimStr(2 * raw);
          d[key] = +dStr / 2;
          given.push([altLabel, `${dStr} ${sys}`]);
          dimLines.push(`r = d ÷ 2 = ${dStr} ÷ 2 = ${trim(d[key])} ${sys}`);
        } else {
          const s = dimStr(raw);
          d[key] = +s;
          given.push([label, `${s} ${sys}`]);
        }
        if (d[key] <= 0) return null;
      }
      proportions = d;
      const Vsys = shape.vol(d);
      const Vcm = Vsys * toCm ** 3;
      const massG = target * Vcm;
      const sub = {};
      for (const k of Object.keys(d)) sub[k] = trim(d[k]);

      steps.push(...dimLines);
      steps.push(`${shape.formula} = ${shape.sub(sub)} = ${sig(Vsys, 3)} ${sys}³`);

      let mU, mStr, mInBase, baseMassUnit;
      if (sys === 'cm') {
        baseMassUnit = 'g';
        if (massG < 1000) { mU = 'g'; mStr = sig(massG, 3); mInBase = +mStr; }
        else {
          mU = 'kg'; mStr = sig(massG / 1000, 3); mInBase = +mStr * 1000;
          steps.push(`m = ${mStr} kg = ${trim(mInBase)} g`);
        }
        unit = 'g/cm³';
      } else if (sys === 'm') {
        baseMassUnit = 'kg'; mU = 'kg'; mStr = sig(massG / 1000, 3); mInBase = +mStr;
        unit = 'kg/m³';
      } else {
        baseMassUnit = 'lb';
        const lb = massG / 453.592;
        if (lb < 1 && sys === 'in') {
          mU = 'oz'; mStr = sig(lb * 16, 3); mInBase = +mStr / 16;
          steps.push(`m = ${mStr} oz ÷ 16 = ${sig(mInBase, 3)} lb`);
        } else { mU = 'lb'; mStr = sig(lb, 3); mInBase = +mStr; }
        unit = 'lb/ft³';
      }
      given.push(['Mass', `${mStr} ${mU}`]);

      const rhoSys = mInBase / Vsys; // base-mass per sys³
      if (sys === 'in') {
        steps.push(`ρ = m ÷ V = ${sig(mInBase, 3)} lb ÷ ${sig(Vsys, 3)} in³ = ${sig(rhoSys, 4)} lb/in³`);
        rhoShown = rhoSys * 1728;
        steps.push(`${sig(rhoSys, 4)} lb/in³ × 1728 in³/ft³ = <b>${sig(rhoShown, 3)} lb/ft³</b>`);
      } else {
        rhoShown = rhoSys;
        steps.push(`ρ = m ÷ V = ${sig(mInBase, 3)} ${baseMassUnit} ÷ ${sig(Vsys, 3)} ${sys}³ = <b>${sig(rhoShown, 3)} ${unit}</b>`);
      }
      rho = rhoShown / LIQ_VALUE[unit].water; // → g/cm³
    }

    const obj = {
      level, shapeKey, rho, rhoShown, unit, proportions,
      objGiven: given, objSteps: steps, color: pick(PALETTE),
    };
    return withLiquid(obj, liqKey);
  }

  /** Put an object in a liquid: works out the verdict and explanation, or null if it's too close to call. */
  function withLiquid(p, liqKey) {
    const liq = LIQUIDS[liqKey];
    const { rho, rhoShown, unit } = p;
    const ratio = rho / liq.rho;
    const margin = liqKey === 'mercury' ? 0.02 : 0.012;
    if (!isFinite(ratio) || Math.abs(ratio - 1) < margin) return null;
    // the rounded value shown in the explanation must still compare the right way
    const liqVal = LIQ_VALUE[unit][liqKey];
    if ((+sig(rhoShown, 3) - liqVal) * (ratio - 1) <= 0) return null;

    const floats = ratio < 1;
    const liqStr = `${LIQ_SHOWN[unit][liqKey]} ${unit}`;
    const objStr = `${sig(rhoShown, 3)} ${unit}`;
    const conclusion = floats
      ? `${objStr} &lt; ${liqStr}, so it <span class="f">floats</span> — about ${Math.round(ratio * 100)}% of it below the surface.`
      : `${objStr} &gt; ${liqStr}, so it <span class="s">sinks</span>.`;

    return {
      ...p, liqKey, ratio, floats, conclusion,
      given: [...p.objGiven, ['Liquid', liq.name]],
      steps: [...p.objSteps, `${liq.name}: ρ = ${liqStr}`],
    };
  }

  // ---------------------------------------------------------------------------
  // Physics body
  // ---------------------------------------------------------------------------
  /** prev: keep an existing body's size and position (used when the liquid changes before the drop). */
  function makeBody(p, prev) {
    const shape = SHAPES[p.shapeKey];
    const sv = shape.side(p.proportions);
    let sc = rand(85, 112) / Math.max(sv.w, sv.h);
    sc = Math.min(sc, 125 / sv.h, 230 / sv.w);
    const w = prev ? prev.w : sv.w * sc, h = prev ? prev.h : sv.h * sc;

    // cumulative submerged-volume fraction vs. depth
    const N = 200, tbl = new Float64Array(N + 1);
    for (let i = 1; i <= N; i++) {
      tbl[i] = tbl[i - 1] + 0.5 * (shape.area((i - 1) / N) + shape.area(i / N)) / N;
    }
    for (let i = 1; i <= N; i++) tbl[i] /= tbl[N];
    const frac = (depth) => {
      const u = clamp(depth / h, 0, 1) * N;
      const i = Math.min(N - 1, Math.floor(u));
      return tbl[i] + (tbl[i + 1] - tbl[i]) * (u - i);
    };

    const r = 1 / p.ratio; // ρ_liquid / ρ_object
    const b = {
      shape: p.shapeKey, w, h, x: prev ? prev.x : rand(300, 500), yb: prev ? prev.yb : -20, v: 0, frac, r,
      color: p.color, deq: null, kq: 0, kl: 0, alpha: 1,
    };

    if (p.floats) {
      // equilibrium depth where submerged fraction = ρ_obj / ρ_liq
      let lo = 0, hi = h;
      for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (frac(mid) < p.ratio) lo = mid; else hi = mid; }
      b.deq = (lo + hi) / 2;
      const slope = (frac(b.deq + 1) - frac(b.deq - 1)) / 2;
      const omega = Math.sqrt((G * r * slope) / (1 + CA));
      b.kl = 2 * 0.16 * omega * (1 + CA); // light damping → visible bobbing
      b.kq = (0.55 * r) / h;              // form drag when plunging in
    } else {
      // Terminal speed rises with how much denser the object is than the liquid.
      const excess = p.ratio - 1;
      const vt = 55 + 520 * Math.sqrt(Math.min(1, excess / 8));
      b.kq = (G * (1 - r)) / (vt * vt);
      b.kl = 0;
    }
    return b;
  }

  function stepBody(b, dt) {
    const prevDepth = clamp(b.yb - SURF, 0, b.h);
    const f = b.frac(prevDepth);
    let a = G * (1 - b.r * f);
    a -= b.kq * b.v * Math.abs(b.v) * f;
    a -= b.kl * b.v * (f > 0 ? 1 : 0);
    a /= 1 + CA * b.r * f;
    b.v += a * dt;
    b.yb += b.v * dt;

    if (b.yb >= INNER.bottom) {
      b.yb = INNER.bottom;
      if (b.v > 60) { b.v *= -0.12; bottomPuff(b); } else b.v = 0;
    }
    const depth = clamp(b.yb - SURF, 0, b.h);
    if (prevDepth === 0 && depth > 0 && b.v > 0) splash(b);
    if (depth > 0) couple(b, depth);
  }

  // ---------------------------------------------------------------------------
  // Liquid surface (1-D damped wave equation), droplets and bubbles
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
    const heavy = liquidKey() === 'mercury';
    kick(b.x, b.w / 2 + 6, v * 0.45);
    for (let i = 0; i < NW; i++) {
      const dx = Math.abs(wx(i) - b.x) - b.w / 2;
      if (dx > 0 && dx < 40) wv[i] -= v * 0.25 * (1 - dx / 40);
    }
    const n = Math.min(46, Math.floor(v / (heavy ? 22 : 11)));
    for (let k = 0; k < n; k++) {
      const side = chance(0.5) ? -1 : 1;
      drops.push({
        x: b.x + side * (b.w / 2) * rand(0.6, 1.1),
        y: SURF - 2,
        vx: side * rand(40, 230),
        vy: -v * rand(0.25, 0.75) * (heavy ? 0.6 : 1),
        r: rand(1.5, 4),
      });
    }
    if (LIQUIDS[liquidKey()].bubbles) {
      for (let k = 0; k < Math.min(25, v / 18); k++) {
        bubbles.push({ x: b.x + rand(-b.w / 2, b.w / 2), y: SURF + rand(5, 50), r: rand(1.5, 4.5), ph: rand(0, 6) });
      }
    }
  }

  function bottomPuff(b) {
    if (!LIQUIDS[liquidKey()].bubbles) return;
    for (let k = 0; k < 6; k++) {
      bubbles.push({ x: b.x + rand(-b.w / 2, b.w / 2), y: INNER.bottom - rand(2, 10), r: rand(1, 2.5), ph: rand(0, 6) });
    }
  }

  // Object motion near the surface pushes the liquid around it.
  function couple(b, depth) {
    if (depth >= b.h + 5) return;
    for (let i = 0; i < NW; i++) {
      const dx = Math.abs(wx(i) - b.x) - b.w / 2;
      if (dx > -4 && dx < 22) wv[i] += b.v * SUBSTEP * 1.6 * (1 - Math.max(0, dx) / 22);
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

    if (body && LIQUIDS[liquidKey()].bubbles && body.v > 25 && body.yb - body.h > SURF + 4 && chance(body.v * dt * 0.05)) {
      const side = chance(0.5) ? -1 : 1;
      bubbles.push({ x: body.x + side * body.w * rand(0.15, 0.45), y: body.yb - body.h + rand(0, 6), r: rand(1.2, 3.5), ph: rand(0, 6) });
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

  const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

  function shapePath(b, x, yb) {
    const { w, h } = b;
    const l = x - w / 2, r = x + w / 2, t = yb - h;
    ctx.beginPath();
    switch (b.shape) {
      case 'sphere': ctx.arc(x, yb - h / 2, w / 2, 0, Math.PI * 2); break;
      case 'cube': case 'rect': case 'cyl': ctx.rect(l, t, w, h); break;
      default: ctx.moveTo(l, yb); ctx.lineTo(x, t); ctx.lineTo(r, yb); ctx.closePath();
    }
  }

  function drawBody(b) {
    const { w, h, x, yb } = b;
    const [hue, sat] = b.color;
    const l = x - w / 2, t = yb - h;
    ctx.save();
    ctx.globalAlpha = b.alpha;

    let fill;
    switch (b.shape) {
      case 'sphere': {
        fill = ctx.createRadialGradient(x - w * 0.18, t + h * 0.3, w * 0.05, x, yb - h / 2, w / 2);
        fill.addColorStop(0, hsl(hue, sat, 78)); fill.addColorStop(0.55, hsl(hue, sat, 52)); fill.addColorStop(1, hsl(hue, sat, 30));
        break;
      }
      case 'cyl': case 'cone': {
        fill = ctx.createLinearGradient(l, 0, l + w, 0);
        fill.addColorStop(0, hsl(hue, sat, 32)); fill.addColorStop(0.32, hsl(hue, sat, 66));
        fill.addColorStop(0.55, hsl(hue, sat, 52)); fill.addColorStop(1, hsl(hue, sat, 28));
        break;
      }
      case 'tri': {
        fill = ctx.createLinearGradient(0, t, 0, yb);
        fill.addColorStop(0, hsl(hue, sat, 62)); fill.addColorStop(1, hsl(hue, sat, 42));
        break;
      }
      default: {
        fill = ctx.createLinearGradient(l, t, l + w, yb);
        fill.addColorStop(0, hsl(hue, sat, 62)); fill.addColorStop(1, hsl(hue, sat, 42));
      }
    }
    shapePath(b, x, yb);
    ctx.fillStyle = fill;
    ctx.fill();

    // face details
    ctx.save();
    shapePath(b, x, yb); ctx.clip();
    if (b.shape === 'pyramid') {
      ctx.beginPath(); ctx.moveTo(x, t); ctx.lineTo(x + w / 2, yb); ctx.lineTo(x + w * 0.08, yb); ctx.closePath();
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, t); ctx.lineTo(x + w * 0.08, yb);
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    } else if (b.shape === 'cube' || b.shape === 'rect') {
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath(); ctx.moveTo(l + 1.5, yb); ctx.lineTo(l + 1.5, t + 1.5); ctx.lineTo(l + w, t + 1.5); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.moveTo(l + w - 1.5, t); ctx.lineTo(l + w - 1.5, yb - 1.5); ctx.lineTo(l, yb - 1.5); ctx.stroke();
    } else if (b.shape === 'cyl') {
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(l, t + 1); ctx.lineTo(l + w, t + 1); ctx.stroke();
    } else if (b.shape === 'tri') {
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(l, yb); ctx.lineTo(x, t); ctx.stroke();
    }
    ctx.restore();

    shapePath(b, x, yb);
    ctx.strokeStyle = hsl(hue, sat, 20, 0.85);
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // lifting eyelet
    ctx.beginPath();
    ctx.arc(x, t - 4, 4, 0, Math.PI * 2);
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
    // bench
    const bg = ctx.createLinearGradient(0, TANK.bottom, 0, H);
    bg.addColorStop(0, '#8a6a4b'); bg.addColorStop(1, '#6b4f36');
    ctx.fillStyle = bg; ctx.fillRect(0, TANK.bottom, W, H - TANK.bottom);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(0, TANK.bottom, W, 2);
    // crane rail
    ctx.fillStyle = '#6f7785'; ctx.fillRect(20, RAIL_Y - 5, W - 40, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(20, RAIL_Y - 5, W - 40, 2);
    // tank back panel
    ctx.fillStyle = 'rgba(205,222,238,0.45)';
    ctx.fillRect(INNER.l, TANK.top, INNER.r - INNER.l, INNER.bottom - TANK.top);
  }

  function drawTankFront() {
    ctx.save();
    // walls
    ctx.fillStyle = 'rgba(170,200,225,0.55)';
    ctx.fillRect(TANK.l, TANK.top, TANK.wall, TANK.bottom - TANK.top);
    ctx.fillRect(TANK.r - TANK.wall, TANK.top, TANK.wall, TANK.bottom - TANK.top);
    ctx.fillRect(TANK.l, INNER.bottom, TANK.r - TANK.l, TANK.wall);
    ctx.strokeStyle = 'rgba(90,120,150,0.8)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(TANK.l, TANK.top, TANK.r - TANK.l, TANK.bottom - TANK.top);
    ctx.strokeRect(INNER.l, TANK.top, INNER.r - INNER.l, INNER.bottom - TANK.top);
    // glass highlights
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(INNER.l + 14, TANK.top + 10, 6, INNER.bottom - TANK.top - 20);
    ctx.fillRect(INNER.l + 26, TANK.top + 10, 2, INNER.bottom - TANK.top - 20);
    // depth ticks
    ctx.strokeStyle = 'rgba(70,90,115,0.5)'; ctx.lineWidth = 1;
    for (let y = SURF; y <= INNER.bottom - 10; y += 20) {
      const len = (y - SURF) % 100 === 0 ? 14 : 7;
      ctx.beginPath(); ctx.moveTo(INNER.r, y + 0.5); ctx.lineTo(INNER.r - len, y + 0.5); ctx.stroke();
    }
    // liquid label plaque — click it (or press L) to change the liquid
    const name = LIQUIDS[liquidKey()].name.toUpperCase();
    const live = body && canChangeLiquid();
    ctx.font = '600 12px system-ui, sans-serif';
    const label = live ? `${name}  ⇄` : name;
    const tw = ctx.measureText(label).width + 18;
    const px = TANK.r - tw - 30, py = TANK.bottom + 8;
    plaqueRect = live ? { x: px - 4, y: py - 4, w: tw + 8, h: 28 } : null;
    ctx.fillStyle = live && plaqueHover ? '#fffaf0' : '#f3efe6';
    ctx.strokeStyle = live && plaqueHover ? '#2f6fde' : '#5b4a36';
    ctx.lineWidth = live && plaqueHover ? 2 : 1;
    ctx.beginPath(); ctx.roundRect(px, py, tw, 20, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3d3326'; ctx.textBaseline = 'middle';
    ctx.fillText(label, px + 9, py + 10.5);
    if (live) {
      ctx.font = 'italic 12px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,248,235,0.85)';
      ctx.textAlign = 'right';
      ctx.fillText('click the sign to change the liquid', px - 10, py + 10.5);
      ctx.textAlign = 'left';
    }
    ctx.restore();
  }

  function drawLiquid() {
    const L = LIQUIDS[liquidKey()];
    liquidPath();
    const g = ctx.createLinearGradient(0, SURF - 10, 0, INNER.bottom);
    g.addColorStop(0, L.top); g.addColorStop(1, L.bot);
    ctx.fillStyle = g;
    ctx.fill();

    // ghost outline of the submerged part, so it stays visible in opaque mercury
    if (body && body.yb > SURF) {
      ctx.save();
      liquidPath(); ctx.clip();
      shapePath(body, body.x, body.yb);
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = L.ghost; ctx.lineWidth = 1.5;
      ctx.globalAlpha = body.alpha;
      ctx.stroke();
      ctx.restore();
    }

    // surface highlight
    ctx.beginPath();
    for (let i = 0; i < NW; i++) ctx.lineTo(wx(i), SURF + wh[i]);
    ctx.strokeStyle = L.line; ctx.lineWidth = 2; ctx.stroke();

    // bubbles
    for (const q of bubbles) {
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
    }
    // droplets
    ctx.fillStyle = L.drop;
    for (const d of drops) { ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill(); }
  }

  function drawCrane() {
    if (!body) return;
    const x = body.x;
    // trolley
    ctx.fillStyle = '#4c5462';
    ctx.beginPath(); ctx.roundRect(x - 16, RAIL_Y - 8, 32, 16, 3); ctx.fill();
    // cable
    ctx.strokeStyle = '#3c424d'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, RAIL_Y + 8); ctx.lineTo(x, hookY); ctx.stroke();
    // hook
    ctx.strokeStyle = '#3c424d'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, hookY);
    ctx.lineTo(x, hookY + 6);
    ctx.arc(x - 4, hookY + 6, 4, 0, Math.PI * 0.85);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    drawCrane();
    if (body) drawBody(body);
    drawLiquid();
    drawTankFront();
  }

  // ---------------------------------------------------------------------------
  // Game state
  // ---------------------------------------------------------------------------
  let level = clamp(+store.get('level', 1) || 1, 1, 5);
  let roundSecs = [60, 120, 180].includes(store.get('roundSecs', 60)) ? store.get('roundSecs', 60) : 60;
  let round = null; // { secs, endAt, correct, wrong, pending, streak, bestStreak } while a timed round is running
  // Practice streak and best-ever streak (practice or rounds), per level.
  let streaks = store.get('streaks', {}) || {};
  let scoreTo = null; // where the current answer counts: 'round', 'practice', or null once counted
  let problem = null, body = null;
  let state = 'idle';   // lowering | ready | falling | settled | leaving
  let stateT = 0;       // time in current state
  let choice = null;
  let hookY = 40;
  let settleT = 0;
  let dwellT = 0;
  let liquidOverride = null; // liquid picked with the tank sign; kept until the level changes
  let startInWater = true;   // the first object after the page loads is always in fresh water
  let plaqueRect = null;     // where the clickable liquid sign was last drawn
  let plaqueHover = false;

  const liquidKey = () => (problem ? problem.liqKey : 'water');
  const hangY = () => SURF - HANG_GAP;

  const $ = (id) => document.getElementById(id);
  const el = {
    given: $('given'), btnFloat: $('btnFloat'), btnSink: $('btnSink'), result: $('result'),
    verdict: $('verdict'), explain: $('explain'), timerBar: $('timerBar'), btnNext: $('btnNext'),
    levelDesc: $('levelDesc'), auto: $('autoAdvance'),
    btnStart: $('btnStart'), btnStop: $('btnStop'), clock: $('clock'), tCorrect: $('tCorrect'), tWrong: $('tWrong'),
    over: $('roundOver'), rateCorrect: $('rateCorrect'), rateWrong: $('rateWrong'), overSummary: $('overSummary'),
    btnAgain: $('btnAgain'), btnDone: $('btnDone'), overStreak: $('overStreak'),
    streak: $('streak'), streakNow: $('streakNow'), streakBest: $('streakBest'), streakLevel: $('streakLevel'),
  };

  // ---------------------------------------------------------------------------
  // Streaks: a practice streak per level, a fresh streak each timed round,
  // and a best-ever streak per level that either can beat.
  // ---------------------------------------------------------------------------
  const levelStreak = () => (streaks[level] ||= { cur: 0, best: 0 });

  function renderStreak(bump) {
    const s = levelStreak();
    const cur = round ? round.streak : s.cur;
    el.streakNow.textContent = cur;
    el.streakBest.textContent = s.best;
    el.streakLevel.textContent = level;
    el.streak.classList.toggle('hot', cur >= 3);
    el.streak.classList.remove('bump');
    if (bump) { void el.streak.offsetWidth; el.streak.classList.add('bump'); }
  }

  function recordStreak(correct, where) {
    const s = levelStreak();
    let cur;
    if (where === 'round') {
      cur = round.streak = correct ? round.streak + 1 : 0;
      round.bestStreak = Math.max(round.bestStreak, cur);
    } else {
      cur = s.cur = correct ? s.cur + 1 : 0;
    }
    if (cur > s.best) { s.best = cur; if (where === 'round') round.newBest = true; }
    store.set('streaks', streaks);
    renderStreak(correct);
  }

  // ---------------------------------------------------------------------------
  // Timed rounds: score = correct per minute vs incorrect per minute
  // ---------------------------------------------------------------------------
  const fmtClock = (secs) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const perMinute = (n, secs) => { const v = n / (secs / 60); return v >= 10 ? String(Math.round(v)) : v.toFixed(1); };

  function setRoundSecs(secs) {
    roundSecs = secs;
    store.set('roundSecs', secs);
    for (const b of document.querySelectorAll('.seg[data-secs]')) b.setAttribute('aria-pressed', String(+b.dataset.secs === secs));
    el.clock.textContent = fmtClock(secs);
  }

  function renderTally() {
    el.tCorrect.textContent = round.correct;
    el.tWrong.textContent = round.wrong;
  }

  function startRound() {
    closeOverlay();
    // The clock starts when the first object is ready to answer (endAt is set then).
    round = { secs: roundSecs, endAt: null, correct: 0, wrong: 0, pending: null, lastShown: -1,
              streak: 0, bestStreak: 0, newBest: false };
    scoreTo = null; // an answer already given to the current object stays practice-only
    document.body.classList.add('in-round');
    for (const b of document.querySelectorAll('#levels button')) b.disabled = true;
    el.clock.textContent = fmtClock(round.secs);
    el.clock.parentElement.classList.remove('urgent');
    renderTally();
    renderStreak(false);
    leave(); // fresh object for the start of the round
  }

  function finishRound(showResults) {
    const r = round;
    if (!r) return;
    if (r.pending) { // an answer given before time ran out still counts
      r[r.pending]++;
      recordStreak(r.pending === 'correct', 'round');
      scoreTo = null;
    }
    round = null;
    renderStreak(false);
    document.body.classList.remove('in-round');
    for (const b of document.querySelectorAll('#levels button')) b.disabled = false;
    if (!showResults) return;
    el.rateCorrect.textContent = perMinute(r.correct, r.secs);
    el.rateWrong.textContent = perMinute(r.wrong, r.secs);
    const mins = r.secs / 60;
    el.overStreak.innerHTML = r.bestStreak === 0 ? ''
      : `Longest streak: ${r.bestStreak} in a row` +
        (r.newBest ? ` · <span class="new-best">a new best for Level ${level}!</span>` : '');
    el.overSummary.textContent =
      `Level ${level} · ${mins}-minute round · ${r.correct} correct, ${r.wrong} incorrect`;
    el.over.classList.remove('leaving');
    el.over.hidden = false;
    el.btnAgain.focus();
  }

  function closeOverlay() {
    if (el.over.hidden || el.over.classList.contains('leaving')) return;
    el.over.classList.add('leaving');
    setTimeout(() => { el.over.hidden = true; el.over.classList.remove('leaving'); }, 250);
  }

  function tickRound(now) {
    if (!round || round.endAt === null) return;
    const left = Math.max(0, Math.ceil((round.endAt - now) / 1000));
    if (left !== round.lastShown) {
      round.lastShown = left;
      el.clock.textContent = fmtClock(left);
      el.clock.parentElement.classList.toggle('urgent', left <= 10);
    }
    if (now >= round.endAt) finishRound(true);
  }

  function setLevel(n) {
    level = n;
    store.set('level', n);
    document.body.dataset.level = n;
    for (const b of document.querySelectorAll('#levels button')) {
      b.setAttribute('aria-pressed', String(+b.dataset.level === n));
    }
    el.levelDesc.textContent = LEVELS[n];
    renderStreak(false);
    liquidOverride = null;
    if (body && state !== 'idle') leave(); else newProblem();
  }

  function newProblem() {
    problem = makeProblem(level, liquidOverride || (startInWater ? 'water' : null));
    startInWater = false;
    body = makeBody(problem);
    body.yb = -10;
    hookY = body.yb - body.h - 8;
    choice = null;
    drops = []; bubbles = [];
    setState('lowering');

    renderGiven();
    el.result.hidden = true;
    for (const b of [el.btnFloat, el.btnSink]) { b.disabled = true; b.classList.remove('chosen'); }
  }

  function renderGiven() {
    el.given.innerHTML = problem.given.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    canvas.setAttribute('aria-label', `A ${problem.given[0][1].toLowerCase()} hangs above a tank of ${LIQUIDS[problem.liqKey].name.toLowerCase()}. Press L to change the liquid.`);
  }

  // The liquid can be swapped until the student answers.
  const canChangeLiquid = () => (state === 'lowering' || state === 'ready') && !choice;

  function cycleLiquid() {
    if (!canChangeLiquid()) return;
    const order = ['water', 'sea', 'mercury', 'alcohol'];
    const next = order[(order.indexOf(problem.liqKey) + 1) % order.length];
    liquidOverride = next;
    const same = withLiquid(problem, next); // same object, new liquid
    if (same) {
      problem = same;
      body = makeBody(problem, body);
      renderGiven();
    } else {
      newProblem(); // too close to call in the new liquid: bring in a fresh object
    }
    kick((INNER.l + INNER.r) / 2, (INNER.r - INNER.l) / 2, 25);
  }

  function setState(s) { state = s; stateT = 0; }

  function answer(c) {
    if (state !== 'ready' && state !== 'lowering') return;
    if (choice) return;
    choice = c;
    (c === 'float' ? el.btnFloat : el.btnSink).classList.add('chosen');
    el.btnFloat.disabled = el.btnSink.disabled = true;
    el.result.hidden = false;
    el.verdict.className = 'verdict wait';
    el.verdict.textContent = `You said “${c === 'float' ? 'Float' : 'Sink'}”. Watch…`;
    el.explain.innerHTML = '';
    el.timerBar.style.width = '0';
    el.btnNext.hidden = true;
    // Recorded now, so an answer given just before time runs out still counts; shown when revealed.
    scoreTo = round ? 'round' : 'practice';
    if (round) round.pending = (c === 'float') === problem.floats ? 'correct' : 'wrong';
    if (state === 'ready') release();
  }

  function release() {
    setState('falling');
    settleT = 0;
  }

  function reveal() {
    setState('settled');
    dwellT = 0;
    const correct = (choice === 'float') === problem.floats;
    if (round && round.pending) { round[round.pending]++; round.pending = null; renderTally(); }
    if (scoreTo === 'practice' || (scoreTo === 'round' && round)) recordStreak(correct, scoreTo);
    scoreTo = null;

    el.verdict.className = 'verdict ' + (correct ? 'good' : 'bad');
    el.verdict.textContent = correct
      ? `✓ Correct — it ${problem.floats ? 'floats' : 'sinks'}!`
      : `✗ Not quite — it ${problem.floats ? 'floats' : 'sinks'}.`;
    el.explain.innerHTML =
      problem.steps.map((s) => `<li>${s}</li>`).join('') +
      `<li class="conclusion">${problem.conclusion}</li>`;
    el.btnNext.hidden = false;
  }

  function leave() {
    setState('leaving');
    el.btnFloat.disabled = el.btnSink.disabled = true;
  }

  function update(dt) {
    stateT += dt;
    switch (state) {
      case 'lowering': {
        const T = 0.9;
        const u = Math.min(1, stateT / T);
        const e = 1 - (1 - u) ** 3;
        body.yb = -10 + (hangY() + 10) * e;
        hookY = body.yb - body.h - 8;
        if (u >= 1) {
          if (round && round.endAt === null) round.endAt = performance.now() + round.secs * 1000;
          if (choice) release();
          else {
            setState('ready');
            el.btnFloat.disabled = el.btnSink.disabled = false;
          }
        }
        break;
      }
      case 'ready': {
        body.yb = hangY() + Math.sin(stateT * 2.2) * 1.2;
        hookY = body.yb - body.h - 8;
        break;
      }
      case 'falling':
      case 'settled': {
        hookY += (40 - hookY) * Math.min(1, dt * 3);
        if (state === 'falling') {
          const onFloor = body.yb >= INNER.bottom - 0.01 && body.v === 0;
          const atRest = problem.floats
            ? stateT > 1.2 && Math.abs(body.v) < 5 && Math.abs(body.yb - SURF - body.deq) < 1.2
            : onFloor;
          settleT = atRest ? settleT + dt : 0;
          if (settleT > (problem.floats ? 0.25 : 0.5) || stateT > 16) reveal();
        } else if (el.auto.checked) {
          const dwell = round ? ROUND_DWELL : DWELL;
          dwellT += dt;
          el.timerBar.style.width = `${Math.min(100, (dwellT / dwell) * 100)}%`;
          if (dwellT >= dwell) leave();
        } else {
          el.timerBar.style.width = '0';
        }
        break;
      }
      case 'leaving': {
        body.alpha = Math.max(0, 1 - stateT / 0.4);
        hookY += (40 - hookY) * Math.min(1, dt * 3);
        if (stateT >= 0.45) newProblem();
        break;
      }
    }

    const sim = state === 'falling' || state === 'settled' || state === 'leaving';
    let t = dt;
    while (t > 1e-6) {
      const h = Math.min(SUBSTEP, t);
      if (sim && body) stepBody(body, h);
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
    tickRound(now);
    render();
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------------------
  // Wiring
  // ---------------------------------------------------------------------------
  el.btnFloat.addEventListener('click', () => answer('float'));
  el.btnSink.addEventListener('click', () => answer('sink'));
  el.btnNext.addEventListener('click', () => { if (state === 'settled') leave(); });
  el.btnStart.addEventListener('click', startRound);
  el.btnStop.addEventListener('click', () => finishRound(false));
  el.btnAgain.addEventListener('click', startRound);
  el.btnDone.addEventListener('click', closeOverlay);
  for (const b of document.querySelectorAll('.seg[data-secs]')) {
    b.addEventListener('click', () => setRoundSecs(+b.dataset.secs));
  }
  el.auto.checked = store.get('auto', true);
  el.auto.addEventListener('change', () => store.set('auto', el.auto.checked));
  for (const b of document.querySelectorAll('#levels button')) {
    b.addEventListener('click', () => { if (!round) setLevel(+b.dataset.level); });
  }
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (!el.over.hidden) { // results box is open: only its own keys
      if (k === 'escape') closeOverlay();
      return; // Enter/Space activate the focused button natively
    }
    if (k === 'f') answer('float');
    else if (k === 's') answer('sink');
    else if (k === 'l') cycleLiquid();
    else if ((k === 'n' || k === 'enter') && state === 'settled') { e.preventDefault(); leave(); }
    else if (k >= '1' && k <= '5' && !round) setLevel(+k);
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
  canvas.addEventListener('mousemove', (e) => {
    plaqueHover = onPlaque(e);
    canvas.style.cursor = plaqueHover ? 'pointer' : '';
  });
  canvas.addEventListener('mouseleave', () => { plaqueHover = false; canvas.style.cursor = ''; });

  // Expose the generator for testing in the console.
  window.FloatOrSink = { makeProblem, withLiquid, makeBody, SHAPES, LIQUIDS };

  resizeCanvas();
  setRoundSecs(roundSecs);
  setLevel(level);
  requestAnimationFrame((t) => { last = t; frame(t); });
})();
