import { getConfig } from './config.js';
import { t } from './i18n.js';
import { $, $$, esc } from './ui.js';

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

function popover(btn, menu) {
  const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = menu.hidden;
    document.dispatchEvent(new CustomEvent('limenia:closepops'));
    menu.hidden = !open; btn.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('button,a')?.focus();
  });
  document.addEventListener('limenia:closepops', close);
  document.addEventListener('click', (e) => { if (!menu.contains(e.target) && e.target !== btn) close(); });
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
  // mobile sheet
  const mb = $('[data-menu-btn]'), sheet = $('#sheet');
  if (mb && sheet) {
    const set = (open) => { sheet.hidden = !open; mb.setAttribute('aria-expanded', String(open)); mb.setAttribute('aria-label', t(open ? 'nav.close' : 'nav.menu')); document.body.style.overflow = open ? 'hidden' : ''; };
    mb.addEventListener('click', () => set(sheet.hidden));
    sheet.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) { set(false); mb.focus(); } });
    matchMedia('(min-width: 901px)').addEventListener('change', (m) => { if (m.matches) set(false); });
  }
  return { popover };
}
export { popover };
