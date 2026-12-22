import { getConfig } from './config.js';
import { t } from './i18n.js';
import { gsap } from 'gsap';
import { $, $$, esc, reduced } from './ui.js';
// scroll lock goes through the landing's scroll layer when present (lenis.stop/start), native overflow otherwise
const lockScroll = (on) => (window.__limenia?.lockScroll ? window.__limenia.lockScroll(on) : (document.documentElement.style.overflow = on ? 'hidden' : ''));

const ICONS = {
  x: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z"/></svg>',
  github: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1.5a10.5 10.5 0 00-3.3 20.5c.5.1.7-.2.7-.5v-1.8c-2.9.6-3.5-1.4-3.5-1.4-.5-1.2-1.2-1.5-1.2-1.5-.9-.7.1-.6.1-.6 1 .1 1.6 1.1 1.6 1.1.9 1.6 2.5 1.1 3.1.8.1-.7.4-1.1.7-1.4-2.3-.3-4.8-1.2-4.8-5.2 0-1.1.4-2.1 1.1-2.8-.1-.3-.5-1.4.1-2.8 0 0 .9-.3 2.9 1.1a10 10 0 015.3 0c2-1.4 2.9-1.1 2.9-1.1.6 1.4.2 2.5.1 2.8.7.8 1.1 1.7 1.1 2.8 0 4-2.5 4.9-4.8 5.2.4.3.7 1 .7 1.9v2.9c0 .3.2.6.7.5A10.5 10.5 0 0012 1.5z"/></svg>',
  telegram: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.5 3.6L2.9 10.8c-1.1.4-1.1 1.1-.2 1.4l4.8 1.5 1.8 5.6c.2.6.4.8.8.8.4 0 .6-.2.9-.5l2.3-2.2 4.7 3.5c.9.5 1.5.2 1.7-.8l3.1-14.7c.3-1.3-.5-1.9-1.3-1.5zM9.3 13.6l9-5.7c.4-.3.8-.1.5.2l-7.6 6.9-.3 3.2-1.6-4.6z"/></svg>',
};

function socialHtml(k, url) {
  const label = esc(t('social.' + k));
  return url
    ? `<a class="icon-btn social" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${label}">${ICONS[k]}</a>`
    : `<a class="icon-btn social" role="link" aria-disabled="true" tabindex="0" aria-label="${label}, ${esc(t('social.revealed'))}">${ICONS[k]}<span class="tip">${esc(t('social.revealed'))}</span></a>`;
}

export function renderSocials() {
  const s = getConfig().socials || {};
  $$('.nav-right [data-social]').forEach((a) => {
    const url = s[a.dataset.social];
    if (url) { a.href = url; a.removeAttribute('aria-disabled'); a.removeAttribute('role'); a.target = '_blank'; a.rel = 'noopener noreferrer'; a.querySelector('.tip')?.remove(); }
  });
  const sheet = $('[data-sheet-socials]');
  if (sheet) sheet.innerHTML = ['x', 'github'].map((k) => socialHtml(k, s[k])).join('');
  const foot = $('[data-footer-socials]');
  if (foot) foot.innerHTML = ['x', 'github', 'telegram'].map((k) => socialHtml(k, s[k])).join('');
  const gh = $('[data-footer-github]');
  if (gh) gh.innerHTML = s.github ? `<a href="${esc(s.github)}" target="_blank" rel="noopener noreferrer">${esc(t('footer.github'))}</a>` : `<span aria-disabled="true" style="opacity:.4">${esc(t('footer.github'))} · ${esc(t('social.revealed'))}</span>`;
}

// Popovers (plan §2): origin top-right, open 180 ms power2.out (autoAlpha, y -6→0, scale .98→1), close 120 ms
// power2.in, hidden only on complete. limenia:closepops kills the running tween first, so rapid toggles never stack.
function popover(btn, menu) {
  let tw = null;
  const isOpen = () => btn.getAttribute('aria-expanded') === 'true';
  const close = () => {
    if (!isOpen()) return;
    btn.setAttribute('aria-expanded', 'false');
    tw?.kill();
    if (reduced()) { menu.hidden = true; return; }
    tw = gsap.to(menu, { opacity: 0, y: -6, scale: 0.98, duration: 0.12, ease: 'power2.in', onComplete: () => { menu.hidden = true; gsap.set(menu, { clearProps: 'opacity,visibility,transform' }); } });
  };
  const open = () => {
    document.dispatchEvent(new CustomEvent('limenia:closepops'));
    tw?.kill();
    menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
    // opacity, not autoAlpha: the first item must be focusable on the opening frame
    if (!reduced()) tw = gsap.fromTo(menu, { opacity: 0, visibility: 'visible', y: -6, scale: 0.98, transformOrigin: 'top right' }, { opacity: 1, y: 0, scale: 1, duration: 0.18, ease: 'power2.out' });
    else gsap.set(menu, { clearProps: 'opacity,visibility,transform' });
    menu.querySelector('button,a')?.focus();
  };
  btn.addEventListener('click', (e) => { e.stopPropagation(); isOpen() ? close() : open(); });
  btn.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });
  document.addEventListener('limenia:closepops', close);
  document.addEventListener('click', (e) => { if (!menu.contains(e.target) && !btn.contains(e.target)) close(); });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { close(); btn.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...menu.querySelectorAll('button,a')];
      const i = items.indexOf(document.activeElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      e.preventDefault();
    }
  });
  return close;
}

