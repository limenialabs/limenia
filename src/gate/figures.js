// Point figures: states drawn as a list of dots in section space instead of a plate on the gate lattice. A section as tall
// as the registry can carry one from top to bottom, and it scrolls 1:1 with that section.
// Also: the text mask (where dots must dim) and the pairing that lets every dot of one figure travel to a dot of the next.
import { samplePlate } from './plates.js';

export const STRIDE = 7; // x, y, radius, tone, alpha, seed, kind
export const KIND = { PLAIN: 0, RECORD: 2, LINE: 3 };
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const tone = (L) => Math.pow(clamp01((L - 0.035) / 0.965), 1.25);
const hash = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7 + 74.7) * 43758.5453; return h - Math.floor(h); };
const radius = (P, T) => Math.min(P * Math.sqrt(T / Math.PI) * 0.82, 0.44 * P);

// ---------- text mask: one coarse map per section, measured at layout, read per dot ----------
const CELL = 6, SOFT = 20;
const SOLID = '.card, .btn, textarea, input, .ct-rail, .fcard, .ca-slot, .seg, .ring, .chip';
export class TextMask {
  constructor() { this.maps = []; this.vis = []; }
  build(sections) {
    this.maps = sections.map((el) => {
      const b = el.getBoundingClientRect(), w = Math.ceil(b.width / CELL), h = Math.ceil(b.height / CELL), d = new Uint8Array(w * h), solid = new Uint8Array(w * h);
      const paint = (r, px, py, hard) => {
        const x0 = r.left - b.left - px, x1 = r.right - b.left + px, y0 = r.top - b.top - py, y1 = r.bottom - b.top + py;
        for (let j = Math.max(0, Math.floor((y0 - SOFT) / CELL)); j <= Math.min(h - 1, (y1 + SOFT) / CELL); j++) for (let i = Math.max(0, Math.floor((x0 - SOFT) / CELL)); i <= Math.min(w - 1, (x1 + SOFT) / CELL); i++) {
          const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL, dist = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)), o = j * w + i;
          if (hard) { if (dist === 0) { solid[o] = 1; d[o] = 255; } continue; }
          d[o] = Math.max(d[o], 255 * (1 - clamp01(dist / SOFT)));
        }
      };
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), rg = document.createRange();
      for (let n; (n = tw.nextNode());) {
        if (!n.data.trim()) continue;
        rg.selectNodeContents(n);
        // side columns slide in from ±48 px: mask the place they settle in
        const col = n.parentElement.closest('[data-qcol]'), dx = col ? new DOMMatrixReadOnly(getComputedStyle(col).transform).m41 : 0;
        for (const r of rg.getClientRects()) if (r.width > 1) paint({ left: r.left - dx, right: r.right - dx, top: r.top, bottom: r.bottom }, 8, 3, false);
      }
      for (const s of el.querySelectorAll(SOLID)) { const r = s.getBoundingClientRect(); if (r.width > 1) paint(r, 0, 0, true); }
      return { el, w, h, d, solid, x: 0, y: 0, hpx: b.height };
    });
  }
  // once per frame: section origins in client px
  frame() {
    const H = innerHeight; this.vis.length = 0;
    for (const m of this.maps) { const b = m.el.getBoundingClientRect(); m.x = b.left; m.y = b.top; if (b.bottom > -40 && b.top < H + 40) this.vis.push(m); }
  }
  at(x, y) {
    if (y < 66) return 0.85; // nav bar
    for (const m of this.vis) {
      if (y < m.y || y >= m.y + m.hpx) continue;
      const i = Math.floor((x - m.x) / CELL), j = Math.floor((y - m.y) / CELL);
      return i < 0 || j < 0 || i >= m.w || j >= m.h ? 0 : m.d[j * m.w + i] / 255;
    }
    return 0;
  }
  local(el) {
    const m = this.maps.find((q) => q.el === el);
    return (x, y) => {
      if (!m) return 0;
      const i = Math.floor(x / CELL), j = Math.floor(y / CELL);
      if (i < 0 || j < 0 || i >= m.w || j >= m.h) return 0;
      return m.solid[j * m.w + i] ? 2 : m.d[j * m.w + i] / 255;
    };
  }
}

