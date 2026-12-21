// Stage: moves the single field between section anchors (stations), runs the scan clock (project-scan-ui),
// the cursor lens, and keeps DOM overlays (doorway H1, intent dot, reticle) on the same figure math.
import { gsap } from 'gsap';
import { drawFallback } from './field.js';
import { Field2D } from './field2d.js';
import { gatePlate, wallPlate, linePlate, haloPlate, fitRect, figToPx, pxToFig, samplePlate } from './plates.js';
import { reduced as prefersReduced } from '../core/ui.js';

export const bus = new EventTarget();
export const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

const lerp = (a, b, t) => a + (b - a) * t;
const ease = gsap.parseEase('power2.inOut');

export function createStage() {
  const canvas = document.getElementById('field');
  const mobile = innerWidth <= 600;
  const reduced = prefersReduced();
  const PW = mobile ? 256 : 384, PH = Math.round(PW / 1.25);
  const stations = [
    { key: 'hero', fit: 'contain', plate: 'gate', floor: 1, narrow: 1, alpha: 1, split: 0, gain: 1, lens: true },
    { key: 'slice', fit: 'contain', plate: 'gate', floor: 0.85, narrow: 0.7, alpha: 1, split: 0, gain: 1, lens: true },
    { key: 'questions', fit: 'contain', plate: 'gate', floor: 0, narrow: 1, alpha: 0.42, split: 0, gain: 1 },
    { key: 'wall', fit: 'width', plate: 'wall', floor: 0, narrow: 1, alpha: 0.36, split: 0, gain: 1 },
    { key: 'attack', fit: 'contain', plate: 'gate', floor: 0.5, narrow: 0.8, alpha: 1, split: 0, gain: 1, lens: true },
    { key: 'python', fit: 'width', plate: 'python', floor: 0, narrow: 1, alpha: 0.9, split: 0, gain: 0, lens: true },
    { key: 'footer', fit: 'width', plate: 'line', floor: 0, narrow: 1, alpha: 1, split: 0, gain: 1 },
  ];
  stations.forEach((s) => (s.el = document.querySelector(`[data-anchor="${s.key}"]`)));
  const dirs = [[1, 0], [0, 1], [0, -1], [-1, 0], [0, 1], [0, -1]];
  const trans = new Array(stations.length - 1).fill(0);
  const shown = { p: 0 };

  const plates = {
    gate: gatePlate(PW, PH),
    wall: wallPlate(PW, PH, []),
    line: linePlate(PW, PH),
    python: haloPlate(PW, PH, Object.assign([], { lineU: 0 })),
  };

  const heroEl = stations[0].el;
  // html.gate-live hides the static CSS gate (.gate-static). It is set only while a canvas is actually painting.
  const live = (on) => document.documentElement.classList.toggle('gate-live', on);
  const heroRect = () => fitRect(heroEl.getBoundingClientRect());
  let field = null, fallback = null;
  const pitchPx = mobile ? 6 : 6.5;
  try {
    field = new Field2D(canvas, { mobile, reduced, pitchPx, unitHint: Math.max(120, heroRect().w / 2) });
    Object.entries(plates).forEach(([k, p]) => field.setPlate(k, p));
  } catch (e) {
    canvas.remove();
    fallback = document.createElement('canvas');
    fallback.className = 'field-fallback'; fallback.setAttribute('aria-hidden', 'true');
    document.body.prepend(fallback);
    const draw = () => { try { drawFallback(fallback, heroRect(), plates.gate, pitchPx); live(true); } catch (err) { live(false); } };
    draw(); addEventListener('resize', draw);
  }
  const S = field?.state;

  // ---------- station interpolation ----------
  const rectOf = (st) => fitRect(st.el.getBoundingClientRect(), st.fit);
  function update(dt) {
    let idx = 0;
    while (idx < trans.length && trans[idx] >= 1) idx++;
    let p = idx < trans.length ? trans[idx] : 0;
    if (reduced) { const target = p < 0.5 ? 0 : 1; shown.p += (target - shown.p) * Math.min(1, dt / 0.25 * 3); p = shown.p; }
    const a = stations[idx], b = stations[Math.min(idx + 1, stations.length - 1)];
    const e = ease(p);
    const ra = rectOf(a), rb = p > 0 ? rectOf(b) : ra;
    S.rect.x = lerp(ra.x, rb.x, e); S.rect.y = lerp(ra.y, rb.y, e); S.rect.w = lerp(ra.w, rb.w, e); S.rect.h = lerp(ra.h, rb.h, e);
    S.A = a.plate; S.B = b.plate; S.mix = p; S.mixDir = dirs[Math.min(idx, dirs.length - 1)];
    S.floor = lerp(a.floor, b.floor, e); S.narrow = lerp(a.narrow, b.narrow, e);
    S.alpha = lerp(a.alpha, b.alpha, e); S.split = lerp(a.split, b.split, e);
    S.gainA = a.gain; S.gainB = b.gain;
    api.current = p < 0.5 ? a.key : b.key;
    api.lensOk = (p < 0.5 ? a : b).lens && !reduced;
  }

  // ---------- scan clock (one clock for light, band and lettering) ----------
  const scan = { next: 2.0, t: -1, n: 0, blocked: false, onLetter: null, onDone: null };
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  function scanTick(time, dt) {
    if (!S) return;
    const active = api.current === 'hero' && !reduced && !scan.blocked && !document.hidden;
    if (scan.t < 0) {
      S.scan[0] = 0; S.scan[2] = 0; S.scan[3] = Math.max(0, S.scan[3] - dt / 1.2);
      if (active && time >= scan.next) { scan.t = 0; scan.n++; }
      return;
    }
    scan.t += dt;
    const t = scan.t;
    const light = t < 0.54 ? t / 0.54 : t < 1.26 ? 1 : Math.max(0, 1 - (t - 1.26) / 1.28);
    const width = 0.055 * Math.min(1, Math.max(0, (t - 0.54) / 0.38));
    const travel = Math.min(1, Math.max(0, (t - 1.26) / 1.28));
    const s = lerp(1.445, 0.012, ease(travel));
    S.scan[0] = s; S.scan[1] = width; S.scan[2] = travel >= 1 ? 0 : light; S.scan[3] = travel > 0 ? 1 : 0;
    scan.onLetter?.(t, travel);
    if (travel >= 1) { scan.t = -1; scan.next = time + 9 + (rnd() - 0.5) * 3; scan.onDone?.(scan.n); }
  }

  // ---------- lens ----------
  const lensCap = document.querySelector('[data-lens-cap]');
  let pressing = false;
  function pointer(x, y, on) {
    if (!S) return;
    S.cursor.tx = x; S.cursor.ty = y;
    const r = S.rect, m = 40;
    const inside = x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m;
    S.cursor.ta = on && api.lensOk && inside ? 1 : 0;
    // rule caption when the lens sits over a part that carries a verdict
    if (lensCap && api.current === 'slice' && S.cursor.ta && api.partRules) {
      const part = field.partAt(x, y);
      const rule = api.partRules[part];
      if (rule) {
        const box = lensCap.parentElement.getBoundingClientRect();
        lensCap.textContent = rule;
        gsap.set(lensCap, { x: x - box.left + S.lensR * 0.72, y: y - box.top - S.lensR * 0.72, autoAlpha: 1 });
        return;
      }
    }
    if (lensCap) gsap.set(lensCap, { autoAlpha: 0 });
  }
  if (field && matchMedia('(pointer: fine)').matches) {
    document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') pointer(e.clientX, e.clientY, true); }, { passive: true });
    document.addEventListener('pointerleave', () => pointer(-9999, -9999, false));
  }
  const demoStage = stations[1].el;
  if (field && demoStage) {
    demoStage.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') { pressing = true; scan.blocked = true; pointer(e.clientX, e.clientY, true); } });
    demoStage.addEventListener('pointermove', (e) => { if (pressing) pointer(e.clientX, e.clientY, true); });
    const up = () => { if (pressing) { pressing = false; scan.blocked = api.verdictRunning; pointer(-9999, -9999, false); } };
    demoStage.addEventListener('pointerup', up); demoStage.addEventListener('pointercancel', up);
  }

  // ---------- doorway: the H1 stands inside the projected opening ----------
  const door = document.querySelector('[data-doorway]');
  const h1 = door?.querySelector('h1');
  function fitDoorway() {
    if (!door) return;
    const box = heroEl.getBoundingClientRect();
    const r = fitRect({ left: 0, top: 0, width: box.width, height: box.height });
    const [x0, y0] = figToPx(r, -0.29, 1.27), [x1, y1] = figToPx(r, 0.29, 0.05);
    const w = (x1 - x0) * 0.92, h = (y1 - y0);
    Object.assign(door.style, { left: x0 + (x1 - x0 - w) / 2 + 'px', top: y0 + 'px', width: w + 'px', height: h * 0.86 + 'px' });
    const max = parseFloat(getComputedStyle(document.documentElement).fontSize) * 6.5;
    let size = Math.min(max, w * 0.42);
    h1.style.setProperty('--h1-size', size + 'px');
    for (let i = 0; i < 40 && (h1.scrollWidth > w + 1 || h1.offsetHeight > h * 0.8) && size > 18; i++) {
      size *= 0.94; h1.style.setProperty('--h1-size', size + 'px');
    }
  }

  // ---------- plates that depend on data / layout ----------
  function setWall(verdicts) {
    plates.wall = wallPlate(PW, PH, verdicts);
    field?.setPlate('wall', plates.wall);
  }
  function setHalo() {
    const st = stations[5]; if (!st.el || !field) return;
    const r = rectOf(st);
    const cards = [...document.querySelectorAll('[data-fcard]')].map((c) => c.getBoundingClientRect());
    const rects = cards.map((b) => {
      const [u0, v1] = pxToFig(r, b.left, b.top), [u1, v0] = pxToFig(r, b.right, b.bottom);
      return { cx: (u0 + u1) / 2, cy: (v0 + v1) / 2, hx: (u1 - u0) / 2, hy: (v1 - v0) / 2 };
    });
    const th = document.querySelector('.threshold')?.getBoundingClientRect();
    const vertical = innerWidth > 600;
    if (th) { const [lu, lv] = pxToFig(r, th.left + th.width / 2, th.top + th.height / 2); rects.lineU = lu; rects.lineV = lv; }
    plates.python = haloPlate(PW, PH, rects, { vertical });
    field.setPlate('python', plates.python);
  }

  // ---------- render loop: gsap.ticker is the only clock ----------
  const deltas = [];
  let degrade = 0, lastDegrade = 0;
  const prevL = window.__limenia || {};
  window.__limenia = { deltas, get degrade() { return degrade; }, get count() { return field?.count || 0; }, get lensCount() { return field?.lensCount || 0; }, fallback: !field, get field() { return field; }, get state() { return field?.state; }, renderer: '2d' };
  for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(prevL))) if (!(k in window.__limenia)) Object.defineProperty(window.__limenia, k, d);
  let blank = 0, fails = 0;
  const frame = (time, dt) => {
    try {
      update(dt);
      scanTick(time, dt);
      field.render(dt);
      fails = 0;
      // watchdog: on the hero, after the intro, a frame with no dots means the canvas is not showing the gate
      if (api.current === 'hero' && S.intro >= 1 && S.alpha > 0.5) { blank = field.drawn > 0 ? 0 : blank + 1; live(blank < 20); }
      else live(true);
    } catch (err) {
      if (++fails === 1) console.warn('[limenia] field frame:', err);
      live(false);
    }
  };
  if (field) {
    gsap.ticker.add((time, deltaMS) => {
      if (document.hidden) return;
      const dt = Math.min(deltaMS / 1000, 0.05);
      deltas.push(deltaMS); if (deltas.length > 600) deltas.shift();
      // adaptive degradation: p95 > 20 ms over ~3 s → lens fine layer, then floor, then pitch +20%
      if (deltas.length >= 180 && time - lastDegrade > 5 && degrade < 3) {
        const recent = deltas.slice(-180).sort((a, b) => a - b);
        if (recent[Math.floor(recent.length * 0.95)] > 20) {
          degrade++; lastDegrade = time;
          if (degrade === 1) field.noLens = true;
          else if (degrade === 2) field.noFloor = true;
          else { field.pitchPx *= 1.2; field.buildBase(); }
        }
      }
      frame(time, dt);
    });
  }
  let rt;
  addEventListener('resize', () => {
    field?.resize(); try { fitDoorway(); } catch {}
    // dot pitch follows the hero size: rebuild the lattice when the figure grows/shrinks by more than 20 %
    if (field) { const u = Math.max(120, heroRect().w / 2); if (Math.abs(u / field.unitHint - 1) > 0.2) { field.unitHint = u; field.buildBase(); } }
    clearTimeout(rt); rt = setTimeout(setHalo, 200);
  });

  const api = {
    field, fallback, plates, stations, trans, scan, current: 'hero', lensOk: false, partRules: null, verdictRunning: false,
    setWall, setHalo, fitDoorway, reduced,
    setTransition(i, p) { trans[i] = p; },
    figToStage(el, u, v) { const b = el.getBoundingClientRect(); return figToPx({ x: 0, y: 0, w: b.width, h: b.height }, u, v); },
    pitchAt(el) { return field ? field.pf * el.getBoundingClientRect().width / 2 : pitchPx; },
    blockScan(on) { scan.blocked = on; api.verdictRunning = on; },
  };
  try { fitDoorway(); } catch (err) { console.warn('[limenia] doorway:', err); }
  // first frame now, not on the next ticker tick: the gate never depends on a later callback to appear
  if (field) frame(gsap.ticker.time, 0);
  return api;
}
