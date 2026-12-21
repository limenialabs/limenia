import { gsap } from 'gsap';
import { t } from './i18n.js';

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const short = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');

let toastTl;
export function toast(msg) {
  const el = $('[data-toast]');
  if (!el) return;
  el.textContent = msg;
  toastTl?.kill();
  toastTl = gsap.timeline()
    .fromTo(el, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: reduced() ? 0 : 0.25 })
    .to(el, { autoAlpha: 0, duration: reduced() ? 0 : 0.3 }, '+=1.6');
}
export function announce(msg) { const a = $('[data-announce]'); if (a) { a.textContent = ''; requestAnimationFrame(() => (a.textContent = msg)); } }

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  ta.remove(); return ok;
}

// 3x3 verdict glyph: Pass = 9 dots, Hold = checker (5), Stop = 3 dots fallen to the bottom row.
const P = [2.5, 7, 11.5];
export function glyph(svg, v) {
  if (!svg) return;
  let pts = [];
  if (v === 'pass') P.forEach((y) => P.forEach((x) => pts.push([x, y, 1.6])));
  else if (v === 'hold') [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]].forEach(([i, j]) => pts.push([P[i], P[j], 1.6]));
  else if (v === 'stop') P.forEach((x) => pts.push([x, 11.5, 1.6]));
  else P.forEach((y) => P.forEach((x) => pts.push([x, y, 0.7])));
  svg.innerHTML = pts.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');
}
export const verdictWord = (v) => t('verdict.' + v);