// Active-section indicator (plan §2): one 3x3 halftone cluster under the nav slides between Gate and Registry
// (0.42 s power3.inOut). Gate is active from #gate top <= navH + 40%vh until #registry reaches that line; Registry
// until #attack. In the hero and below #attack it fades out in 0.2 s. aria-current="location" on the active link.
function initIndicator(nav) {
  const list = $('.nav-links', nav);
  const links = { gate: $('[data-nav="gate"]', nav), registry: $('[data-nav="registry"]', nav) };
  if (!list || !links.gate || !links.registry || !document.getElementById('registry')) return;
  const dot = document.createElement('i');
  dot.className = 'nav-dot'; dot.setAttribute('aria-hidden', 'true');
  list.appendChild(dot);
  gsap.set(dot, { autoAlpha: 0 });
  let active = null, raf = 0, placed = false;
  const xOf = (a) => a.getBoundingClientRect().left + a.offsetWidth / 2 - list.getBoundingClientRect().left;
  const set = (key) => {
    if (key === active) return;
    active = key;
    Object.entries(links).forEach(([k, a]) => (k === key ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
    const instant = reduced();
    if (!key) { gsap.to(dot, { autoAlpha: 0, duration: instant ? 0 : 0.2, overwrite: 'auto' }); return; }
    const x = xOf(links[key]);
    gsap.killTweensOf(dot);
    if (!placed || instant) { gsap.set(dot, { x }); placed = true; } else gsap.to(dot, { x, duration: 0.42, ease: 'power3.inOut' });
    gsap.to(dot, { autoAlpha: 1, duration: instant ? 0 : 0.2 });
  };
  const measure = () => {
    raf = 0;
    const line = nav.getBoundingClientRect().height + innerHeight * 0.4;
    const top = (id) => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity;
    set(top('attack') <= line ? null : top('registry') <= line ? 'registry' : top('gate') <= line ? 'gate' : null);
  };
  const req = () => { if (!raf) raf = requestAnimationFrame(measure); };
  const replace = () => { if (active) gsap.set(dot, { x: xOf(links[active]) }); };
  addEventListener('scroll', req, { passive: true });
  addEventListener('resize', () => { replace(); req(); });
  window.addEventListener('limenia:lang', () => requestAnimationFrame(replace));
  measure();
  window.__limenia = window.__limenia || {};
  window.__limenia.navIndicator = () => ({ active, x: +gsap.getProperty(dot, 'x'), alpha: +gsap.getProperty(dot, 'opacity') });
}

// Mobile sheet (plan §2): one timeline, played to open and reversed to close; rapid toggles reverse it, never
// recreate it. Open: clip-path inset(0 0 100% 0)→inset(0) 280 ms power3.out, links y 8→0 stagger 30 ms.
// Close ≈200 ms (reverse at 1.4x), hidden=true only when the reverse completes. inert on main + footer, scroll locked.
function initSheet(mb, sheet) {
  const outside = () => $$('main, body > footer, .footer');
  const links = $$('nav a', sheet);
  const tl = gsap.timeline({ paused: true, onReverseComplete: () => { sheet.hidden = true; } });
  tl.fromTo(sheet, { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 0.28, ease: 'power3.out' }, 0)
    .fromTo(links, { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: 0.22, ease: 'power3.out', stagger: 0.03 }, 0.03);
  let isOpen = false;
  const set = (open, { refocus = true } = {}) => {
    if (open === isOpen) return;
    isOpen = open;
    mb.setAttribute('aria-expanded', String(open));
    mb.setAttribute('aria-label', t(open ? 'nav.close' : 'nav.menu'));
    outside().forEach((el) => (el.inert = open));
    lockScroll(open);
    if (open) {
      sheet.hidden = false;
      if (reduced()) tl.progress(1); else tl.timeScale(1).play();
      (links[0] || sheet).focus({ preventScroll: true });
    } else {
      if (reduced()) { tl.progress(0); sheet.hidden = true; } else tl.timeScale(1.4).reverse();
      if (refocus) mb.focus({ preventScroll: true });
    }
  };
  mb.addEventListener('click', () => set(!isOpen));
  sheet.addEventListener('click', (e) => { if (e.target.closest('a')) set(false, { refocus: false }); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen) set(false); });
  matchMedia('(min-width: 901px)').addEventListener('change', (m) => { if (m.matches) set(false, { refocus: false }); });
}

export function initNav() {
  const nav = $('#nav');
  const onScroll = () => nav?.classList.toggle('scrolled', scrollY > 24);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  const langBtn = $('[data-lang-btn]'), langMenu = $('[data-lang-menu]');
  if (langBtn && langMenu) { const close = popover(langBtn, langMenu); langMenu.addEventListener('click', (e) => { if (e.target.closest('[data-set-lang]')) { close(); langBtn.focus(); } }); }
  // active link
  const p = location.pathname.replace(/\/+$/, '') || '/';
  $$('[data-nav]').forEach((a) => { if (p !== '/' && a.getAttribute('href') === p) a.setAttribute('aria-current', 'page'); });
  // disabled social anchors do nothing
  document.addEventListener('click', (e) => { const a = e.target.closest('a[aria-disabled="true"]'); if (a) e.preventDefault(); });
  const mb = $('[data-menu-btn]'), sheet = $('#sheet');
  if (mb && sheet) initSheet(mb, sheet);
  if (p === '/' && nav) { try { initIndicator(nav); } catch (e) { console.warn('[limenia] nav indicator:', e); } }
  return { popover };
}
export { popover };
