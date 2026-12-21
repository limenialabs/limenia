// Plates are luminance data in figure space u∈[-1,1], v∈[0,1.6]. Dots read them, so a figure
// change never rebuilds geometry. RGBA8: R = luminance, G = part id × 50 (0 void, 1 left post, 2 beam,
// 3 right post, 4 sill), B = solid mask. Row 0 is v = 0 (the floor line).
export const PART = { VOID: 0, LEFT: 1, BEAM: 2, RIGHT: 3, SILL: 4 };
export const CENTROID = { 1: [-0.42, 0.64], 2: [0, 1.37], 3: [0.42, 0.64] };
export const OPENING = { u0: -0.29, u1: 0.29, v0: 0, v1: 1.295 };

function mkHash(seed) {
  return (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return h - Math.floor(h); };
}
function mkNoise(seed) {
  const hash = mkHash(seed);
  const vnoise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (x, y) => { let v = 0, amp = 0.5; for (let i = 0; i < 4; i++) { v += amp * (vnoise(x, y) * 2 - 1); x *= 2.03; y *= 2.03; amp *= 0.5; } return v; };
  return { vnoise, fbm };
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function sdBox(px, py, cx, cy, hx, hy) {
  const dx = Math.abs(px - cx) - hx, dy = Math.abs(py - cy) - hy;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}
const LX = -0.55, LZ = 0.56; // light dir (normalised below)
const LN = Math.hypot(-0.55, 0.62, 0.56);

function alloc(W, H) { return { W, H, data: new Uint8Array(W * H * 4) }; }
function put(p, i, L, part, solid) {
  const o = i * 4; p.data[o] = Math.max(0, Math.min(255, Math.round(L * 255))); p.data[o + 1] = part * 50; p.data[o + 2] = solid ? 255 : 0; p.data[o + 3] = 255;
}

// The threshold: two plain posts, one beam, a one-dot sill. shade = per-part multiplier (portraits).
export function gatePlate(W, H, { seed = 0, shade = [1, 1, 1, 1], grain = 0.05 } = {}) {
  const p = alloc(W, H);
  const { vnoise, fbm } = mkNoise(seed);
  for (let j = 0; j < H; j++) {
    const v = ((j + 0.5) / H) * 1.6;
    const ao = 0.62 + 0.38 * sstep(0, 0.22, v);
    for (let i = 0; i < W; i++) {
      const u = ((i + 0.5) / W) * 2 - 1;
      let dL = sdBox(u, v, -0.42, 0.64, 0.13, 0.64), dR = sdBox(u, v, 0.42, 0.64, 0.13, 0.64), dT = sdBox(u, v, 0, 1.37, 0.58, 0.075);
      const near = Math.min(dL, dR, dT);
      if (near < 0.05) { const n = 0.012 * fbm(u * 9 + seed * 3.1, v * 9); dL += n; dR += n; dT += n; }
      const aa = 0.006;
      const mL = 1 - sstep(-aa, aa, dL), mR = 1 - sstep(-aa, aa, dR), mT = 1 - sstep(-aa, aa, dT);
      let L = 0, part = 0;
      const g = grain * (vnoise(u * 22 + seed, v * 22) - 0.5);
      if (mT > 0.01) {
        const Lt = (0.30 + 0.55 * sstep(1.30, 1.445, v)) * shade[1];
        L = Math.max(L, mT * (Lt + g)); part = 2;
      }
      for (const [m, cx, sh, id] of [[mL, -0.42, shade[0], 1], [mR, 0.42, shade[2], 3]]) {
        if (m > 0.01) {
          const s = Math.max(-1, Math.min(1, (u - cx) / 0.13));
          const nz = Math.sqrt(1 - s * s);
          const ndl = (s * LX + nz * LZ) / LN;
          const Lj = (0.18 + 0.72 * Math.max(0, ndl)) * ao * sh;
          if (m * (Lj + g) > L) { L = m * (Lj + g); part = id; }
        }
      }
      const inOpen = Math.abs(u) < 0.29 && v < 1.295;
      if (inOpen && L < 0.05) L = 0.015 + 0.05 * sstep(0, 1.28, v);
      if (Math.abs(v - 0.016) < 0.014 && Math.abs(u) < 0.29) { L = 0.96 * shade[3]; part = 4; }
      put(p, j * W + i, L, part, part > 0 && L > 0.08);
    }
  }
  return p;
}

// The wall: one tile per record. Pass = dense rounded square, Hold = checker, Stop = rubble at the base.
export function wallPlate(W, H, verdicts, { seed = 7 } = {}) {
  const p = alloc(W, H);
  const { vnoise } = mkNoise(seed);
  const C = 12, cell = 2 / C, pad = cell * (1 / 12), tile = cell - 2 * pad;
  const rows = Math.max(1, Math.ceil(verdicts.length / C));
  for (let j = 0; j < H; j++) {
    const v = ((j + 0.5) / H) * 1.6;
    for (let i = 0; i < W; i++) {
      const u = ((i + 0.5) / W) * 2 - 1;
      const cx = Math.floor((u + 1) / cell), ry = Math.floor((1.6 - v) / cell);
      let L = 0.02;
      const idx = ry * C + cx;
      if (ry < rows + 1 && cx >= 0 && cx < C && idx < verdicts.length) {
        const lu = (u + 1 - cx * cell - pad) / tile, lv = (1.6 - v - ry * cell - pad) / tile; // 0..1, lv down
        if (lu >= 0 && lu <= 1 && lv >= 0 && lv <= 1) {
          const vd = verdicts[idx];
          const r = sdBox(lu, lv, 0.5, 0.5, 0.38, 0.38) - 0.1;
          if (vd === 'pass') L = r < 0 ? 0.82 : 0.02;
          else if (vd === 'hold') L = r < 0 && ((Math.floor(lu * 4) + Math.floor(lv * 4)) % 2 === 0) ? 0.78 : 0.02;
          else L = lv > 0.62 && vnoise(lu * 9 + idx, lv * 9) > 0.35 ? 0.66 : 0.02;
        }
      }
      put(p, j * W + i, L, 0, L > 0.1);
    }
  }
  return p;
}

// Footer: everything collapses into one line of dots across the full width.
export function linePlate(W, H) {
  const p = alloc(W, H);
  for (let j = 0; j < H; j++) {
    const v = ((j + 0.5) / H) * 1.6;
    for (let i = 0; i < W; i++) {
      const u = ((i + 0.5) / W) * 2 - 1;
      const L = Math.abs(v - 0.8) < 0.012 ? 0.96 * (1 - sstep(0.9, 1, Math.abs(u))) : 0.0;
      put(p, j * W + i, L, Math.abs(u) < 0.29 && L > 0 ? 4 : 0, L > 0);
    }
  }
  return p;
}

// Python: dots condense around the measured file cards (rects in figure units) + the threshold line.
export function haloPlate(W, H, rects, { vertical = true, seed = 3 } = {}) {
  const p = alloc(W, H);
  const { vnoise } = mkNoise(seed);
  for (let j = 0; j < H; j++) {
    const v = ((j + 0.5) / H) * 1.6;
    for (let i = 0; i < W; i++) {
      const u = ((i + 0.5) / W) * 2 - 1;
      let d = 9, inside = false;
      for (const r of rects) {
        const sd = sdBox(u, v, r.cx, r.cy, r.hx, r.hy);
        if (sd < 0) inside = true;
        d = Math.min(d, sd);
      }
      let L = inside ? 0 : 0.75 * Math.exp(-Math.max(0, d) / 0.045) + 0.05 * (vnoise(u * 22, v * 22) - 0.5);
      const line = vertical ? Math.abs(u - rects.lineU) : Math.abs(v - rects.lineV);
      if (!inside && line < 0.01) L = Math.max(L, 0.9);
      put(p, j * W + i, Math.max(0, L), 0, L > 0.1);
    }
  }
  return p;
}

// Lattice: square screen rotated 45°, anchored at the figure origin, pitch pf in figure units.
export function lattice(pf, { u0 = -1, u1 = 1, v0 = -0.02, v1 = 1.62, seed = 1 } = {}) {
  const c = Math.SQRT1_2, out = [];
  const N = Math.ceil(2.4 / pf);
  const rnd = mkHash(seed);
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
    const x = (i - j) * c * pf, y = (i + j) * c * pf;
    if (x < u0 || x > u1 || y < v0 || y > v1) continue;
    const s = rnd(i * 0.37, j * 0.71);
    const s2 = rnd(j * 1.3, i * 0.9);
    const cls = s2 < 0.65 ? 0 : s2 < 0.91 ? 1 : 2; // hover-particle-dissolve split 65 / 26 / 9
    const par = ((i + j) % 2 + 2) % 2;
    const coarse = (i % 2 === 0 && j % 2 === 0) ? 1 : 0;
    out.push(x, y, s, cls, par + 2 * coarse);
  }
  return new Float32Array(out);
}

export function samplePlate(p, u, v) {
  const i = Math.floor(((u + 1) / 2) * p.W), j = Math.floor((v / 1.6) * p.H);
  if (i < 0 || j < 0 || i >= p.W || j >= p.H) return { L: 0, part: 0 };
  const o = (j * p.W + i) * 4;
  return { L: p.data[o] / 255, part: Math.round(p.data[o + 1] / 50) };
}

// Figure rect for a box: contain-fit at aspect 1.25, centred. Shared by WebGL, DOM overlays and fallback.
export function fitRect(box, mode = 'contain') {
  const A = 1.25;
  let w, h;
  if (mode === 'width') { w = box.width; h = w / A; }
  else { w = Math.min(box.width, box.height * A); h = w / A; }
  return { x: box.left + (box.width - w) / 2, y: box.top + (box.height - h) / 2, w, h };
}
export const figToPx = (r, u, v) => [r.x + ((u + 1) / 2) * r.w, r.y + (1 - v / 1.6) * r.h];
export const pxToFig = (r, x, y) => [((x - r.x) / r.w) * 2 - 1, (1 - (y - r.y) / r.h) * 1.6];
