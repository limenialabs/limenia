// Section choreography (KONSEP §5, M1–M9). ScrollTriggers are created strictly top to bottom.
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
  let regShown = false, regCount = null;
  const showReg = () => { if (regCount != null) { regEl.classList.remove('reading'); regEl.textContent = String(regCount); regShown = true; } };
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
    registry = d.records || []; regCount = Number(d.count) || 0;
    if (!stage.field || stage.reduced) showReg();
    renderWall();
  }).catch(() => { $('[data-wall-list]').innerHTML = `<li class="wall-row">${esc(t('wall.error'))}</li>`; });

  // ---------- wall ----------
  function renderWall() {
    const list = $('[data-wall-list]'); if (!list) return;
    const mine = readLog().filter((e) => !e.owner).slice(-3).reverse().map((e) => ({ yours: true, address: e.hash.slice(0, 40), rule: e.results.find((r) => r.result === e.verdict)?.rule || '', verdict: e.verdict, label: 'SIM-TESTED', ts: e.ts, i: e.i }));
    const rows = [...mine, ...registry].slice(0, 8);
    if (!rows.length) { list.innerHTML = `<li class="wall-row empty"><span>${esc(t('wall.empty'))}</span> <a class="ev" href="/verify">${esc(t('verify.check'))}</a></li>`; return; }
    list.innerHTML = rows.map((r) => `<li class="wall-row fl${r.yours ? ' yours' : ''}" data-row>
      <span class="addr" title="${esc(r.yours ? '#' + r.i : r.address)}">${r.yours ? esc(t('wall.yours')) + ' #' + String(r.i).padStart(4, '0') : esc(short(r.address))}</span>
      <span class="rule">${esc(r.rule)}</span>
      <span class="vw"><svg class="vg" viewBox="0 0 14 14" aria-hidden="true"></svg><span>${esc(t('verdict.' + r.verdict))}</span></span>
      <span class="lab"><span class="chip ${r.yours ? 'sim' : 'live'}">${esc(t(r.yours ? 'label.sim' : 'label.live'))}</span> <span class="src">${esc(r.yours ? t('tag.browser') : t('wall.server'))}</span></span>
      <span class="dep mono">${r.yours ? esc(t('no')) : esc(t('yes')) + ' #' + esc(String(r.block))}</span>
      <span class="time">${esc((r.ts || r.readAt || '').slice(5, 10))} ${esc((r.ts || r.readAt || '').slice(11, 16))}Z</span>
      ${r.yours ? `<a class="ev" href="/app#log">${esc(t('log.title'))}</a>` : `<a class="ev" href="/c/${r.chain}/${esc(r.address)}">${esc(t('wall.evidence'))}<span class="dot-arrow" aria-hidden="true"><i></i><i></i><i></i></span></a>`}
    </li>`).join('');
    $$('[data-row]', list).forEach((li, i) => glyph($('.vg', li), rows[i].verdict));
    const all = [...readLog().filter((e) => !e.owner), ...registry];
    for (const v of ['pass', 'hold', 'stop']) { const el = $(`[data-tally="${v}"]`); if (el) el.textContent = String(all.filter((r) => r.verdict === v).length); }
    stage.setWall(rows.map((r) => r.verdict));
    batchRows();
  }
  let wallBatch = null, rowsAnim = false;
  function batchRows() {
    wallBatch?.forEach((st) => st.kill());
    wallBatch = null;
    if (!rowsAnim) return;
    wallBatch = ScrollTrigger.batch('[data-wall-list] .wall-row', {
      interval: 0.1, batchMax: 4, start: 'top 92%', once: true,
      // row active reveal: no y movement, other rows never shift; the DOM row follows the lit plate by 120 ms
      onEnter: (b) => gsap.fromTo(b, { autoAlpha: 0 }, { autoAlpha: 1, delay: 0.12, stagger: 0.08, duration: 0.4, ease: 'power1.out', overwrite: true }),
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
  // bounty: only the live pool balance of the shared studio rail, never a number typed in (D7)
  let rails = null;
  function renderBounty() {
    const el = $('[data-bounty]'); if (!el) return;
    if (!rails) { el.textContent = t('ct.reading'); return; }
    el.innerHTML = rails.ok ? `${esc(t('attack.pool', { eth: rails.pool.balanceEth, block: rails.block }))} <a href="#contracts">${esc(t('attack.poolLink'))}</a>` : esc(t('attack.poolDown'));
  }
  // contracts section: both rails, code + balance + block from /api/mainnet/rails; LIVE MAINNET only when proven
  function renderRails() {
    const status = $('[data-ct-status]'); if (!status) return;
    status.removeAttribute('data-i18n');
    if (!rails) { status.textContent = t('ct.reading'); return; }
    if (!rails.ok) status.textContent = t('ct.down') + (rails.lastGood ? ' ' + t('ct.readAt', { block: rails.lastGood.block, time: rails.lastGood.readAt.slice(11, 16) }) : '');
    else status.textContent = t('ct.readAt', { block: rails.block, time: rails.readAt.slice(11, 16) });
    for (const r of rails.rails || []) {
      const li = $(`[data-rail="${r.key}"]`); if (!li) continue;
      const live = rails.ok && r.label === 'LIVE MAINNET';
      const lab = $('[data-ct-label]', li); lab.className = 'chip ' + (live ? 'live' : ''); lab.textContent = live ? t('label.mainnet') : rails.ok ? r.label : '·';
      $('[data-ct-bal]', li).textContent = live ? `${r.balanceEth} ETH` : '·';
      $('[data-ct-code]', li).textContent = live ? t('ct.bytes', { n: r.codeBytes }) : '·';
      const fwd = $('[data-ct-fwd]', li);
      if (fwd) { fwd.hidden = !(live && r.reads?.forwardsToSliceClaim); fwd.textContent = t('ct.forwards'); }
    }
  }
  $$('[data-ct-copy]').forEach((b) => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.ctCopy); } catch {} const s = $('span', b); s.textContent = t('ca.copied'); setTimeout(() => (s.textContent = t('ct.copy')), 1400); }));
  const loadRails = () => fetch('/api/mainnet/rails').then((r) => r.json()).then((d) => { rails = d; }).catch(() => { rails = { ok: false }; }).finally(() => { renderBounty(); renderRails(); });
  loadRails(); setInterval(() => { if (!document.hidden) loadRails(); }, 60000);
  // python: the download command uses this site's own origin
  const cmd = $('[data-py-cmd]'); if (cmd) cmd.textContent = `$ curl -O ${location.origin}/sdk/limenia.py`;
  $('[data-py-copy]')?.addEventListener('click', async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(cmd.textContent.replace(/^\$ /, '')); } catch {} const s = $('span', b); s.textContent = t('ca.copied'); setTimeout(() => (s.textContent = t('py.copy')), 1400); });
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

  const renderAll = () => { renderTarget(); renderLedger(); renderBounty(); renderRails(); renderWall(); };
  renderAll(); placeReticle(); setAttempts();
  window.addEventListener('limenia:log', setAttempts);
  let langRefresh = 0;
  window.addEventListener('limenia:lang', () => { renderAll(); stage.fitDoorway(); splitH1(); if (regShown) showReg(); clearTimeout(langRefresh); langRefresh = setTimeout(() => requestAnimationFrame(() => { stage.setHalo(); ScrollTrigger.refresh();
    const an = window.__limenia?.langAnchor; // keep the reader on the same section after pin spacing changes
    if (an && an.el.isConnected) { const d = an.el.getBoundingClientRect().top - an.top; if (Math.abs(d) > 0.5) window.__limenia.scrollToY?.(scrollY + d); window.__limenia.langAnchor = null; } }), 300); }); // refresh after the 260 ms fade-in, never mid-animation
  addEventListener('resize', placeReticle);

  // ---------- H1 lines come from hero.h1.lines (stage.buildH1); fit runs after every rebuild ----------
  const splitH1 = () => stage.buildH1?.();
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
        // line mask rise (plan §1): each line rises inside its own clip box; the clip is removed once it lands
        .set('#hero-h1 .ln', { clipPath: 'inset(-0.32em -0.6em -0.22em -0.6em)' }, 0)
        .from('#hero-h1 .lt', { yPercent: 135, duration: 0.9, ease: 'expo.out', stagger: 0.12 }, 0.75)
        .set('#hero-h1 .ln', { clearProps: 'clipPath' }, 0.75 + 0.9 + 0.12 * 2)
        .from(['.hero-copy .sub', '.hero-ctas'], { autoAlpha: 0, y: 10, stagger: 0.08, duration: 0.6 }, 1.0)
        .from('.strip .cell', { autoAlpha: 0, y: 8, stagger: 0.06, duration: 0.5 }, 1.2)
        .from('.hero .ca-slot', { autoAlpha: 0, duration: 0.5 }, 1.4)
        .from('[data-cue]', { autoAlpha: 0, duration: 0.8, ease: 'power1.out' }, 1.6);
      const n = attemptsToday();
      if (n > 0) { const o = { v: 0 }; tl.to(o, { v: n, duration: 0.8, ease: 'power1.out', onUpdate: () => (attEl.textContent = String(Math.round(o.v))) }, 1.2); }
      if (stage.scan) stage.scan.next = 2.0;
    }

    // The figure needs no triggers: the stage moves it from scrollY alone (stage.js). Reveals below are scrubbed
    // on the element that moves, from its entry at the viewport bottom, so nothing plays ahead of or without the scroll.
    const enter = (trigger, start = 'top 94%', end = 'top 66%') => ({ trigger, start, end, scrub: 0.2 });

    // M2 hero copy fades only as it nears the top edge
    if (!reduce) gsap.to('.hero-copy', { autoAlpha: 0, ease: 'none', scrollTrigger: { trigger: '.hero-copy', start: 'top 20%', end: 'bottom top', scrub: 0.2 } });

    // M2b scroll cue. Loop (gsap-timeline): a bright pulse runs down the dot column while the sill dots answer;
    // the label breathes. On scroll it stays in place and fades over 70 % of a viewport.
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
          trigger: '.hero', start: 'top top-=10%', end: '+=70%', scrub: 0.4,
          onUpdate: (st) => { const on = st.progress < 0.98; if (on && loop.paused()) { loop.resume(); breathe.resume(); } else if (!on && !loop.paused()) { loop.pause(); breathe.pause(); sill.sill = 0; } },
        },
      })
        .to(cue, { autoAlpha: 0, ease: 'none', duration: 1 }, 0);
    }

    // M3 slice: check rows enter; verdicts themselves are engine-driven
    // (plan §4.3, project-scan-ui) a 1 px edge draws left→right, each row clips in 60 ms behind it
    const checks = $('[data-checks]');
    if (checks && !reduce) {
      const rule = checks.querySelector('.scan-rule') || checks.insertAdjacentElement('afterbegin', Object.assign(document.createElement('i'), { className: 'scan-rule', ariaHidden: 'true' }));
      gsap.timeline({ scrollTrigger: enter(checks) })
        .fromTo(rule, { scaleX: 0, autoAlpha: 1 }, { scaleX: 1, duration: 0.45, ease: 'power2.inOut' }, 0)
        .fromTo('[data-check]', { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.45, ease: 'power2.inOut', stagger: 0.07 }, 0.06)
        .to(rule, { autoAlpha: 0.35, duration: 0.4 }, '>-0.1');
    }

    // M4 two questions: desktop pin 110vh (hold, slow split, hold); mobile no pin, figure stays whole
    const q = stage.stations[2];
    if (window.__limenia) Object.defineProperty(window.__limenia, 'qSplit', { get: () => q.split, configurable: true });
    q.split = 0;
    if (!reduce) {
      // the two questions take their sides from x ±48 px while the section scrolls in (plan §4.3), complete before the pin
      $$('[data-qcol]').forEach((col) => {
        const dir = desktop ? (col.classList.contains('left') ? -1 : 1) : 0;
        gsap.timeline({ scrollTrigger: enter(col, 'top 96%', desktop ? 'top 70%' : 'top 66%') })
          .fromTo(col, { autoAlpha: 0, x: 48 * dir, y: desktop ? 0 : 20 }, { autoAlpha: 1, x: 0, y: 0, duration: 0.8, ease: 'power2.out' }, 0)
          .fromTo(col.querySelectorAll('.rules li'), { autoAlpha: 0, x: 16 * dir }, { autoAlpha: 1, x: 0, stagger: 0.05, duration: 0.4 }, 0.2);
      });
      // pinned beat, in viewport heights: 20 % whole and still, 80 % parting in place (split 0 → 0.18), 10 % still
      if (desktop) gsap.timeline({ scrollTrigger: { trigger: '#questions', start: 'top top', end: '+=110%', pin: true, scrub: 0.3 } })
        .fromTo(q, { split: 0 }, { split: 0.18, ease: 'sine.inOut', duration: 0.8 }, 0.2)
        .to({}, { duration: 0.1 });
      gsap.fromTo('[data-q-end]', { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, ease: 'none', scrollTrigger: { ...enter('[data-q-end]', 'top 99%', 'top 80%'), ...(desktop ? { pinnedContainer: '#questions' } : {}) } });
    }

    // M5 wall: rows rise in batches
    rowsAnim = !reduce;
    batchRows();

    // M7 attack: gate, reticle and ring stand composed; the ring's hours light clockwise over 65 % of a viewport
    const lit = hoursLeft();
    const lightRing = (p = 1) => ringDots.forEach((d, i) => d.classList.toggle('on', i < Math.round(lit * p)));
    lightRing(reduce ? 1 : 0);
    if (!reduce) {
      ScrollTrigger.create({ trigger: '[data-ring]', start: 'top 75%', end: 'top 10%', onUpdate: (s) => lightRing(s.progress), onRefresh: (s) => lightRing(s.progress) });
    }
    const atText = $('.attack-text');
    if (atText && !reduce) {
      const ar = atText.querySelector('.anchor-rule') || atText.insertAdjacentElement('afterbegin', Object.assign(document.createElement('i'), { className: 'anchor-rule', ariaHidden: 'true' }));
      gsap.timeline({ scrollTrigger: enter(atText) })
        .fromTo(ar, { scaleY: 0 }, { scaleY: 1, duration: 0.5, ease: 'power2.inOut' }, 0)
        .fromTo(['#attack .kicker', '#attack-h2'], { clipPath: 'inset(-0.2em 100% -0.3em 0)' }, { clipPath: 'inset(-0.2em 0% -0.3em 0)', duration: 0.6, ease: 'power3.out', stagger: 0.08 }, 0.1);
    }

    // M8 python: halo, threshold and cards are one figure, composed from the start; only the path dot moves
    // limits: numbers tick 00 → 0n in mono, items fade only; the rail's 1 px rule fills as the list scrolls
    const lims = $$('.limit-list li');
    if (lims.length) {
      const idx = $('[data-lim-index]'), fill = $('[data-lim-fill]'), tot = String(lims.length).padStart(2, '0');
      if (!reduce) {
        lims.forEach((li, i) => {
          const o = { n: 0 };
          gsap.timeline({ scrollTrigger: enter(li, 'top 98%', 'top 80%') })
            .fromTo(li, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4, ease: 'none' }, 0)
            .to(o, { n: i + 1, duration: 0.4, ease: 'none', onUpdate: () => li.setAttribute('data-n', String(Math.round(o.n)).padStart(2, '0')) }, 0);
        });
        if (fill) gsap.fromTo(fill, { scaleY: 0 }, { scaleY: 1, ease: 'none', scrollTrigger: { trigger: '.limit-list', start: 'top 60%', end: 'bottom 40%', scrub: 0.3,
          onUpdate: (st) => { if (idx) idx.textContent = String(Math.min(lims.length, 1 + Math.floor(st.progress * lims.length))).padStart(2, '0') + ' / ' + tot; } } });
      } else if (idx) idx.textContent = tot + ' / ' + tot;
    }
    // parallax depth (desktop only, off under reduce): section kickers drift ≤ 24 px over their section; DOM at 1×
    if (desktop && !reduce) {
      $$('.sec .kicker').forEach((k) => gsap.fromTo(k, { y: 12 }, { y: -12, ease: 'none', scrollTrigger: { trigger: k.closest('.sec'), start: 'top bottom', end: 'bottom top', scrub: 0.3 } }));
    }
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


    return () => { loop?.kill(); q.split = 0; };
  });

  document.fonts?.ready.then(() => { stage.fitDoorway(); ScrollTrigger.refresh(); stage.setHalo(); });
  return { renderWall };
}
