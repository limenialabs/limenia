// Canvas2D halftone field. Stage 2 fix: the instanced WebGL field (field.js) drew nothing in the QA browser, and
// five shader bisection passes found no root cause, so the page now draws with this renderer. The plates and
// lattice match field.js. state.views holds the travelling figure, or one figure per visible section under reduced motion.
// Per-dot work is a CPU port of the field.js vertex shader. Dots are batched into alpha × tone buckets: one path per bucket.
import { lattice, figToPx, pxToFig, samplePlate } from './plates.js';
import { STRIDE } from './figures.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const tone = (L) => Math.pow(clamp01((L - 0.035) / 0.965), 1.25);
const CEN = { 1: [-0.42, 0.64], 2: [0, 1.37], 3: [0.42, 0.64] };
const OFF = [0, 0, 0, 0];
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
      // rect mirrors the primary view (the figure holding most of the viewport); views are the figures drawn this frame
      rect: { x: 0, y: 0, w: 1, h: 1 }, views: [], intro: reduced ? 1 : 0, coarse: 0,
      scan: [0, 0, 0, 0], sweep: [0, 0, 0, 0], sill: 0, mask: [], maskK: 1,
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
    // The bitmap follows the canvas CSS box (100lvh), not innerHeight: on phones the two differ while the URL bar shows,
    // and a stretched bitmap slides the figure off its section.
    const W = this.canvas.clientWidth || innerWidth, H = this.canvas.clientHeight || innerHeight;
    const bw = Math.round(W * dpr), bh = Math.round(H * dpr);
    this.over = parseFloat(getComputedStyle(this.canvas).getPropertyValue('--field-over')) || 0;
    this.dpr = dpr; this.W = W; this.H = H - 2 * this.over;
    if (this.canvas.width !== bw || this.canvas.height !== bh) { this.canvas.width = bw; this.canvas.height = bh; }
  }
  setPart(i, mode, { t0 = this.time } = {}) { const p = this.state.parts[i]; p.mode = mode; p.t0 = t0; p.k = mode ? 1 : 0; p.hold = 0; }
  resetParts() { this.state.parts.forEach((p) => { p.mode = 0; p.k = 0; }); }
  recoverStops() { this.state.parts.forEach((p) => { if (p.mode === 3) p.recover = true; }); }
  partAt(clientX, clientY, view) {
    const pl = view && this.plates[view.plate]; if (!pl) return 0;
    const [u, v] = pxToFig(view.rect, clientX, clientY);
    return samplePlate(pl, u, v).part;
  }
  render(dt) {
    const s = this.state, ctx = this.ctx, dpr = this.dpr;
    this.time += dt;
    const time = this.time;
    const c = s.cursor;
    const kc = 1 - Math.exp(-16 * dt);
    if (c.x < -9000) { c.x = c.tx; c.y = c.ty; }
    c.x += (c.tx - c.x) * kc; c.y += (c.ty - c.y) * kc;
    c.a += (c.ta - c.a) * (1 - Math.exp(-(c.ta > c.a ? 8 : 3.5) * dt));
    s.parts.forEach((p) => {
      if (p.mode === 3) {
        const t = time - p.t0;
        if (t > 3.4 || p.recover) p.k = Math.max(0, p.k - 3.5 * dt);
        if (p.k <= 0) { p.mode = 0; p.recover = false; }
      }
    });

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, this.over * dpr); // client px; the canvas starts `over` px above the viewport
    this.canvas.style.transform = `translate3d(0, ${scrollY - this.over}px, 0)`;
    this.drawn = 0;
    for (const b of this.buckets) b.length = 0;
    for (const view of s.views) {
      if (view.kind === 'flow') this.drawFlow(view, time);
      else if (view.kind === 'pts') this.drawPoints(view, time);
      else this.drawView(view, time);
    }
    let fd = 0; for (let i = 3 * NT; i < this.buckets.length; i++) fd += this.buckets[i].length / 3;
    this.figDots = fd; // figure dots on screen at alpha ≥ 0.33 (QA: no section may be left without a figure)
    // dust joins the same buckets: no extra fill call
    if (this.ambient) this.ambient.step(dt, time, s.rect, s.views, this.plates, this.buckets, NA);
    this.flush();
    if (this.ambient) { this.ambient.draw(ctx, dt); this.ambientMs = this.ambient.ms; }
  }
  // One figure. from/to/mix: plate morph while it travels; own: strength of the section's own effects.
  // hero: scan and sill; verdicts: check sweeps and part states.
  drawView(view, time) {
    const s = this.state, r = view.rect, unit = r.w / 2, PL = this.plates[view.from || view.plate], PB = view.to && view.to !== view.from ? this.plates[view.to] : null;
    const mix = PB ? view.mix : 0, own = view.own ?? 1;
    if (!(unit >= 2) || !PL) return;
    const motion = this.reduced ? 0 : 1;
    const c = s.cursor, lensA = this.reduced || this.noLens || !view.lens ? 0 : c.a, lensR = s.lensR;
    if (view.floor > 0.001 && !this.noFloor) this.drawFloor(view, unit);
    const P0 = this.pf * unit;
    const coarseOn = s.coarse > 0.5;
    const P = coarseOn ? P0 * 2 : P0;
    const gate = view.plate === 'gate' ? 1 : 0, breath = 6.2831853 * time;
    const [sc0, sc1, sc2, sc3] = view.hero ? s.scan : OFF, [sw0, sw1, sw2, sw3] = view.verdicts ? s.sweep : OFF;
    const sill = view.hero ? s.sill * own : 0, B = this.buckets;
    const L = this.L, n = L.length;
    const H = this.H + this.over, W = this.W, top = -this.over;
    // rows outside the viewport are skipped before sampling; shattered parts fall inside the figure, so they need it whole
    const falling = view.verdicts && s.parts.some((p) => p.mode === 3);
    const vMax = falling ? 9 : (1 - (top - 24 - r.y) / r.h) * 1.6, vMin = falling ? -9 : (1 - (H + 24 - r.y) / r.h) * 1.6;
    const M = s.mask, nm = M.length, mkA = 1 - 0.78 * s.maskK; // posts read as continuing behind the glyphs (alpha × 0.22)
    const tm = view.air > 0.01 ? this.mask : null, zA = 0.72 * (view.air || 0);
    for (let o = 0; o < n; o += 5) {
      const hu = L[o], hv = L[o + 1]; if (hv > vMax || hv < vMin) continue;
      const seed = L[o + 2], cls = L[o + 3], info = L[o + 4];
      const par = info % 2, coarse = info >= 2 ? 1 : 0;
      if (coarseOn && !coarse) continue;
      const tu = (hu + 1) * 0.5, tv = hv / 1.6;
      if (tu < 0 || tu > 1 || tv < 0 || tv > 1) continue;
      let a0 = samplePlate(PL, hu, hv), Lum = a0.L;
      if (mix > 0) { // each dot changes plate at its own moment
        const b0 = samplePlate(PB, hu, hv), k = sstep(0, 1, (mix * 1.6 - seed) / 0.6);
        Lum += (b0.L - Lum) * k; if (mix >= 0.5) a0 = b0;
      }
      const part = a0.part * gate;
      let T = tone(Lum);
      if (T < 0.02 && !(part === 4)) continue;
      let rMul = 1, aMul = 1, px = hu, py = hv;
      // breath: a slow wave climbs the figure, a second one crosses it
      if (motion) rMul *= 1 + 0.075 * Math.sin(breath / 4.8 - hv * 2.6) + 0.04 * Math.sin(breath / 7.3 + hu * 3.4 + hv);
      if (sc2 > 0) {
        const prof = (1 - sstep(0, Math.max(sc1, 0.0001), Math.abs(hv - sc0))) * sc2 * own;
        rMul *= 1 + 0.42 * prof; T += 0.12 * prof;
        if (hv >= sc0 && T >= 0.02) T += 0.04 * sc3 * own;
      }
      if (sw2 > 0.5 && Math.abs(part - sw0) < 0.5) {
        const sp = sw3 < 0.5 ? 1.3 - 1.3 * sw1 : -0.58 + 1.16 * sw1;
        const prof = (1 - sstep(0, 0.07, Math.abs((sw3 < 0.5 ? hv : hu) - sp))) * own;
        rMul *= 1 + 0.42 * prof; T += 0.14 * prof;
      }
      // scroll cue: the sill and the dots just above it answer each cue pulse
      if (sill > 0.001 && hv < 0.16 && Math.abs(hu) < 0.62) {
        const f = sill * (1 - hv / 0.16) * (1 - Math.abs(hu) / 0.62);
        rMul *= 1 + 0.32 * f; T += 0.12 * f;
      }
      if (view.verdicts && part >= 1 && part <= 3) {
        const st = s.parts[part]; const mode = st.mode, t = time - st.t0, kk = st.k * own;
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
      if (view.verdicts && part === 4 && s.parts[4].mode > 0) T = T + (1 - T) * s.parts[4].k * own;
      if (hv > 0.045) px += Math.sign(hu) * view.split;
      const x = r.x + (px + 1) * 0.5 * r.w, y = r.y + (1 - py / 1.6) * r.h;
      if (x < -8 || x > W + 8 || y < top - 8 || y > H + 8) continue;
      if (nm) for (let q = 0; q < nm; q += 4) if (x > M[q] && x < M[q + 2] && y > M[q + 1] && y < M[q + 3]) { aMul *= mkA; break; }
      if (tm) aMul *= 1 - zA * tm.at(x, y);
      if (lensA > 0.01) {
        const d = Math.hypot(x - c.x, y - c.y);
        const lp = (1 - sstep(0.55 * lensR, lensR, d)) * lensA;
        rMul *= 1 + 0.38 * lp; T += 0.1 * lp;
      }
      const intro = clamp01((s.intro * 1.5 - (T * 0.5 + tv * 0.5)) / 0.3);
      aMul *= intro * view.alpha;
      if (!(T >= 0.02) || !(aMul >= 0.01)) continue; // also drops NaN, which would index no bucket
      const rad = Math.min(P * Math.sqrt(T / Math.PI) * 0.82, 0.44 * P) * rMul; // capped below half pitch: dots never merge
      if (rad < 0.25) continue;
      const ai = Math.min(NA - 1, Math.round(clamp01(aMul) * (NA - 1)));
      const ti = Math.min(NT - 1, Math.floor(clamp01(T) * NT));
      B[ai * NT + ti].push(x, y, rad);
    }
  }
  // ---------- point figures ----------
  // Current look of dot o of figure q (origin ox/oy in client px): fills this.D = [x, y, radius, tone, alpha].
  // Records light as they rise past 90–62 % of the viewport; a soft reading band at mid-screen follows the scroll.
  look(q, o, time) {
    const F = q.fig, p = F.pts, D = this.D || (this.D = [0, 0, 0, 0, 0]), lx = p[o], ly = p[o + 1], k = p[o + 6], b = F.br;
    let x = lx + q.ox, y = ly + q.oy, r = p[o + 2], T = p[o + 3], a = p[o + 4] * q.alpha;
    if (!this.reduced) {
      r *= 1 + F.amp[0] * Math.sin(time * 1.309 + b[0] + b[1] * ly) + F.amp[1] * Math.sin(time * 0.861 + b[2] + b[3] * lx + b[4] * ly);
      if (!F.lattice) {
        const g = (y - 0.46 * this.H) / (0.13 * this.H), band = g > -2.5 && g < 2.5 ? Math.exp(-g * g) : 0;
        if (k === 3) y += 5 * Math.sin(lx * 0.011 + time * 0.8);
        else { r *= 1 + 0.2 * band; T += 0.2 * band; a *= 1 + 0.45 * band; }
        if (k === 2) { const l = 1 - sstep(0.62 * this.H, 0.9 * this.H, y); a *= 0.32 + 0.68 * l; r *= 0.68 + 0.32 * l; }
      }
    }
    if (F.lattice && q.split) x += k * q.split * F.unit;
    D[0] = x; D[1] = y; D[2] = Math.min(r, 0.49 * F.P); D[3] = T; D[4] = a;
    return D;
  }
  putDot(x, y, r, T, a, lensA) {
    const s = this.state, M = s.mask;
    if (x < -8 || x > this.W + 8 || y < -this.over - 8 || y > this.H + this.over + 8) return;
    for (let q = 0; q < M.length; q += 4) if (x > M[q] && x < M[q + 2] && y > M[q + 1] && y < M[q + 3]) { a *= 1 - 0.78 * s.maskK; break; }
    if (lensA > 0.01) {
      const lp = (1 - sstep(0.55 * s.lensR, s.lensR, Math.hypot(x - s.cursor.x, y - s.cursor.y))) * lensA;
      r *= 1 + 0.38 * lp; T += 0.1 * lp; a *= 1 + 0.5 * lp;
    }
    a *= clamp01((s.intro * 1.5 - T * 0.5) / 0.3);
    if (!(a >= 0.01) || !(r >= 0.25)) return;
    this.buckets[Math.min(NA - 1, Math.round(clamp01(a) * (NA - 1))) * NT + Math.min(NT - 1, Math.floor(clamp01(T) * NT))].push(x, y, r);
  }
  // build 0..1: the dots gather out of the dust, left to right
  drawPoints(view, time) {
    const F = view.fig, p = F.pts, lensA = this.reduced || this.noLens ? 0 : this.state.cursor.a, y0 = -this.over - 170, y1 = this.H + this.over + 170, bd = view.build ?? 1;
    for (let o = 0; o < p.length; o += STRIDE) {
      const yc = p[o + 1] + view.oy; if (yc < y0 || yc > y1) continue;
      const D = this.look(view, o, time);
      let x = D[0], y = D[1], a = D[4];
      if (bd < 1) {
        const sd = p[o + 5], q = sstep(0, 1, bd * 1.7 - 0.55 * (p[o] / F.w) - 0.15 * sd); if (q <= 0) continue;
        x += (1 - q) * 210 * (sd - 0.35); y += (1 - q) * 150 * (((sd * 7.3) % 1) - 0.6); a *= q;
      }
      this.putDot(x, y, D[2], D[3], a, lensA);
    }
  }
  // Figure A becomes figure B dot by dot. p is a pure function of scroll; both ends stay attached to their own sections.
  drawFlow(view, time) {
    const { parts: [A, B], pair, p } = view, { ia, ib, dl, n, dur } = pair, lensA = this.reduced || this.noLens ? 0 : this.state.cursor.a, tm = this.mask;
    if (!this.noFloor) for (const q of view.parts) if (q.floor > 0.001) this.drawFloor(q, q.rect.w / 2);
    const pa = A.fig.pts;
    for (let j = 0; j < n; j++) {
      const t = clamp01((p - dl[j]) / dur), e = t * t * t * (t * (6 * t - 15) + 10);
      // dots that share a start or a landing place are drawn once while they rest there
      if (e <= 0) { if (j && ia[j] === ia[j - 1] && p < dl[j - 1]) continue; const D = this.look(A, ia[j], time); this.putDot(D[0], D[1], D[2], D[3], D[4], lensA); continue; }
      if (e >= 1) { if (j && ib[j] === ib[j - 1] && p >= dl[j - 1] + dur) continue; const D = this.look(B, ib[j], time); this.putDot(D[0], D[1], D[2], D[3], D[4], lensA); continue; }
      let D = this.look(A, ia[j], time); const x0 = D[0], y0 = D[1], r0 = D[2], T0 = D[3], a0 = D[4];
      D = this.look(B, ib[j], time);
      const s = Math.sin(Math.PI * e), sd = pa[ia[j] + 5] * 6.2832 + j * 0.0021;
      const x = x0 + (D[0] - x0) * e + s * 34 * Math.sin(sd + time * 0.35), y = y0 + (D[1] - y0) * e + s * 26 * Math.cos(sd * 1.7 + time * 0.3);
      let a = a0 + (D[4] - a0) * e; a += s * 0.22; if (tm) a *= 1 - 0.8 * s * tm.at(x, y);
      this.putDot(x, y, r0 + (D[2] - r0) * e, T0 + (D[3] - T0) * e + 0.1 * s, a, lensA);
    }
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
      // long paths rasterise slower than their dot count suggests: fill in runs of 300 dots; under 1 px a square is the same mark
      for (let s = 0; s < arr.length; s += 900) {
        ctx.beginPath();
        for (let i = s, z = Math.min(arr.length, s + 900); i < z; i += 3) { const r = arr[i + 2]; if (r < 1) { ctx.rect(arr[i] - r * 0.886, arr[i + 1] - r * 0.886, r * 1.772, r * 1.772); continue; } ctx.moveTo(arr[i] + arr[i + 2], arr[i + 1]); ctx.arc(arr[i], arr[i + 1], arr[i + 2], 0, 6.2831853); }
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    this.drawn = drawn;
  }
  // Floor: a world-space dot grid seen in perspective under the sill (same projection as the WebGL floor shader).
  drawFloor(view, unit) {
    const r = view.rect, ctx = this.ctx;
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
      const fade = (1 - sstep(yb, maxY, y)) * 0.7 * view.floor;
      if (fade < 0.01) continue;
      const half = (0.30 + 0.22 * zf) * view.narrow;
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