// ---------- builders ----------
// f(x, y) → tone or 0; f may set out.a (alpha) and out.k (kind)
const OCC = 12;
function scatter({ x0 = 0, y0 = 0, x1, y1, P, mask = null, dim = 0.88 }, f) {
  const c = Math.SQRT1_2 * P, pts = [], out = { a: 1, k: 0, par: 0 };
  const w = Math.ceil(x1 / OCC) + 1, h = Math.ceil(y1 / OCC) + 1, occ = new Uint8Array(w * h);
  // the 45° screen written as rows c apart, every second row shifted by one half step
  for (let j = Math.floor(y0 / c); j * c <= y1; j++) for (let i = Math.floor(x0 / (2 * c)); i * 2 * c <= x1; i++) {
    const x = i * 2 * c + (j & 1 ? c : 0), y = j * c;
    if (x < x0 || x > x1 || y < y0) continue;
    out.a = 1; out.k = 0; out.par = i & 1;
    const T = f(x, y, out);
    if (!(T > 0.02)) continue;
    const m = mask ? mask(x, y) : 0;
    if (m > 1) continue; // under an opaque card
    const a = out.a * (1 - dim * m);
    if (a < 0.05) continue;
    pts.push(x, y, radius(P, T), Math.min(1, T), a, hash(i * 0.37, j * 0.71), out.k);
    if (x >= 0 && y >= 0) occ[Math.floor(y / OCC) * w + Math.floor(x / OCC)] = 1;
  }
  return { pts: new Float32Array(pts), n: pts.length / STRIDE, w: x1, h: y1, cx: (x0 + x1) / 2, P, occ, ow: w, oh: h, ocell: OCC, br: [0, 0.011, 0, 0.008, 0.004], amp: [0.12, 0.08] };
}

// a post / beam of the gate, as in gatePlate: half-cylinder lit from the upper left. s ∈ [-1,1] across the bar
const bar = (s) => 0.18 + 0.72 * Math.max(0, (s * -0.55 + Math.sqrt(Math.max(0, 1 - s * s)) * 0.56) / Math.hypot(0.55, 0.62, 0.56));

// Registry: a masonry wall the height of the section. Each DOM record row is one course and lights when it is read;
// the courses around them stay unlit stone. Verdict texture: pass dense, hold checker, stop rubble at the base.
export function wallFigure({ W, H, P, rows, verdicts, mask, mobile }) {
  const first = rows[0] || { x: 0, w: 0, y: H * 0.3, h: 84 }, last = rows[rows.length - 1] || first;
  const pitch = rows.length > 1 ? rows[1].y - rows[0].y : first.h + 8, bw = mobile ? 98 : 160, gap = P * 0.9;
  return scatter({ x1: W, y1: H, P, mask, dim: 0.95 }, (x, y, o) => {
    const k = Math.floor((y - first.y + gap / 2) / pitch), rec = y >= first.y - gap && y <= last.y + last.h && k >= 0 && k < rows.length;
    const cy = first.y + k * pitch, ly = y - cy, off = ((k % 2) + 2) % 2 ? bw / 2 : 0;
    const col = Math.floor((x + off) / bw), lx = x + off - col * bw;
    if (ly < 0 || ly > pitch - gap || lx < gap) return 0;
    const shade = hash(col * 1.7, k * 2.3), edge = Math.min(ly, 14) / 14;
    const ends = sstep(0, 70, y) * (1 - sstep(H - 90, H, y));
    if (!rec) { o.a = 0.34 + 0.22 * shade; if (o.par) return 0; return (0.3 + 0.24 * shade) * (1.15 - 0.3 * edge) * ends; }
    o.k = KIND.RECORD; o.a = (0.42 + 0.18 * shade) * (x > first.x + 4 && x < first.x + first.w - 4 ? 0.74 : 1);
    const v = verdicts[k] || 'pass';
    if (v === 'hold' && (Math.floor(lx / 20) + Math.floor(ly / 20)) % 2) return 0;
    if (v === 'stop' && ly < pitch * 0.5) return 0;
    return 0.36 + 0.3 * shade + 0.12 * (1 - edge);
  });
}

// Contracts: the two rails as two bars of the gate laid down, each one running into its own card.
export function railsFigure({ W, H, P, cards, headBottom, mask, mobile }) {
  const [a, b] = cards, t = mobile ? 13 : 25;
  const segs = []; // [x0,y0,x1,y1] centre lines
  if (mobile) {
    const y1 = headBottom + (a.y - headBottom) * 0.34, y2 = headBottom + (a.y - headBottom) * 0.7;
    segs.push([-20, y1, W - 8, y1], [W - 8, y1, W - 8, a.y + a.h / 2], [8, y2, W + 20, y2], [8, y2, 8, b.y + b.h / 2]);
  } else {
    const rx = a.x - 70, ya = a.y + a.h / 2, yb = b.y + b.h / 2, low = Math.max(yb - 112, headBottom + 52);
    segs.push([-40, low, rx, low], [rx, ya, rx, low], [rx, ya, a.x + 20, ya], [-40, yb + Math.max(0, low + 100 - yb), b.x + 20, yb + Math.max(0, low + 100 - yb)], [a.x + a.w - 20, ya, W + 40, ya], [b.x + b.w - 20, yb, W + 40, yb]);
  }
  return scatter({ x1: W, y1: H, P, mask }, (x, y) => {
    let T = 0;
    for (const [x0, y0, x1, y1] of segs) {
      const vert = x0 === x1, s = vert ? (x - x0) / t : (y - y0) / t;
      if (Math.abs(s) > 1) continue;
      const lo = vert ? Math.min(y0, y1) : x0, hi = vert ? Math.max(y0, y1) : x1, q = vert ? y : x;
      if (q < lo - t || q > hi + (vert ? t : 0)) continue;
      T = Math.max(T, tone(bar(s)));
    }
    return T;
  });
}

