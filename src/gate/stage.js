// Stage: one figure travels between the sections (stations). It rides its own section 1:1 until the next section has really
// entered the viewport (GATE), then every dot travels to its place in the next figure over TRAVEL of scroll and holds again.
// The position is a pure function of scrollY, so scrolling back reverses it exactly. Gate figures live on the lattice
// (plates.js); wall, rails, frame, chain and footer line are point figures as tall as their section (figures.js).
// Also runs the scan clock (project-scan-ui), the cursor lens, and keeps DOM overlays (doorway H1, intent dot, reticle) on
// the same figure math.
import { gsap } from 'gsap';
import { drawFallback } from './field.js';
import { Field2D } from './field2d.js';
import { TextMask, wallFigure, railsFigure, frameFigure, chainFigure, lineFigure, latticeFigure, pairFigures } from './figures.js';
import { gatePlate, haloPlate, fitRect, figToPx, pxToFig, samplePlate } from './plates.js';
import { reduced as prefersReduced } from '../core/ui.js';
import { Ambient } from './ambient.js';
import { t, getLang } from '../core/i18n.js';

export const bus = new EventTarget();
export const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

const lerp = (a, b, t) => a + (b - a) * t;
const ease = gsap.parseEase('power2.inOut');
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
// In viewport heights. GATE: the next section's top must rise past this line before the figure leaves its section.
// TRAVEL: scroll distance of the move. SEAT: a low anchor (phones) delays the move until it can end this high on screen.
const GATE = 0.65, TRAVEL = 0.7, SEAT = 0.6;
// soft start, long settle: 97 % of the way at 80 % of the window
const glide = (p) => 1 - Math.pow(1 - Math.pow(p, 1.6), 3);

