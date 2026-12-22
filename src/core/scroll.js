// Scroll layer (plan §2 + §4.1). Lenis smooths wheel/trackpad only; touch and keyboard stay native (syncTouch false,
// smoothKeyboard false). Lenis runs on gsap.ticker, the page's single clock, so the field, the scrubs and the scroll
// position advance in the same frame. Reduced motion: Lenis is never created and every jump is instant.
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { reduced as prefersReduced } from './ui.js';

const easeInOutQuart = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);
let lenis = null;
const info = { layer: 'native', reason: '', killed: false, scrollDeltas: [], lastGoTo: null };

export const getLenis = () => lenis;
export const navOffset = () => {
  const nav = document.getElementById('nav');
  return Math.round((nav ? nav.getBoundingClientRect().height : 64) + 16);
};

function heading(el) {
  const h = el.matches('h1,h2,h3,[tabindex="-1"]') ? el : el.querySelector('[tabindex="-1"], h2, h1, h3');
  if (h && !h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
  return h || el;
}

// goTo: the one path for every in-page jump (header, sheet, scroll cue, demo buttons, footer anchors).
export function goTo(target, { push = true, focus = true, immediate = false, onDone } = {}) {
  const el = typeof target === 'string' ? document.getElementById(target.replace(/^#/, '')) : target;
  if (!el) return false;
  // A section's own top padding already clears the nav: land with the section at the top, where its figure has settled.
  // The registry keeps the full offset because its tiles stand in that padding.
  const pad = el.querySelector('.wall-stage') ? 0 : parseFloat(getComputedStyle(el).paddingTop) || 0;
  const off = Math.max(0, navOffset() - pad);
  const done = () => {
    if (push && el.id) { try { history.pushState(null, '', '#' + el.id); } catch {} }
    if (focus) heading(el).focus({ preventScroll: true });
    onDone?.();
  };
  // read the target at call time: pin spacing (#questions) and late layout are already in the rect
  const y = Math.max(0, el.getBoundingClientRect().top + scrollY - off);
  const dist = Math.abs(y - scrollY);
  const duration = Math.min(1.4, Math.max(0.6, 0.35 + dist / 3000));
  info.lastGoTo = { id: el.id, from: Math.round(scrollY), to: Math.round(y), duration: +duration.toFixed(3), layer: info.layer };
  if (lenis && !immediate) {
    lenis.scrollTo(y, { duration, easing: easeInOutQuart, onComplete: done });
  } else {
    if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
    else window.scrollTo({ top: y, behavior: 'auto' });
    requestAnimationFrame(done);
  }
  return true;
}

// lock / unlock page scroll (mobile sheet). Lenis stop/start when present; native overflow otherwise.
export function lockScroll(on) {
  if (lenis) on ? lenis.stop() : lenis.start();
  else document.documentElement.style.overflow = on ? 'hidden' : '';
}

function killLenis(reason) {
  if (!lenis) return;
  lenis.destroy(); lenis = null;
  info.layer = 'native'; info.killed = true; info.reason = reason;
  ScrollTrigger.refresh();
  console.info('[limenia] scroll layer → native:', reason);
}

export function initScroll() {
  const reduced = prefersReduced();
  window.__limenia = window.__limenia || {};
  window.__limenia.scrollLayer = info;
  if (reduced) info.reason = 'reduced-motion';
  else {
    try {
      lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 0.9, smoothWheel: true, syncTouch: false, autoRaf: false, anchors: false,
        // nested scrollers keep their own native wheel: gate log, concierge, sheet, popovers, text fields
        prevent: (node) => !!node.matches?.('.log-list, .cg-panel, .cg-log, .sheet, .menu-pop, textarea, [data-lenis-prevent]') });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((t) => lenis?.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
      info.layer = 'lenis';
    } catch (e) { lenis = null; info.reason = 'lenis-init: ' + e.message; }
  }

  // frame time while the page is actually scrolling (fps gate §4.1) + kill switch
  let slow = 0;
  gsap.ticker.add((time, deltaMS) => {
    if (document.hidden) return;
    const moving = lenis ? !!lenis.isScrolling : Math.abs(scrollY - (info._y ?? scrollY)) > 0.5;
    info._y = scrollY;
    if (!moving) return;
    const d = info.scrollDeltas; d.push(deltaMS); if (d.length > 900) d.shift();
    // after the stage's own degrade chain is spent, p95 > 24 ms for ~3 s of scrolling → native scroll
    if (lenis && (window.__limenia.degrade ?? 0) >= 3 && d.length >= 60 && d.length % 30 === 0) {
      const r = d.slice(-60).sort((a, b) => a - b);
      slow = r[Math.floor(r.length * 0.95)] > 24 ? slow + 1 : 0;
      if (slow >= 6) killLenis('p95 > 24 ms for 3 s while scrolling');
    }
  });
  window.__limenia.fps = (arr = info.scrollDeltas) => {
    if (!arr.length) return null;
    const s = [...arr].sort((a, b) => a - b);
    const med = s[Math.floor(s.length / 2)];
    return { n: s.length, medianFps: +(1000 / med).toFixed(1), medianMs: +med.toFixed(2), p95ms: +s[Math.floor(s.length * 0.95)].toFixed(2) };
  };
  window.__limenia.goTo = goTo;
  window.__limenia.lockScroll = lockScroll;
  window.__limenia.scrollToY = (y) => (lenis ? lenis.scrollTo(y, { immediate: true, force: true }) : window.scrollTo({ top: y, behavior: 'auto' }));

  // anchor interception: /#id and #id links on the landing page go through goTo()
  if (location.pathname === '/' || location.pathname === '/index.html') {
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest('a[href^="/#"], a[href^="#"]');
      if (!a || a.hasAttribute('data-no-goto')) return;
      const id = a.getAttribute('href').split('#')[1];
      if (!id || !document.getElementById(id)) return;
      e.preventDefault();
      const delay = a.closest('#sheet') ? 120 : 0; // the sheet closes first; the scroll starts 120 ms into the close
      document.dispatchEvent(new CustomEvent('limenia:anchor', { detail: { id } }));
      if (delay) setTimeout(() => goTo(id), delay); else goTo(id);
    });
    addEventListener('popstate', () => { const id = location.hash.slice(1); if (id && document.getElementById(id)) goTo(id, { push: false }); });
  }
  return { lenis, info };
}

// landing with a hash (/#registry from another page): after fonts + refresh, jump instantly to the corrected offset
export function settleHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id) return;
  const el = document.getElementById(id);
  if (!el) return;
  goTo(el, { push: false, immediate: true });
}