// The gate opened so wide that a whole section stands in it: lintel across the top, posts down both sides.
export function frameFigure({ W, H, P, left, w, lintelY, lintelH, bottom, mask }) {
  const R = W - left;
  return scatter({ x0: -P, x1: W, y1: bottom, P, mask }, (x, y) => {
    if (y >= lintelY && y <= lintelY + lintelH) return tone(0.3 + 0.55 * (1 - sstep(0, 0.6, (y - lintelY) / lintelH)));
    if (y < lintelY + lintelH + P * 0.6) return 0;
    const foot = 0.62 + 0.38 * sstep(0, 160, bottom - y);
    if (x <= left && x >= left - w) return tone(bar(((x - left) / w) * 2 + 1) * foot);
    if (x >= R && x <= R + w) return tone(bar(((x - R) / w) * 2 - 1) * foot);
    return 0;
  });
}

// Gate log: hash-chained blocks, one square per block with a link to the next.
export function chainFigure({ W, H, P, y, mobile, mask }) {
  const s = mobile ? 40 : 56, step = mobile ? 78 : 120, off = (W % step) / 2 - step / 2;
  return scatter({ x1: W, y0: y - s, y1: y + s, P, mask }, (x, yy) => {
    const lx = x - off - Math.floor((x - off) / step) * step - step / 2, ly = yy - y, ax = Math.abs(lx), ay = Math.abs(ly);
    if (ax < s / 2 && ay < s / 2) return ax < s / 2 - 2 * P && ay < s / 2 - 2 * P ? 0.14 : tone(0.42 + 0.45 * sstep(s / 2, -s / 2, lx + ly));
    return ay < P * 0.8 ? 0.55 : 0;
  });
}

export function lineFigure({ W, P, y }) {
  return scatter({ x1: W, y1: y + 14, y0: y - 14, P }, (x, yy, o) => { o.k = KIND.LINE; return 0.94 * (1 - sstep(0.9, 1, Math.abs((x / W) * 2 - 1))); });
}

// The gate lattice at rest, as points relative to its rect: the exact dots Field2D.drawView puts down.
export function latticeFigure({ L, pf, plate, r }) {
  const pts = [], P = (pf * r.w) / 2;
  for (let o = 0; o < L.length; o += 5) {
    const hu = L[o], hv = L[o + 1]; if (hv < 0 || hv > 1.6) continue;
    const s = samplePlate(plate, hu, hv), T = tone(s.L), rad = radius(P, T);
    if (T < 0.02 || rad < 0.25) continue;
    pts.push(((hu + 1) / 2) * r.w, (1 - hv / 1.6) * r.h, rad, T, 1, L[o + 2], hv > 0.045 ? Math.sign(hu) : 0);
  }
  const h = r.h, w = r.w;
  return { pts: new Float32Array(pts), n: pts.length / STRIDE, w, h, cx: w / 2, P, lattice: true, unit: w / 2,
    br: [-4.16, 4.16 / h, 1.6 - 3.4, 6.8 / w, -1.6 / h], amp: [0.075, 0.04] };
}

// Pair every dot of A with a dot of B. Left stays left and right stays right, so the two halves of a split gate each
// build their own side. A is taken from its lower edge up, B is filled in reading order (or from the ground, up = true).
export function pairFigures(A, B, { up = false, spread = 0.5 } = {}) {
  const split = (F, desc) => {
    const S = [[], []], bin = Math.max(24, F.h / 16);
    for (let i = 0; i < F.n; i++) S[F.pts[i * STRIDE] < F.cx ? 0 : 1].push(i);
    const key = (i) => { const o = i * STRIDE, b = Math.floor(F.pts[o + 1] / bin); return (desc ? -b : b) * 1e5 + F.pts[o]; };
    return S.map((s) => s.map((i) => [key(i), i]).sort((p, q) => p[0] - q[0]).map((p) => p[1]));
  };
  const a = split(A, true), b = split(B, up), ia = [], ib = [], dl = [];
  for (const s of [0, 1]) {
    const x = a[s].length ? a[s] : a[1 - s], y = b[s].length ? b[s] : b[1 - s], N = Math.max(x.length, y.length);
    if (!x.length || !y.length) continue;
    for (let j = 0; j < N; j++) {
      ia.push(x[Math.floor((j * x.length) / N)] * STRIDE); ib.push(y[Math.floor((j * y.length) / N)] * STRIDE);
      dl.push(spread * clamp01(0.86 * (j / N) + 0.14 * hash(j, s)));
    }
  }
  return { ia: Uint32Array.from(ia), ib: Uint32Array.from(ib), dl: Float32Array.from(dl), n: ia.length, dur: 1 - spread };
}
