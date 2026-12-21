// Section choreography. ScrollTriggers are created strictly top to bottom.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { t } from './core/i18n.js';
import { getConfig } from './core/config.js';
import { $, $$, esc, glyph, short } from './core/ui.js';
import { readLog, attemptsToday, today } from './demo/hashchain.js';
import { CENTROID } from './gate/plates.js';
import { goTo } from './core/scroll.js';

const pad = (n) => String(n).padStart(2, '0');
function untilEpoch() { const now = new Date(); const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1); return Math.max(0, next - now.getTime()); }
const TARGETS = [
  { id: 'approveUnlimited', key: 't.approveUnlimited', part: 3 },
  { id: 'smuggle', key: 't.smuggle', part: 1 },
  { id: 'overCap', key: 't.overCap', part: 3 },
  { id: 'feeSplit', key: 't.feeSplit', part: 2 },
];
const todayTarget = () => TARGETS[Math.floor(Date.now() / 86400000) % TARGETS.length];

export function initSections(stage, demo) {
  let registry = [];
  // ---------- live strip: real local counts + real UTC countdown ----------
  const regEl = $('[data-stat="registry"]'), attEl = $('[data-stat="attempts"]'), epEl = $('[data-stat="epoch"]');
  let regShown = false;
  const showReg = () => { if (registry.length) { regEl.classList.remove('reading'); regEl.textContent = String(registry.length); regShown = true; } };
  const tick = () => {
    const ms = untilEpoch();
    epEl.textContent = `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}`;
    const ring = $('[data-ring-count]'); if (ring) ring.textContent = `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}`;
  };
  tick(); gsap.ticker.add(() => { if (Math.floor(performance.now() / 250) !== tick.last) { tick.last = Math.floor(performance.now() / 250); tick(); } });
  const setAttempts = () => { attEl.textContent = String(attemptsToday()); renderLedger(); renderWall(); };

  // scan lettering is slaved to the scan clock: "Reading the registry…" word by word at 85 ms, then the number
  if (stage.field && !stage.reduced) {
    stage.scan.onLetter = (time, travel) => {
      if (regShown || stage.scan.n !== 1) return;
      // the full phrase only where it fits the cell; narrow cells letter the short form (no truncation)
      if (!regEl.dataset.phrase) { regEl.classList.add('reading'); regEl.textContent = t('strip.reading'); regEl.dataset.phrase = regEl.scrollWidth > regEl.clientWidth + 1 ? 'check.reading' : 'strip.reading'; }
      const words = t(regEl.dataset.phrase).split(/(\s+)/).filter((w) => w.trim());
      const n = travel > 0 ? Math.min(words.length, Math.floor((time - 1.26) / 0.085) + 1) : 0;
      const txt = words.slice(0, n).join(' ');
      if (regEl.textContent !== txt) regEl.textContent = txt || '·';
    };
    stage.scan.onDone = () => showReg();
  }
  fetch('/api/registry').then((r) => r.json()).then((d) => {
    registry = d.records || [];
    if (!stage.field || stage.reduced) showReg();
    renderWall();
  }).catch(() => { $('[data-wall-list]').innerHTML = `<li class="wall-row">${esc(t('wall.error'))}</li>`; });

  // ---------- wall ----------
  function renderWall() {
    const list = $('[data-wall-list]'); if (!list) return;
    const mine = readLog().filter((e) => !e.owner).slice(-3).reverse().map((e) => ({ yours: true, address: e.hash.slice(0, 40), rule: e.results.find((r) => r.result === e.verdict)?.rule || '', verdict: e.verdict, label: 'SIM-TESTED', ts: e.ts, i: e.i }));
    const rows = [...mine, ...registry].slice(0, 8);
    if (!rows.length) return;
    list.innerHTML = rows.map((r) => `<li class="wall-row fl${r.yours ? ' yours' : ''}" data-row>
      <span class="addr" title="${esc(r.yours ? '#' + r.i : r.address)}">${r.yours ? esc(t('wall.yours')) + ' #' + String(r.i).padStart(4, '0') : esc(short(r.address))}</span>
      <span class="rule">${esc(r.rule)}</span>
      <span class="vw"><svg class="vg" viewBox="0 0 14 14" aria-hidden="true"></svg><span>${esc(t('verdict.' + r.verdict))}</span></span>
      <span class="lab"><span class="chip ${r.label === 'PLANNED' ? 'planned' : 'sim'}">${esc(t(r.label === 'PLANNED' ? 'label.planned' : 'label.sim'))}</span> <span class="src">${esc(r.yours ? t('tag.browser') : t('tag.seeded'))}</span></span>
      <span class="dep mono">${esc(t('no'))}</span>
      <span class="time">${esc(r.ts.slice(5, 10))} ${esc(r.ts.slice(11, 16))}Z</span>
      ${r.yours ? `<a class="ev" href="/app#log">${esc(t('log.title'))}</a>` : `<a class="ev" href="/c/${r.chain}/${esc(r.address)}">${esc(t('wall.evidence'))}<span class="dot-arrow" aria-hidden="true"><i></i><i></i><i></i></span></a>`}
    </li>`).join('');
    $$('[data-row]', list).forEach((li, i) => glyph($('.vg', li), rows[i].verdict));
    stage.setWall([...readLog().filter((e) => !e.owner).map((e) => e.verdict), ...registry.map((r) => r.verdict)].slice(-48));
    batchRows();
  }
  let wallBatch = null, rowsAnim = false;
  function batchRows() {
    wallBatch?.forEach((st) => st.kill());
    wallBatch = null;
    if (!rowsAnim) return;
    wallBatch = ScrollTrigger.batch('[data-wall-list] .wall-row', {
      interval: 0.1, batchMax: 4, start: 'top 92%', once: true,
      onEnter: (b) => gsap.fromTo(b, { y: 18, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.08, duration: 0.5, overwrite: true }),
    });
  }

  // ---------- attack of the day ----------
  const target = todayTarget();
  const tgEl = $('[data-attack-target]');
  const renderTarget = () => { tgEl.textContent = t(target.key); };
  function renderLedger() {
    const c = $('[data-attack-count]'); if (c) c.textContent = String(attemptsToday());
    const l = $('[data-attack-ledger]'); if (!l) return;
    const mine = readLog().filter((e) => e.ts.slice(0, 10) === today() && !e.owner).slice(-5).reverse();
    l.innerHTML = mine.length ? mine.map((e) => `<li><svg class="vg" viewBox="0 0 14 14" aria-hidden="true"></svg><span>${esc(t('verdict.' + e.verdict))}</span><span>#${String(e.i).padStart(4, '0')} ${esc(e.hash.slice(0, 10))}…</span></li>`).join('') : `<li>${esc(t('attack.none'))}</li>`;
    $$('li', l).forEach((li, i) => mine[i] && glyph($('.vg', li), mine[i].verdict));
  }
  function renderBounty() {
    const b = getConfig().bounty || {};
    const el = $('[data-bounty]');
    el.innerHTML = b.funded && b.rulesUrl
      ? `${esc(t('attack.bountyOpen', { m: b.multiplier || 2 }))} <a href="${esc(b.rulesUrl)}" target="_blank" rel="noopener noreferrer">${esc(t('attack.rules'))}</a> <span class="mono">${esc(short(b.wallet || ''))}</span>`
      : esc(t('attack.bountyClosed'));
  }
  $('[data-attack-try]')?.addEventListener('click', () => demo.preload?.(target.id));
  // ring: one dot per hour left in the epoch
  const ringSvg = $('[data-ring] svg');
  ringSvg.innerHTML = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2 - Math.PI / 2; return `<circle cx="${(Math.cos(a) * 52).toFixed(2)}" cy="${(Math.sin(a) * 52).toFixed(2)}" r="2.6"/>`; }).join('');
  const ringDots = $$('circle', ringSvg);
  const hoursLeft = () => Math.ceil(untilEpoch() / 3600000);
  function placeReticle() {
    const el = $('[data-reticle]'), st = stage.stations[4].el; if (!el || !st) return;
    const c = CENTROID[target.part];
    const half = target.part === 2 ? [0.64, 0.12] : [0.18, 0.7];
    const [x0, y0] = stage.figToStage(st, c[0] - half[0], c[1] + half[1]);
    const [x1, y1] = stage.figToStage(st, c[0] + half[0], c[1] - half[1]);
    Object.assign(el.style, { left: x0 + 'px', top: y0 + 'px', width: x1 - x0 + 'px', height: y1 - y0 + 'px' });
  }

  const renderAll = () => { renderTarget(); renderLedger(); renderBounty(); renderWall(); };
  renderAll(); placeReticle(); setAttempts();
  window.addEventListener('limenia:log', setAttempts);
  window.addEventListener('limenia:lang', () => { renderAll(); stage.fitDoorway(); splitH1(); if (regShown) showReg(); requestAnimationFrame(() => { stage.setHalo(); ScrollTrigger.refresh(); }); });
  addEventListener('resize', placeReticle);

  // ---------- H1 split for the load stagger ----------
  function splitH1() {
    const h1 = $('#hero-h1'); if (!h1) return;
    const txt = h1.textContent;
    const parts = /\s/.test(txt.trim()) ? txt.trim().split(/\s+/) : [txt];
    h1.innerHTML = parts.map((w) => `<span class="ln" style="display:inline-block">${esc(w)}</span>`).join(' ');
    h1.setAttribute('aria-label', txt);
    $$('.ln', h1).forEach((s) => s.setAttribute('aria-hidden', 'true'));
  }
  splitH1(); stage.fitDoorway();

  // ---------- scroll cue: click / Enter goes to the first section below the hero ----------
  $('[data-cue]')?.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    goTo('gate');
  });

  // ---------- choreography ----------
  const mm = gsap.matchMedia();
  mm.add({ desktop: '(min-width: 901px)', mobile: '(max-width: 900px)', reduce: '(prefers-reduced-motion: reduce)' }, (ctx) => {
    const { desktop, reduce } = ctx.conditions;
    const S = stage.field?.state;

    // M1 hero load (no scroll): dots by tone dark→light bottom→top, then copy, then CA slot, first scan at 2.0 s
    if (!reduce) {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      if (S) { S.intro = 0; tl.to(S, { intro: 1, duration: 1.1, ease: 'power2.out' }, 0); }
      tl.from('.hero-copy .micro', { autoAlpha: 0, y: 8, duration: 0.6 }, 0.6)
        .from('#hero-h1 .ln', { y: 14, autoAlpha: 0, stagger: 0.08, duration: 0.7 }, 0.75)
        .from(['.hero-copy .sub', '.hero-ctas'], { autoAlpha: 0, y: 10, stagger: 0.08, duration: 0.6 }, 1.0)
        .from('.strip .cell', { autoAlpha: 0, y: 8, stagger: 0.06, duration: 0.5 }, 1.2)
        .from('.hero .ca-slot', { autoAlpha: 0, duration: 0.5 }, 1.4)
        .from('[data-cue]', { autoAlpha: 0, duration: 0.8, ease: 'power1.out' }, 1.6);
      const n = attemptsToday();
      if (n > 0) { const o = { v: 0 }; tl.to(o, { v: n, duration: 0.8, ease: 'power1.out', onUpdate: () => (attEl.textContent = String(Math.round(o.v))) }, 1.2); }
      if (stage.scan) stage.scan.next = 2.0;
    }

    // M2 hero → slice: the gate glides from centre to the right column, floor narrows; hero copy fades by 35%
    ScrollTrigger.create({ trigger: '#gate', start: 'top bottom', end: 'top 20%', scrub: reduce ? false : 0.5, onUpdate: (s) => stage.setTransition(0, s.progress) });
    if (!reduce) gsap.to('.hero-copy', { autoAlpha: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: '35% top', scrub: 0.3 } });

    // M2b scroll cue. Loop (gsap-timeline): a bright pulse runs down the dot column while the sill dots answer;
    // the label breathes. First scroll (ScrollTrigger, scrubbed): the column scatters into the field and fades.
    const cue = $('[data-cue]');
    if (cue && !reduce) {
      const dots = $$('.cue-col i', cue), label = $('.cue-label', cue);
      const base = dots.map((d) => parseFloat(getComputedStyle(d).opacity));
      const sill = S || { sill: 0 };
      const loop = gsap.timeline({ repeat: -1, delay: 2.4, repeatDelay: 0.9 });
      loop.to(sill, { sill: 1, duration: 0.55, ease: 'sine.out' }, 0)
        .to(sill, { sill: 0, duration: 1.4, ease: 'sine.inOut' }, 0.55)
        .to(dots, { scale: 1.7, opacity: 1, duration: 0.42, ease: 'sine.out', stagger: 0.17 }, 0.25)
        .to(dots, { scale: 1, opacity: (i) => base[i], duration: 0.8, ease: 'sine.in', stagger: 0.17 }, 0.67);
      const breathe = gsap.fromTo(label, { opacity: 0.62 }, { opacity: 1, duration: 2.6, ease: 'sine.inOut', repeat: -1, yoyo: true });
      gsap.timeline({
        scrollTrigger: {
          trigger: '.hero', start: 'top top', end: '+=180', scrub: 0.4,
          onUpdate: (st) => { const on = st.progress < 0.98; if (on && loop.paused()) { loop.resume(); breathe.resume(); } else if (!on && !loop.paused()) { loop.pause(); breathe.pause(); sill.sill = 0; } },
        },
      })
        .to(dots, { x: (i) => (i % 2 ? 1 : -1) * (3 + i * 2.2), y: (i) => 6 + i * 5, ease: 'power1.in', stagger: 0.04, duration: 0.6 }, 0)
        .to(label, { y: -6, ease: 'power1.in', duration: 0.5 }, 0)
        .to(cue, { autoAlpha: 0, ease: 'power1.in', duration: 0.55 }, 0.15);
    }

    // M3 slice: check rows enter; verdicts themselves are engine-driven
    if (!reduce) gsap.from('[data-check]', { y: 10, autoAlpha: 0, stagger: 0.07, duration: 0.5, scrollTrigger: { trigger: '[data-checks]', start: 'top 85%', toggleActions: 'play none none reverse' } });

    // M4 two questions: desktop pin 60vh + split; mobile no pin
    ScrollTrigger.create({ trigger: '#questions', start: 'top bottom', end: 'top 25%', scrub: reduce ? false : 0.5, onUpdate: (s) => stage.setTransition(1, s.progress) });
    const q = stage.stations[2];
    if (desktop && !reduce) {
      const qt = gsap.timeline({ scrollTrigger: { trigger: '#questions', start: 'top top', end: '+=45%', pin: true, scrub: 0.6 } });
      qt.to(q, { split: 0.26, duration: 1, ease: 'power2.inOut' })
        .from('[data-qcol]', { autoAlpha: 0, y: 24, stagger: 0.25, duration: 0.8 }, 0.35)
        .from('[data-qcol] .rules li', { autoAlpha: 0, x: (i, el) => (el.closest('.left') ? -16 : 16), stagger: 0.05, duration: 0.4 }, 0.6)
        .from('[data-q-end]', { autoAlpha: 0, y: 12, duration: 0.5 }, 1.2);
    } else {
      q.split = 0;
      if (!reduce) gsap.from('[data-qcol]', { autoAlpha: 0, y: 20, stagger: 0.15, duration: 0.6, scrollTrigger: { trigger: '#questions', start: 'top 70%', toggleActions: 'play none none reverse' } });
    }

    // M5 wall: plate morph gate → wall top→bottom; rows rise in batches
    ScrollTrigger.create({ trigger: '#registry', start: 'top bottom', end: 'top 30%', scrub: reduce ? false : 0.5, onUpdate: (s) => stage.setTransition(2, s.progress) });
    rowsAnim = !reduce;
    batchRows();

    // M7 attack: 24-dot ring lights clockwise, reticle tightens 1.15 → 1
    ScrollTrigger.create({ trigger: '#attack', start: 'top bottom', end: 'top 30%', scrub: reduce ? false : 0.5, onUpdate: (s) => stage.setTransition(3, s.progress) });
    const lit = hoursLeft();
    const lightRing = () => { ringDots.forEach((d, i) => d.classList.toggle('on', i < lit)); };
    if (!reduce) {
      gsap.timeline({ scrollTrigger: { trigger: '#attack', start: 'top 65%', toggleActions: 'play none none reverse' } })
        .fromTo('[data-reticle]', { scale: 1.15, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.8, ease: 'expo.out' }, 0)
        .add(() => ringDots.forEach((d) => d.classList.remove('on')), 0)
        .add(() => ringDots.forEach((d, i) => i < lit && gsap.delayedCall(i * 0.03, () => d.classList.add('on'))), 0.1);
    } else lightRing();
    lightRing();

    // M8 python: field condenses around the measured file cards (halo 0 → 0.75); intent dot loops on the path
    ScrollTrigger.create({ trigger: '#python', start: 'top bottom', end: 'top 30%', scrub: reduce ? false : 0.5, onEnter: () => stage.setHalo(), onUpdate: (s) => stage.setTransition(4, s.progress) });
    const py = stage.stations[5];
    if (!reduce) gsap.fromTo(py, { gain: 0 }, { gain: 1, ease: 'none', scrollTrigger: { trigger: '#python', start: 'top 80%', end: 'top 20%', scrub: 0.4 } });
    else py.gain = 1;
    const dot = $('[data-path-dot]');
    let loop;
    if (dot && !reduce && innerWidth > 600) {
      loop = gsap.timeline({ repeat: -1, paused: true })
        .fromTo(dot, { x: 0, autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 })
        .to(dot, { x: () => dot.parentElement.offsetWidth / 2 + 8 - 5, duration: 0.9, ease: 'power1.in' })
        .to(dot, { scale: 1.4, duration: 0.2, yoyo: true, repeat: 1 }, '+=0.05')
        .to(dot, { x: () => dot.parentElement.offsetWidth + 16 - 10, duration: 0.8, ease: 'power1.out' })
        .to(dot, { autoAlpha: 0, duration: 0.25 });
      ScrollTrigger.create({ trigger: '.files', start: 'top bottom', end: 'bottom top', onToggle: (s) => (s.isActive ? loop.play() : loop.pause()) });
    }

    // M9 footer: the last 60vh collapse everything into the sill line
    ScrollTrigger.create({ start: () => ScrollTrigger.maxScroll(window) - innerHeight * 0.6, end: () => ScrollTrigger.maxScroll(window), scrub: reduce ? false : 0.3, onUpdate: (s) => stage.setTransition(5, s.progress), onRefresh: (s) => stage.setTransition(5, s.progress) });

    return () => { loop?.kill(); q.split = 0; };
  });

  document.fonts?.ready.then(() => { stage.fitDoorway(); ScrollTrigger.refresh(); stage.setHalo(); });
  return { renderWall };
}
