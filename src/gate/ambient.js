// Ambient layer: a page-wide halftone grid that breathes, free dust over it, and mono fragments. Drawn by Field2D in the
// same frame; dots join its alpha × tone buckets (no extra fill call). Dots dim behind text through the shared text mask.
// Reduced motion: the grid is drawn still and scrolls with the page; no dust drift, no fragments.
import { getLenis } from '../core/scroll.js';
import { samplePlate } from './plates.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const NT = 4;
// LIMENIA vocabulary only. [short, expanded-on-hover]
const WORDS = [
  ['0x9f3c…a1', '0x9f3c2e71b0…a1'], ['0x4b1e…07', '0x4b1ed9c35a…07'], ['0xbdfd…fe39', '0xbdfda35a9a…fe39'],
  ['PASS'], ['HOLD'], ['STOP'], ['provenance'], ['contract'], ['policy'],
  ['u −0.29 v 1.27'], ['sill 0.05'], ['4663'], ['recentInjection'], ['untrustedRecipient'], ['maxPerTx'],
  ['dailyCap'], ['noUnlimitedApprove'], ['newAddressDelay'], ['withinPolicy'],
];

let seed = 11;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const cellSeed = (i, j) => { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class Ambient {
  constructor({ mobile, reduced = false, mask }) {
    this.mobile = mobile; this.reduced = reduced; this.mask = mask; this.scale = 1; this.on = true; this.ms = 0;
    this.fine = !reduced && matchMedia('(hover: hover) and (pointer: fine)').matches;
    this.px = -9999; this.py = -9999; this.push = 0; this.lag = 0; this.lastY = scrollY;
    if (this.fine) { addEventListener('pointermove', (e) => { this.px = e.clientX; this.py = e.clientY; }, { passive: true }); document.addEventListener('pointerleave', () => { this.px = -9999; }); }
    this.gx = mobile ? 22 : 26; this.gy = this.gx * 0.75;
    this.dust = []; this.frags = []; this.spawnT = 0.4; this.sprites = null; this.count = { grid: 0, dust: 0 };
    this.resize(); addEventListener('resize', () => this.resize());
    if (!reduced) (document.fonts?.ready || Promise.resolve()).then(() => this.prerender());
  }
  resize() {
    const w = innerWidth;
    this.max = this.reduced ? 0 : Math.round(w <= 390 ? 130 : Math.min(460, 130 + (w - 390) * 0.22));
    this.fragMax = this.mobile ? 3 : 7;
    while (this.dust.length < this.max) this.dust.push({ x: rnd() * w, y: rnd() * innerHeight, v: 5 + rnd() * 11, r: 0.8 + rnd() * rnd() * 1.7, z: 0.1 + rnd() * 0.4, a: 0.35 + rnd() * 0.45, ph: rnd() * 6.28 });
    this.dust.length = this.max;
  }
  get total() { return Math.round((innerWidth / this.gx) * (innerHeight / this.gy)) + this.dust.length; }
  prerender() {
    const dpr = Math.min(devicePixelRatio || 1, 2), font = '400 10px "Martian Mono", ui-monospace, monospace';
    const draw = (txt) => {
      const c = document.createElement('canvas'), g = c.getContext('2d'); g.font = font;
      const w = Math.ceil(g.measureText(txt).width) + 2;
      c.width = w * dpr; c.height = 14 * dpr; g.scale(dpr, dpr); g.font = font; g.fillStyle = '#EDEDE8'; g.textBaseline = 'middle'; g.fillText(txt, 1, 7);
      return { c, w, h: 14 };
    };
    this.sprites = WORDS.map((p) => p.map(draw));
  }
  inZone(x, y) { return this.mask.at(x, y) > 0.25; }
  // how much of the figure already covers this spot (0..1): the grid gives way to it
  covered(x, y, views, plates) {
    let k = 0;
    for (const v of views) for (const q of v.parts || [v]) {
      const w = q.cover ?? 1; if (w <= k) continue;
      const F = q.fig;
      if (F?.occ) { const i = Math.floor((x - q.ox) / F.ocell), j = Math.floor((y - q.oy) / F.ocell); if (i >= 0 && j >= 0 && i < F.ow && j < F.oh && F.occ[j * F.ow + i]) k = w; }
      else if (q.rect && q.plate) {
        const r = q.rect; let u = ((x - r.x) / r.w) * 2 - 1; const t = (1 - (y - r.y) / r.h) * 1.6;
        if (u < -1.2 || u > 1.2 || t < 0 || t > 1.6) continue;
        if (t > 0.045 && q.split) u -= Math.sign(u) * q.split;
        if (samplePlate(plates[q.plate], u, t).L > 0.1) k = w;
      }
    }
    return k;
  }
  step(dt, time, r, views, plates, B, NA) {
    const t0 = performance.now();
    if (!this.on) return;
    const W = innerWidth, H = innerHeight, sy = scrollY, dy = sy - this.lastY; this.lastY = sy;
    const still = this.reduced, T = still ? 0 : time, mask = this.mask;
    const vel = still ? 0 : getLenis()?.velocity ?? dy;
    this.lag += (Math.max(-16, Math.min(16, vel * 0.5)) - this.lag) * Math.min(1, dt * 7);
    const inside = this.px > -9000 ? 1 : 0; this.push += (inside - this.push) * Math.min(1, dt * 6);
    const px = this.px, py = this.py, R = 150, lens = this.fine && this.push > 0.02;
    const fx = r.x + r.w / 2, fy = r.y + r.h, reach = Math.max(260, r.w * 0.7); // the figure's sill
    let ng = 0, nd = 0;
    const put = (x, y, rad, a, cover) => {
      const dx = x - fx, dys = (y - fy) * 1.5, near = clamp01(1 - Math.sqrt(dx * dx + dys * dys) / reach);
      rad *= 1 + 0.45 * near; a += 0.28 * near;
      if (lens) {
        const ex = x - px, ey = y - py, d = Math.sqrt(ex * ex + ey * ey);
        if (d < R && d > 0.01) { const f = (1 - d / R) * this.push; x += (ex / d) * f * 12; y += (ey / d) * f * 12; rad *= 1 + 0.9 * f; a += 0.4 * f; }
      }
      a *= 1 - 0.86 * mask.at(x, y);
      if (cover && a > 0.06) a *= 1 - this.covered(x, y, views, plates);
      const ai = Math.min(NA - 1, Math.round(a * (NA - 1)));
      if (ai < 1 || rad < 0.4) return 0;
      B[ai * NT + (rad > 1.5 ? 3 : 2)].push(x, y, rad);
      return 1;
    };
    // grid: page-anchored at 0.92× scroll; two slow waves open and close the dots
    const { gx, gy } = this, top = still ? sy : sy * 0.92, j0 = Math.floor((top - 20) / gy), j1 = Math.ceil((top + H + 20) / gy);
    for (let j = j0; j <= j1; j++) {
      const yd = j * gy, sh = j & 1 ? gx / 2 : 0;
      for (let i = 0; i * gx < W + gx; i++) {
        const s = cellSeed(i, j);
        if (this.scale < 1 && s > this.scale) continue;
        const x = i * gx + sh;
        const w = Math.sin(x * 0.0061 + yd * 0.0042 + T * 0.42) + Math.sin(yd * 0.0083 - x * 0.0037 - T * 0.33) + 0.55 * Math.sin(s * 6.28 + T * (0.5 + s));
        const k = clamp01(0.4 + 0.27 * w); if (k < 0.16) continue;
        ng += put(x, yd - top - this.lag * (0.2 + 0.8 * s), 0.5 + 1.2 * k, 0.12 + 0.42 * k, true);
      }
    }
    const active = Math.round(this.max * this.scale);
    for (let i = 0; i < active; i++) {
      const d = this.dust[i];
      const ang = Math.sin(d.x * 0.0031 + time * 0.09) * 1.7 + Math.cos(d.y * 0.0027 - time * 0.07) * 1.9 + d.ph;
      d.x += Math.cos(ang) * d.v * dt; d.y += Math.sin(ang) * d.v * dt - dy * (0.35 + d.z);
      const HH = H + 20, WW = W + 20; d.x = ((d.x + 10) % WW + WW) % WW - 10; d.y = ((d.y + 10) % HH + HH) % HH - 10;
      nd += put(d.x, d.y - this.lag * d.z, d.r * (1 + 0.22 * Math.sin(time * 0.9 + d.ph)), d.a, false);
    }
    this.count.grid = ng; this.count.dust = nd;
    if (!still) this.fragments(dt, W, H, dy);
    this.ms = performance.now() - t0;
  }
  // fragments: spawn in the outer 14 % bands (desktop) or the lower half between text (mobile), never on text
  fragments(dt, W, H, dy) {
    const par = this.mobile ? 0 : 1, cap = Math.round(this.fragMax * 0.7 * this.scale);
    this.spawnT -= dt;
    if (this.sprites && this.spawnT <= 0 && this.frags.length < cap) {
      this.spawnT = 0.7 + rnd() * 1.4;
      const wi = Math.floor(rnd() * WORDS.length), sp = this.sprites[wi][0], band = W * (this.mobile ? 0.5 : 0.14);
      for (let k = 0; k < 6; k++) {
        const x = (rnd() < 0.5 ? 8 : W - band + 8) + rnd() * Math.max(1, band - sp.w - 16), y = 80 + rnd() * (H - 120);
        if (this.inZone(x, y) || this.inZone(x + sp.w / 2, y + 7) || this.inZone(x + sp.w, y + sp.h)) continue;
        this.frags.push({ wi, x, y, age: 0, life: 4 + rnd() * 3, a: 0.10 + rnd() * 0.12, hov: 0 }); break;
      }
    }
    for (const f of this.frags) { f.age += dt; f.y -= dy * (par ? 0.35 : 1); f.lag = this.lag * 0.4 * par; }
    this.frags = this.frags.filter((f) => f.age < f.life && f.y > -40 && f.y < H + 40);
  }
  draw(ctx, dt) {
    if (!this.on || !this.sprites || !this.frags.length) return;
    const t0 = performance.now();
    for (const f of this.frags) {
      const spr = this.sprites[f.wi], x = f.x, y = f.y - (f.lag || 0);
      const over = this.fine && this.px > x - 4 && this.px < x + spr[0].w + 4 && this.py > y - 4 && this.py < y + 18;
      f.hov += ((over ? 1 : 0) - f.hov) * Math.min(1, dt * 10);
      const s = f.hov > 0.5 && spr[1] ? spr[1] : spr[0];
      if (this.inZone(x, y) || this.inZone(x + s.w, y + s.h)) continue; // text that moved over it hides it
      const life = Math.min(clamp01(f.age / 0.6), clamp01((f.life - f.age) / 0.9));
      ctx.globalAlpha = (f.a + (0.35 - f.a) * f.hov) * life;
      ctx.drawImage(s.c, x, y, s.w, s.h);
    }
    ctx.globalAlpha = 1;
    this.ms += performance.now() - t0;
  }
}