export function createStage() {
  const canvas = document.getElementById('field');
  const mobile = innerWidth <= 600;
  const reduced = prefersReduced();
  const PW = mobile ? 256 : 384, PH = Math.round(PW / 1.25);
  const stations = [
    { key: 'hero', fit: 'contain', plate: 'gate', floor: 1, narrow: 1, alpha: 1, split: 0, lens: true, hero: true },
    { key: 'slice', fit: 'contain', plate: 'gate', floor: 0.85, narrow: 0.7, alpha: 1, split: 0, lens: true, verdicts: true, flow: mobile },
    { key: 'questions', fit: 'contain', plate: 'gate', floor: 0, narrow: 1, alpha: mobile ? 0.7 : 0.5, split: 0, lens: true, flow: true,
      // phones stack the two questions over two screens: the gate stands around both instead of above them
      build: mobile ? ({ W, H, k, mask }) => frameFigure({ W, H, P: 6 * k, left: 40, w: 44, lintelY: 14, lintelH: 40, bottom: H - 30, mask }) : null },
    { key: 'wall', alpha: 1, split: 0, lens: true, flow: true, travel: 0.9,
      build: ({ W, H, k, of, mask }) => wallFigure({ W, H, P: (mobile ? 8.5 : 16) * k, mobile, mask, verdicts: verdictList, rows: [...document.querySelectorAll('[data-wall-list] .wall-row')].map(of) }) },
    { key: 'attack', fit: 'contain', plate: 'gate', floor: 0.5, narrow: 0.8, alpha: 1, split: 0, lens: true, flow: true },
    { key: 'python', fit: 'width', plate: 'python', floor: 0, narrow: 1, alpha: 0.9, split: 0, lens: true, flow: true },
    { key: 'contracts', alpha: 0.95, split: 0, lens: true, flow: true,
      build: ({ W, H, k, of, $, mask }) => railsFigure({ W, H, P: (mobile ? 5.5 : 7.5) * k, mobile, mask, cards: [...document.querySelectorAll('.ct-rail')].map(of), headBottom: (({ y, h }) => y + h)(of($('.ct-status'))) }) },
    { key: 'limits', alpha: 0.95, split: 0, lens: true, flow: true, travel: mobile ? 0.7 : 0.45, // short section: leave room to hold before the footer
      build: ({ W, H, k, of, $, mask }) => { const m = of($('#limits .wrap')).x, w = mobile ? 36 : Math.min(130, Math.max(84, m)); return frameFigure({ W, H, P: (mobile ? 6 : 7.5) * k, left: mobile ? 28 : m + 8, w, lintelY: 10, lintelH: mobile ? 34 : 54, bottom: H + 100, mask }); } },
    { key: 'footer', alpha: 1, split: 0, lens: true, flow: true, build: ({ W, k }) => lineFigure({ W, P: (mobile ? 9 : 13) * k, y: 110 }) },
  ];
  stations.forEach((s) => (s.el = document.querySelector(`[data-anchor="${s.key}"]`) || document.getElementById(s.key)));
  stations.forEach((s) => (s.rect = { x: 0, y: 0, w: 0, h: 0 }));
  stations.forEach((s) => (s.sec = s.el?.closest('section, footer') || s.el));

  const plates = {
    gate: gatePlate(PW, PH),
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
  // the text mask is shared by the figures in transit and the ambient dots
  const mask = new TextMask();
  if (field) { field.mask = mask; try { field.ambient = new Ambient({ mobile, reduced, mask }); } catch (err) { console.warn('[limenia] ambient:', err); } }

  // ---------- the figure: placed from the DOM and scrollY every frame ----------
  const reticle = document.querySelector('[data-reticle]');
  let reticleA = -1;
  const rectOf = (st) => fitRect(st.el.getBoundingClientRect(), st.fit);
  // scroll window [start, end] of the move into each station. The pin spacer, not the pinned section, gives the page position.
  function windows() {
    const H = innerHeight, sy = scrollY, maxS = document.documentElement.scrollHeight - H;
    for (let i = 1; i < stations.length; i++) {
      const st = stations[i], top = (st.sec.closest('.pin-spacer') || st.sec).getBoundingClientRect().top + sy, gate = top - GATE * H;
      const run = (st.travel || TRAVEL) * H;
      let end = gate + run;
      if (!st.build) {
        // offset inside the section is pin-independent
        const r = rectOf(st), inSec = r.y - st.sec.getBoundingClientRect().top;
        end = Math.max(end, top + inSec + r.h / 2 - SEAT * H);
      }
      // dots that travel one by one may leave at the gate line and take the long way; a rigid figure waits instead
      st.start = st.flow ? gate : end - run;
      // the last section stops short of the top edge: the move ends with the page
      if (end > maxS) { end = maxS; st.start = Math.min(st.start, end - 0.23 * H); }
      st.end = end;
      const pv = stations[i - 1]; if (i > 1 && pv.end > st.start) pv.end = Math.max(pv.start + 1, st.start);
    }
  }

  // ---------- point figures, measured from the DOM ----------
  const sections = [...document.querySelectorAll('.hero, .sec, .footer')];
  let verdictList = [], chain = null, ver = 0;
  const figs = {}, pairs = {};
  function relayout() {
    if (!field) return;
    mask.build(sections);
    const W = document.documentElement.clientWidth;
    const box = (sec) => { const b = sec.getBoundingClientRect(); return { h: b.height, of: (el) => { const r = el.getBoundingClientRect(); return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height }; } }; };
    const $ = (s) => document.querySelector(s), k = field.pitchPx / pitchPx;
    for (const st of stations) if (st.build) { const s = box(st.sec); figs[st.key] = st.build({ W, H: s.h, k, of: s.of, $, mask: mask.local(st.sec) }); }
    const sl = stations[1].sec, sb = box(sl);
    chain = chainFigure({ W, H: sb.h, P: (mobile ? 6 : 7) * k, y: sb.h - (mobile ? 62 : 78), mobile, mask: mask.local(sl) });
    ver++;
  }
  let lt = 0;
  const relayoutSoon = (ms = 120) => { clearTimeout(lt); lt = setTimeout(relayout, ms); };
  // a station as the renderer wants it: figure + origin in client px. Gate stations become points only while they travel.
  function part(st, alpha = st.alpha) {
    if (st.build) { const b = st.sec.getBoundingClientRect(); return { fig: figs[st.key], ox: b.left, oy: b.top, alpha, key: st.key }; }
    const r = rectOf(st), pl = plates[st.plate], id = `${ver}|${Math.round(r.w)}|${field.pf}`;
    let c = st.cache;
    if (!c || c.id !== id || c.pl !== pl) c = st.cache = { id, pl, fig: latticeFigure({ L: field.L, pf: field.pf, plate: pl, r }) };
    return { fig: c.fig, ox: r.x, oy: r.y, alpha, split: st.split, rect: r, plate: st.plate, narrow: st.narrow, floor: st.floor, key: st.key };
  }
  function pairOf(A, B, up) {
    const id = A.key + '>' + B.key, c = pairs[id];
    if (c && c.a === A.fig && c.b === B.fig) return c.pair;
    return (pairs[id] = { a: A.fig, b: B.fig, pair: pairFigures(A.fig, B.fig, { up }) }).pair;
  }
  const chainPart = () => { const b = stations[1].sec.getBoundingClientRect(); return { kind: 'pts', key: 'chain', fig: chain, ox: b.left, oy: b.top, alpha: 0.85, lens: true, rect: { x: 0, y: b.bottom - 120, w: b.width, h: 100 } }; };
  // the part of a tall figure that is on screen; the ambient glow gathers at its foot
  const seen = (b, H) => { const y = Math.max(0, b.top), y1 = Math.min(H, b.bottom); return { x: b.left, y, w: b.width, h: Math.max(0, y1 - y) }; };
  const still = (st) => {
    if (!st.build) return { key: st.key, el: st.el, plate: st.plate, rect: (st.rect = rectOf(st)), lens: st.lens, alpha: st.alpha, split: st.split, narrow: st.narrow, floor: st.floor, hero: st.hero, verdicts: st.verdicts, own: 1 };
    return { ...part(st), kind: 'pts', lens: st.lens, rect: seen(st.sec.getBoundingClientRect(), innerHeight) };
  };

  const view = { rect: { x: 0, y: 0, w: 0, h: 0 }, own: 1 };
  const travel = { from: 'hero', to: 'hero', p: 0, e: 0 };
  function update() {
    const H = innerHeight, V = S.views; V.length = 0;
    if (!chain) relayout();
    mask.frame();
    if (reduced) {
      // reduced motion: every section keeps its own composed figure, nothing travels
      let main = null, best = -1;
      for (const v of [...stations.map(still), chainPart()]) {
        const r = v.rect, vis = Math.min(H, r.y + r.h) - Math.max(0, r.y);
        if (vis < -40 - (field?.over || 0) || r.w < 4 || (v.kind && vis <= 0)) continue;
        V.push(v);
        if (vis > best) { best = vis; main = v; }
      }
      if (main) Object.assign(S.rect, main.rect);
      api.current = main ? main.key : '';
    } else {
      windows();
      const sy = scrollY;
      let i = stations.length - 1;
      while (i > 0 && sy <= stations[i].start) i--;
      const b = stations[i], a = stations[Math.max(0, i - 1)];
      const p = i ? clamp01((sy - b.start) / Math.max(1, b.end - b.start)) : 1;
      let e = glide(p), near = b;
      if (p >= 1) {
        const v = still(b); V.push(v); Object.assign(S.rect, v.rect);
        // the gate log sits below the gate: its chain gathers while the gate leaves with the page
        if (b.key === 'slice') { const c = chainPart(), y = (c.rect.y + 40) / H; c.build = clamp01((0.98 - y) / 0.34); if (c.build > 0) V.push(c); }
      } else if (b.flow) {
        e = smooth(p); near = p < 0.5 ? a : b;
        const leave = a.key === 'slice' ? chainPart() : part(a), come = part(b);
        if (a.key === 'slice') { const g = still(a); g.alpha *= 1 - smooth(p / 0.45); g.floor *= 1 - smooth(p / 0.3); g.own = 1 - smooth(p / 0.3); g.cover = 1 - p; if (g.alpha > 0.01) V.push(g); }
        leave.floor = (leave.floor || 0) * (1 - smooth(p / 0.3)); come.floor = (come.floor || 0) * smooth((p - 0.72) / 0.28);
        leave.cover = 1 - smooth(p * 1.6); come.cover = smooth(p * 1.6 - 0.6);
        const R = (st, q) => (st.build ? seen(st.sec.getBoundingClientRect(), H) : q.rect), ra = R(a, leave), rb = R(b, come);
        V.push({ kind: 'flow', key: near.key, parts: [leave, come], pair: pairOf(leave, come, !b.build), p, lens: true, rect: { x: 0, y: 0, w: innerWidth, h: H } });
        for (const q of ['x', 'y', 'w', 'h']) S.rect[q] = lerp(ra[q], rb[q], e);
      } else {
        // hero → first crossing on wide screens: the gate itself moves, whole
        const ra = rectOf(a), rb = rectOf(b), r = view.rect, atGate = ra.y + (sy - b.start);
        if (atGate < -ra.h - 24) ra.y += -ra.h - 24 - atGate; // out of sight when the move starts: bring it in from the top edge
        for (const q of ['x', 'y', 'w', 'h']) r[q] = lerp(ra[q], rb[q], e);
        near = e < 0.5 ? a : b;
        const air = 4 * e * (1 - e);
        view.key = near.key; view.el = near.el; view.lens = near.lens; view.plate = near.plate; view.from = a.plate; view.to = b.plate; view.mix = e;
        view.alpha = lerp(a.alpha, b.alpha, e); view.split = lerp(a.split, b.split, e); view.narrow = lerp(a.narrow, b.narrow, e);
        view.floor = lerp(a.floor, b.floor, e) * (1 - 0.8 * air);
        view.air = air; // text the figure passes behind stays readable
        // hero scan and verdict states belong to one section: they fade out before the figure is half way
        view.hero = near.hero; view.verdicts = near.verdicts; view.own = near === a ? 1 - smooth(e / 0.4) : smooth((e - 0.6) / 0.4);
        V.push(view); Object.assign(S.rect, r);
      }
      Object.assign(travel, { from: a.key, to: b.key, p, e });
      api.current = S.rect.y + S.rect.h > 24 && S.rect.y < H - 24 ? near.key : '';
      // the attack reticle marks a post of the figure, so it shows only while the figure stands there
      const seat = p >= 1 ? (b.key === 'attack' ? 1 : 0) : a.key === 'attack' ? 1 - smooth(p / 0.12) : b.key === 'attack' ? smooth((p - 0.88) / 0.12) : 0;
      if (reticle && seat !== reticleA) { reticleA = seat; reticle.style.opacity = seat; }
    }
    // H1 ink mask follows the hero box (it scrolls with the page); flat [x0,y0,x1,y1,…] in client px, no per-frame allocation
    const mk = api.inkMask, M = S.mask;
    M.length = 0;
    if (mk.length) { const hb = heroEl.getBoundingClientRect(); if (hb.bottom > 0) for (const m of mk) M.push(hb.left + m.x0, hb.top + m.y0, hb.left + m.x1, hb.top + m.y1); }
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
    const m = 40;
    const over = on && !reduced ? S.views.find(({ lens, rect: r }) => lens && x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m) : null;
    S.cursor.ta = over ? 1 : 0;
    // rule caption when the lens sits over a part that carries a verdict
    if (lensCap && over?.verdicts && api.partRules) {
      const part = field.partAt(x, y, over);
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

  // ---------- doorway, Option B (plan §1): the question stands on the threshold, crossing the posts ----------
  // Line breaks are data (hero.h1.lines). Size comes from one pass over measured ink (canvas actualBoundingBox),
  // not from shrinking until it fits: EN = min(8rem, 0.156 W); zh/ko target 0.82 × EN. No ink edge may sit within
  // 0.25 em of a post edge (inner ±0.145 W, outer ±0.275 W). At the 8rem cap the width axis opens instead of the
  // size, so the 0.156 W ratio holds. The last baseline is locked to the sill line (v = 0.05).
  const door = document.querySelector('[data-doorway]');
  const h1 = door?.querySelector('h1');
  const mctx = document.createElement('canvas').getContext('2d');
  const doorLog = { collisions: 0 };
  let builtKey = '';
  function buildH1() {
    if (!h1) return;
    const raw = t('hero.h1.lines');
    const lines = Array.isArray(raw) && raw.length ? raw : [t('hero.h1')];
    const key = getLang() + '|' + lines.join('|');
    if (key === builtKey && h1.querySelector('.ln')) return;
    builtKey = key;
    h1.setAttribute('aria-label', t('hero.h1'));
    h1.innerHTML = lines.map((l) => `<span class="ln" aria-hidden="true"><span class="lt">${escH(l)}<i class="bl"></i></span></span>`).join('');
  }
  const escH = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function inkAt(txt, px, cs, kw, lsEm) {
    mctx.font = `${cs.fontWeight} ${kw} ${px}px ${cs.fontFamily}`;
    try { mctx.fontStretch = kw; } catch {}
    const m = mctx.measureText(txt), n = [...txt].length, ls = lsEm * px;
    return { l: -m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight + (n - 1) * ls, adv: m.width + n * ls, asc: m.actualBoundingBoxAscent, desc: m.actualBoundingBoxDescent };
  }
  function fitDoorway() {
    if (!door || !h1) return;
    buildH1();
    const box = heroEl.getBoundingClientRect();
    const r = fitRect({ left: 0, top: 0, width: box.width, height: box.height });
    const W = r.w, axis = r.x + W / 2;
    const sillY = figToPx(r, 0, 0.05)[1];
    const cjk = getLang() !== 'en';
    Object.assign(door.style, { left: '0px', top: '0px', width: box.width + 'px', height: 'auto' });
    h1.style.fontStretch = ''; h1.style.letterSpacing = '';
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const cs = getComputedStyle(h1);
    const lsEm = (parseFloat(cs.letterSpacing) || 0) / (parseFloat(cs.fontSize) || 1);
    const lts = [...h1.querySelectorAll('.lt')], texts = lts.map((e) => e.textContent);
    const K = 0.156, cap = 8 * rem;
    const enSize = Math.min(cap, K * W);
    const base = cjk ? 0.82 * enSize : enSize;
    // ink per line at 100 px, zero tracking, for both ends of the width range (CJK faces have no width axis)
    const at = (kw) => texts.map((tx) => Object.assign(inkAt(tx, 100, cs, kw, 0), { n: [...tx].length }));
    const i875 = at(cjk ? 'normal' : 'semi-condensed'), i100 = cjk ? i875 : at('normal');
    let stretch0 = 87.5;
    const widest = (arr) => Math.max(...arr.map((m) => m.r - m.l));
    if (!cjk && enSize < K * W - 0.5) {
      const need = (K * W) / enSize, gain = widest(i100) / widest(i875);
      stretch0 = 87.5 + 12.5 * Math.min(1, Math.max(0, (need - 1) / Math.max(gain - 1, 1e-3)));
    }
    // ink at px for a width-axis position and tracking (em); tracking adds (n-1) gaps to the ink, n to the advance
    const lsAt = (ls, i) => (Array.isArray(ls) ? ls[i] : ls);
    const inkWith = (px, st, ls) => { const f = (st - 87.5) / 12.5, k = px / 100; return i875.map((a, i) => { const b = i100[i], mix = (x, y) => (x + (y - x) * f) * k, li = lsAt(ls, i); return { l: mix(a.l, b.l), r: mix(a.r, b.r) + (a.n - 1) * li * px, adv: mix(a.adv, b.adv) + a.n * li * px, asc: mix(a.asc, b.asc), desc: mix(a.desc, b.desc) }; }); };
    const edges = [0.145 * W, 0.275 * W];
    const marginWith = (px, st, ls) => Math.min(...inkWith(px, st, ls).map((m) => { const half = (m.r - m.l) / 2; return Math.min(...edges.map((e) => Math.abs(half - e))) / px; }));
    // nearest passing (size, tracking, width) to the target. Size: EN ±2 % steps never above the cap, CJK ±1 % within
    // ±20 %. Tracking: ±0.02 em around the CSS value. Width axis (EN only): 87.5-100 %, so the cap size can still clear a post.
    const BAND = 0.30; // 0.25 em rule + 0.05 em for antialiased ink edges (Hangul measures widest)
    const step = cjk ? 0.01 : 0.02, maxN = cjk ? 20 : 5;
    const lsOpts = [0, 0.01, -0.01, 0.02, -0.02], stOpts = cjk ? [87.5] : [stretch0, 87.5, 90, 92.5, 95, 97.5, 100].filter((v, i, a) => a.indexOf(v) === i);
    let best = null;
    for (let n = 0; n <= maxN; n++) for (const sg of n ? [-1, 1] : [1]) {
      const fc = 1 + sg * n * step, px = base * fc;
      if (!cjk && px > cap + 0.01) continue;
      for (const dls of lsOpts) for (const st of stOpts) {
        const cost = n * step + 1.5 * Math.abs(dls) + Math.abs(st - stretch0) / 250;
        if (best && cost >= best.cost) continue;
        if (marginWith(px, st, lsEm + dls) >= BAND) best = { fc, dls, st, cost };
      }
    }
    // last resort (CJK at the 8rem cap, e.g. ko at 1920x1080): per-line tracking within ±0.04 em, spread penalised,
    // so a long line 1 can tighten inside the outer posts while line 2 opens past the inner posts
    if (!best && cjk && texts.length > 1) {
      const d = [-0.04, -0.03, -0.02, -0.01, 0, 0.01, 0.02, 0.03, 0.04];
      const combos = texts.reduce((acc) => acc.flatMap((c) => d.map((x) => [...c, x])), [[]]);
      for (let n = 0; n <= maxN; n++) for (const sg of n ? [-1, 1] : [1]) {
        const fc = 1 + sg * n * step, px = base * fc;
        for (const c of combos) {
          const spread = Math.max(...c) - Math.min(...c), cost = n * step + 1.5 * Math.max(...c.map(Math.abs)) + 2 * spread;
          if (best && cost >= best.cost) continue;
          if (marginWith(px, 87.5, c.map((x) => lsEm + x)) >= BAND) best = { fc, dls: c, st: 87.5, cost };
        }
      }
    }
    const ok = !!best;
    const factor = ok ? best.fc : 1, dls = ok ? best.dls : 0, stretch = ok ? best.st : stretch0;
    const lsFit = Array.isArray(dls) ? dls.map((x) => lsEm + x) : lsEm + dls;
    const ink = (px) => inkWith(px, stretch, lsFit), margin = (px) => marginWith(px, stretch, lsFit);
    if (!ok) { doorLog.collisions++; console.warn('[limenia] doorway:collision', { lang: getLang(), W: Math.round(W), margin: +margin(base).toFixed(3) }); }
    const size = base * factor;
    h1.style.setProperty('--h1-size', size + 'px');
    h1.style.letterSpacing = !Array.isArray(dls) && dls ? lsFit.toFixed(4) + 'em' : '';
    lts.forEach((e, i) => (e.style.letterSpacing = Array.isArray(dls) ? lsFit[i].toFixed(4) + 'em' : ''));
    if (!cjk) h1.style.fontStretch = stretch.toFixed(2) + '%';
    // centre each line on the figure axis by its ink, then drop the block so the last baseline sits on the sill
    const lnEls = [...h1.querySelectorAll('.ln')], fin = ink(size);
    lnEls.forEach((ln) => (ln.style.transform = ''));
    // baselines in doorway coordinates, transform-free: .bl's offsetParent can be .lt (positioned by the intro), so sum the chain
    // (subpixel: read rects with the line transforms parked for one synchronous measure, then restore them)
    const parked = lts.map((e) => e.style.transform); lts.forEach((e) => (e.style.transform = 'none'));
    const dTop = door.getBoundingClientRect().top, blTops = [...h1.querySelectorAll('.bl')].map((b) => b.getBoundingClientRect().top - dTop);
    lts.forEach((e, i) => (e.style.transform = parked[i]));
    const baseOf = (bl) => blTops[[...h1.querySelectorAll('.bl')].indexOf(bl)];
    const rows = lnEls.map((ln, i) => {
      const lt = lts[i], bl = lt.querySelector('.bl'), m = fin[i];
      const inkC = lt.offsetLeft + lt.offsetWidth / 2 + ((m.l + m.r) / 2 - m.adv / 2);
      const dx = axis - inkC;
      ln.style.transform = `translateX(${dx.toFixed(2)}px)`;
      return { text: texts[i], dx, base: baseOf(bl), half: (m.r - m.l) / 2, asc: m.asc, desc: m.desc };
    });
    const top = sillY - rows[rows.length - 1].base;
    door.style.top = top + 'px';
    // ink mask for the field (stage coordinates, padded 0.12 em): dots behind the glyphs render at alpha × 0.22
    const pad = 0.12 * size;
    api.inkMask = rows.map((w) => ({ x0: axis - w.half - pad, x1: axis + w.half + pad, y0: top + w.base - w.asc - pad, y1: top + w.base + w.desc + pad }));
    const marginEm = ok ? margin(size) : margin(base);
    const lastBase = top + baseOf(h1.querySelectorAll('.bl')[rows.length - 1]);
    Object.assign(doorLog, {
      lang: getLang(), viewport: [innerWidth, innerHeight], figure: { x: +(box.left + r.x).toFixed(1), y: +(box.top + r.y).toFixed(1), w: +W.toFixed(1), h: +r.h.toFixed(1) },
      h1Size: +size.toFixed(2), targetSize: +base.toFixed(2), factor: +factor.toFixed(3), stretch: +stretch.toFixed(2), lsEm: Array.isArray(lsFit) ? lsFit.map((x) => +x.toFixed(4)) : +lsFit.toFixed(4), trackingDeltaEm: dls,
      posts: { innerL: +(box.left + axis - edges[0]).toFixed(1), innerR: +(box.left + axis + edges[0]).toFixed(1), outerL: +(box.left + axis - edges[1]).toFixed(1), outerR: +(box.left + axis + edges[1]).toFixed(1) },
      axisX: +(box.left + axis).toFixed(1), sillY: +(box.top + sillY).toFixed(1),
      ink: rows.map((w) => ({ text: w.text, x0: +(box.left + axis - w.half).toFixed(1), x1: +(box.left + axis + w.half).toFixed(1), y0: +(box.top + top + w.base - w.asc).toFixed(1), y1: +(box.top + top + w.base + w.desc).toFixed(1), wW: +((2 * w.half) / W).toFixed(3) })),
      collisionMarginEm: +marginEm.toFixed(3), collision: !ok,
      centreOffsetPx: 0, // lines are centred on the axis by construction; QA re-measures from the DOM
      baselineToSillPx: +(lastBase - sillY).toFixed(2), stageBox: { x: +box.left.toFixed(1), y: +box.top.toFixed(1), w: +box.width.toFixed(1), h: +box.height.toFixed(1) },
    });
    if (window.__limenia) window.__limenia.doorway = doorLog;
  }

  // ---------- plates that depend on data / layout ----------
  // one course per record row, in the order the rows are listed
  function setWall(verdicts) { verdictList = verdicts; relayoutSoon(); }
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
    relayoutSoon();
  }

  // ---------- render loop: gsap.ticker is the only clock ----------
  const deltas = [];
  let degrade = 0, lastDegrade = 0;
  const prevL = window.__limenia || {};
  const amb = [];
  function stepDown() {
    if (!field || degrade >= 3) return degrade;
    const A = field.ambient;
    degrade = A ? (degrade < 0.5 ? 0.5 : degrade < 0.75 ? 0.75 : Math.floor(degrade) + 1) : Math.floor(degrade) + 1;
    if (degrade === 0.5) A.scale = 0.75;
    else if (degrade === 0.75) A.scale = 0.5;
    else if (degrade === 1) field.noLens = true;
    else if (degrade === 2) field.noFloor = true;
    else { field.pitchPx *= 1.2; field.buildBase(); relayout(); }
    return degrade;
  }
  const ambStats = () => { const a = amb.slice().sort((x, y) => x - y); return a.length ? { avg: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3), p95: +a[Math.floor(a.length * 0.95)].toFixed(3), n: a.length } : null; };
  window.__limenia = { deltas, get degrade() { return degrade; }, get ambientMs() { return ambStats()?.avg ?? null; }, ambientStats: ambStats, degradeStep: stepDown, get ambient() { return field?.ambient ? { on: field.ambient.on, scale: field.ambient.scale, total: field.ambient.total, drawn: { ...field.ambient.count }, frags: field.ambient.frags.length } : null; }, get count() { return field?.count || 0; }, get lensCount() { return field?.lensCount || 0; }, fallback: !field, travel, stations, get field() { return field; }, get state() { return field?.state; }, renderer: '2d' };
  for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(prevL))) if (!(k in window.__limenia)) Object.defineProperty(window.__limenia, k, d);
  let blank = 0, fails = 0;
  const frame = (time, dt) => {
    try {
      update();
      scanTick(time, dt);
      field.render(dt);
      if (field.ambient?.on) { amb.push(field.ambientMs || 0); if (amb.length > 600) amb.shift(); }
      fails = 0;
      // watchdog: on the hero, after the intro, a frame with no dots means the canvas is not showing the gate
      if (api.current === 'hero' && S.intro >= 1) { blank = field.drawn > 0 ? 0 : blank + 1; live(blank < 20); }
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
      // adaptive degradation: p95 > 25 ms or mean < 54 fps over ~3 s → ambient ×0.75 (0.5), ambient ×0.5 (0.75), then lens fine layer (1),
      // floor (2), pitch +20% (3). Ambient is always shed before the gate loses quality.
      if (deltas.length >= 180 && time - lastDegrade > 5 && degrade < 3 && !reduced && !window.__qaHoldDegrade) { // QA can hold the chain to sample zones
        const recent = deltas.slice(-180).sort((a, b) => a - b);
        // 20–22 ms is callback jitter on an unmissed frame; a missed refresh reads 25 ms or more
        if (recent[Math.floor(recent.length * 0.95)] > 25 || recent.reduce((x, y) => x + y, 0) / recent.length > 18.5) {
          stepDown(); lastDegrade = time;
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
  // section heights change with language, log entries, FAQ answers and late fonts
  if (field && window.ResizeObserver) { const ro = new ResizeObserver(() => relayoutSoon()); sections.forEach((s) => ro.observe(s)); }
  setTimeout(relayout, 3000); // the hero copy has finished rising: measure it where it stands

  const api = {
    field, fallback, plates, stations, scan, current: 'hero', partRules: null, verdictRunning: false,
    setWall, setHalo, fitDoorway, buildH1, reduced, inkMask: [], doorLog,
    figToStage(el, u, v) { const b = el.getBoundingClientRect(); return figToPx(fitRect({ left: 0, top: 0, width: b.width, height: b.height }), u, v); },
    pitchAt(el) { return field ? field.pf * el.getBoundingClientRect().width / 2 : pitchPx; },
    blockScan(on) { scan.blocked = on; api.verdictRunning = on; },
  };
  try { fitDoorway(); } catch (err) { console.warn('[limenia] doorway:', err); }
  // font-load race: the canvas measure is only valid once the hero face is in. Refit when any face finishes loading
  // (CJK faces arrive after the first fit on a cold cache), coalesced to one fit per frame.
  if (document.fonts) {
    let raf = 0;
    const refit = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { try { fitDoorway(); } catch {} }); };
    document.fonts.addEventListener?.('loadingdone', refit);
  }
  // first frame now, not on the next ticker tick: the gate never depends on a later callback to appear
  if (field) frame(gsap.ticker.time, 0);
  return api;
}
