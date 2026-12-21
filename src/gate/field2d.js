// Canvas2D halftone field. Stage 2 fix: the instanced WebGL field (field.js) drew nothing in the QA browser, and
// five shader bisection passes found no root cause, so the page now draws with this renderer. The plates, lattice and
// state object match field.js, so stage.js, sections.js and the verdict UI drive it without changes.
// Per-dot work is a CPU port of the field.js vertex shader. Dots are batched into alpha × tone buckets: one path per bucket.
import { lattice, figToPx, pxToFig, samplePlate } from './plates.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const tone = (L) => Math.pow(clamp01((L - 0.035) / 0.965), 1.25);
const CEN = { 1: [-0.42, 0.64], 2: [0, 1.37], 3: [0.42, 0.64] };
const NA = 10, NT = 4; // bucket grid: alpha levels × tone levels

export class Field2D {
  constructor(canvas, { mobile = false, reduced = false, pitchPx = 6.5, unitHint = 330 } = {}) {
    this.canvas = canvas; this.mobile = mobile; this.reduced = reduced;
    this.ctx = canvas.getContext('2d');
    if (!this.ctx) throw new Error('2d');
    this.dprCap = mobile ? 2 : 1.75;
    this.plates = {};
    this.pitchPx = pitchPx; this.unitHint = unitHint;
    this.state = {
      rect: { x: 0, y: 0, w: 1, h: 1 }, mix: 0, mixDir: [0, 1], A: 'gate', B: 'gate', gainA: 1, gainB: 1,
      split: 0, alpha: 1, floor: 0, narrow: 1, intro: reduced ? 1 : 0, coarse: 0,
      scan: [0, 0, 0, 0], sweep: [0, 0, 0, 0], sill: 0,
      parts: [0, 1, 2, 3, 4].map(() => ({ mode: 0, t0: 0, k: 0, hold: 0 })),
      imp: [[0, 0], [-0.29, 0.02], [0, 1.295], [0.29, 0.02], [0, 0]],
      cursor: { x: -9999, y: -9999, a: 0, tx: -9999, ty: -9999, ta: 0 }, lensR: mobile ? 110 : 140,
    };
    this.buckets = Array.from({ length: NA * NT }, () => []);
    this.time = 0;
    this.buildBase();
    this.resize();
  }
  buildBase() {
    this.pf = this.pitchPx / this.unitHint;
    this.L = lattice(this.pf);
    this.count = this.L.length / 5;
    this.lensCount = 0;
  }
  setPlate(name, plate) { this.plates[name] = plate; }
  resize() {
    const dpr = Math.min(devicePixelRatio || 1, this.dprCap);
    this.dpr = dpr;
    this.canvas.width = Math.round(innerWidth * dpr); this.canvas.height = Math.round(innerHeight * dpr);
  }
  setPart(i, mode, { t0 = this.time } = {}) { const p = this.state.parts[i]; p.mode = mode; p.t0 = t0; p.k = mode ? 1 : 0; p.hold = 0; }
  resetParts() { this.state.parts.forEach((p) => { p.mode = 0; p.k = 0; }); }
  recoverStops() { this.state.parts.forEach((p) => { if (p.mode === 3) p.recover = true; }); }
  partAt(clientX, clientY) {
    const s = this.state; const [u, v] = pxToFig(s.rect, clientX, clientY);
    const pl = this.plates[s.mix < 0.5 ? s.A : s.B];
    return pl ? samplePlate(pl, u, v).part : 0;
  }
  render(dt) {
    const s = this.state, ctx = this.ctx, dpr = this.dpr;
    this.time += dt;
    const time = this.time, motion = this.reduced ? 0 : 1;
    const c = s.cursor;
    const kc = 1 - Math.exp(-16 * dt);
    if (c.x < -9000) { c.x = c.tx; c.y = c.ty; }
    c.x += (c.tx - c.x) * kc; c.y += (c.ty - c.y) * kc;
    c.a += (c.ta - c.a) * (1 - Math.exp(-(c.ta > c.a ? 8 : 3.5) * dt));
    const lensA = this.reduced || this.noLens ? 0 : c.a, lensR = s.lensR;
    s.parts.forEach((p) => {
      if (p.mode === 3) {
        const t = time - p.t0;
        if (t > 3.4 || p.recover) p.k = Math.max(0, p.k - 3.5 * dt);
        if (p.k <= 0) { p.mode = 0; p.recover = false; }
      }
    });

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawn = 0;
    const r = s.rect, unit = r.w / 2;
    if (!(unit >= 2)) return;
    if (s.floor > 0.001 && !this.noFloor) this.drawFloor(r, unit);

    const PA = this.plates[s.A], PB = this.plates[s.B];
    if (!PA || !PB) return;
    const P0 = this.pf * unit;
    const coarseOn = s.coarse > 0.5;
    const P = coarseOn ? P0 * 2 : P0;
    const [md0, md1] = s.mixDir;
    const gateA = s.A === 'gate' ? 1 : 0, gateB = s.B === 'gate' ? 1 : 0;
    const [sc0, sc1, sc2, sc3] = s.scan, [sw0, sw1, sw2, sw3] = s.sweep;
    const B = this.buckets; for (const b of B) b.length = 0;
    const L = this.L, n = L.length;
    const H = innerHeight, W = innerWidth;
    for (let o = 0; o < n; o += 5) {
      const hu = L[o], hv = L[o + 1], seed = L[o + 2], cls = L[o + 3], info = L[o + 4];
      const par = info % 2, coarse = info >= 2 ? 1 : 0;
      if (coarseOn && !coarse) continue;
      const tu = (hu + 1) * 0.5, tv = hv / 1.6;
      if (tu < 0 || tu > 1 || tv < 0 || tv > 1) continue;
      const a0 = samplePlate(PA, hu, hv), b0 = samplePlate(PB, hu, hv);
      const delay = ((tu - 0.5) * md0 + (tv - 0.5) * md1 + 0.5) * 0.7 + seed * 0.3;
      let k = clamp01((s.mix * 1.6 - delay) / 0.6); k = k * k * (3 - 2 * k);
      const Lum = a0.L * s.gainA + (b0.L * s.gainB - a0.L * s.gainA) * k;
      const part = k < 0.5 ? a0.part * gateA : b0.part * gateB;
      let T = tone(Lum);
      if (T < 0.02 && !(part === 4)) continue;
      let rMul = 1, aMul = 1, px = hu, py = hv;
      rMul *= 1 + 0.035 * Math.sin(6.2831853 * time / 6.2 + hv * 1.7) * motion;
      if (sc2 > 0) {
        const prof = (1 - sstep(0, Math.max(sc1, 0.0001), Math.abs(hv - sc0))) * sc2;
        rMul *= 1 + 0.42 * prof; T += 0.12 * prof;
        if (hv >= sc0 && T >= 0.02) T += 0.04 * sc3;
      }
      if (sw2 > 0.5 && Math.abs(part - sw0) < 0.5) {
        const sp = sw3 < 0.5 ? 1.3 - 1.3 * sw1 : -0.58 + 1.16 * sw1;
        const prof = 1 - sstep(0, 0.07, Math.abs((sw3 < 0.5 ? hv : hu) - sp));
        rMul *= 1 + 0.42 * prof; T += 0.14 * prof;
      }
      // scroll cue: the sill and the dots just above it answer each cue pulse
      if (s.sill > 0.001 && hv < 0.16 && Math.abs(hu) < 0.62) {
        const f = s.sill * (1 - hv / 0.16) * (1 - Math.abs(hu) / 0.62);
        rMul *= 1 + 0.32 * f; T += 0.12 * f;
      }
      if (part >= 1 && part <= 3) {
        const st = s.parts[part]; const mode = st.mode, t = time - st.t0, kk = st.k;
        if (mode === 1) {
          const cen = CEN[part];
          const e = Math.sin(Math.PI * clamp01(t / 0.9)) * kk * motion;
          px = hu + (cen[0] - hu) * 0.03 * e; py = hv + (cen[1] - hv) * 0.03 * e;
          T = Math.max(T, 0.55 * kk);
          T += (t > 0.55 ? 0.18 * Math.exp(-(t - 0.55) * 9) : 0) * kk * motion;
        } else if (mode === 2) {
          rMul *= 1 + 0.14 * Math.sin(6.2831853 * 0.9 * t - Math.hypot(hu, hv) * 6) * kk * motion;
          if (this.reduced) aMul *= 1 + (par - 1) * kk;
        } else if (mode === 3) {
          const I = s.imp[part];
          const dist = Math.hypot(hu - I[0], hv - I[1]);
          const R = 0.8 * Math.pow(clamp01(t / 0.6), 2);
          const ex = sstep(0, 1, (R - dist) / 0.12 + 0.15 * (seed - 0.5)) * kk * motion;
          const tau = Math.max(0, t - 0.6 * Math.sqrt(clamp01(dist / 0.8)));
          const fall = 1.2 * tau * tau, floorY = 0.02 + seed * 0.06;
          const dx = Math.sign(hu - I[0] + 0.0001);
          let ox = 0, oy = 0;
          if (cls < 0.5) { oy = -Math.min(fall, Math.max(hv - floorY, 0)); ox = (seed - 0.5) * 0.08 * clamp01(fall / (hv + 0.01)); }
          else if (cls < 1.5) { ox = dx * 0.05 * Math.min(tau, 1); oy = -Math.min(fall, Math.max(hv - floorY, 0)); }
          else { ox = dx * (0.2 + 0.15 * seed) * Math.min(tau * 2, 1); oy = 0.08 * Math.min(tau * 3, 1) - Math.min(fall, Math.max(hv + 0.08 - floorY, 0)); T *= 1 - 0.6 * ex; }
          px = hu + ox * ex; py = hv + oy * ex;
          if (this.reduced) aMul *= 1 + ((seed < 0.3 ? 1 : 0) + (hv < 0.1 ? 0.6 : 0) - 1) * kk;
        }
      }
      if (part === 4 && s.parts[4].mode > 0) T = T + (1 - T) * s.parts[4].k;
      if (hv > 0.045) px += Math.sign(hu) * s.split;
      const x = r.x + (px + 1) * 0.5 * r.w, y = r.y + (1 - py / 1.6) * r.h;
      if (x < -8 || x > W + 8 || y < -8 || y > H + 8) continue;
      if (lensA > 0.01) {
        const d = Math.hypot(x - c.x, y - c.y);
        const lp = (1 - sstep(0.55 * lensR, lensR, d)) * lensA;
        rMul *= 1 + 0.38 * lp; T += 0.1 * lp;
      }
      const intro = clamp01((s.intro * 1.5 - (T * 0.5 + tv * 0.5)) / 0.3);
      aMul *= intro * s.alpha;
      if (!(T >= 0.02) || !(aMul >= 0.01)) continue; // also drops NaN, which would index no bucket
      const rad = Math.min(P * Math.sqrt(T / Math.PI) * 0.82, 0.44 * P) * rMul; // capped below half pitch: dots never merge
      if (rad < 0.25) continue;
      const ai = Math.min(NA - 1, Math.round(clamp01(aMul) * (NA - 1)));
      const ti = Math.min(NT - 1, Math.floor(clamp01(T) * NT));
      B[ai * NT + ti].push(x, y, rad);
    }
    this.flush();
  }
  flush() {
    const ctx = this.ctx, B = this.buckets;
    let drawn = 0;
    for (let ai = 1; ai < NA; ai++) for (let ti = 0; ti < NT; ti++) {
      const arr = B[ai * NT + ti]; if (!arr.length) continue;
      drawn += arr.length / 3;
      const T = (ti + 0.5) / NT, cv = Math.round(184 + (243 - 184) * T);
      ctx.globalAlpha = ai / (NA - 1);
      ctx.fillStyle = `rgb(${cv},${cv},${cv - 2})`;
      ctx.beginPath();
      for (let i = 0; i < arr.length; i += 3) { ctx.moveTo(arr[i] + arr[i + 2], arr[i + 1]); ctx.arc(arr[i], arr[i + 1], arr[i + 2], 0, 6.2831853); }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    this.drawn = drawn;
  }
  // Floor: a world-space dot grid seen in perspective under the sill (same projection as the WebGL floor shader).
  drawFloor(r, unit) {
    const s = this.state, ctx = this.ctx;
    const cx = r.x + r.w * 0.5, yb = r.y + r.h, yh = yb - 0.5 * unit;
    const pitchF = this.pf * 1.6;
    const out = [], maxY = yb + Math.min(0.09 * unit, 22), minGap = Math.max(3, this.pf * unit * 0.7);
    let lastY = -1e9;
    for (let j = 0; ; j++) {
      const zf = (j + 0.5) * pitchF; if (zf > 1.25) break;
      const dy = 2 * unit / (4 - zf);
      const y = yh + dy; if (y > maxY) break;
      if (y - lastY < minGap) continue; // rows closer than ~a dot read as streaks: keep resolvable rows only
      lastY = y;
      const cellX = pitchF * 2 * dy, cellY = pitchF * 2 * unit / ((4 - zf) * (4 - zf));
      const fade = (1 - sstep(yb, maxY, y)) * 0.7 * s.floor;
      const half = (0.30 + 0.22 * zf) * s.narrow;
      for (let i = 0; ; i++) {
        const X = (i + 0.5) * pitchF; if (X > half) break;
        const wedge = sstep(half, 0, X) * Math.exp(-1.7 * zf);
        const T = 0.62 * wedge;
        const rr = Math.min(Math.sqrt(T / Math.PI), 0.45);
        if (cellY * rr < 0.3) continue;
        out.push(cx + X * 2 * dy, cx - X * 2 * dy, y, rr * cellX, rr * cellY, fade);
      }
    }
    ctx.fillStyle = 'rgb(214,214,210)';
    for (let i = 0; i < out.length; i += 6) {
      ctx.globalAlpha = out[i + 5];
      ctx.beginPath();
      ctx.ellipse(out[i], out[i + 2], out[i + 3], Math.max(out[i + 4], 0.5), 0, 0, 6.2831853);
      ctx.moveTo(out[i + 1] + out[i + 3], out[i + 2]);
      ctx.ellipse(out[i + 1], out[i + 2], out[i + 3], Math.max(out[i + 4], 0.5), 0, 0, 6.2831853);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
export { figToPx };
