// Shared boot for sub-pages: styles + GSAP registration + the shell (nav, i18n, wallet, CA slots, concierge).
import '../styles.css';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { initShell } from '../core/shell.js';
import { reduced } from '../core/ui.js';

gsap.registerPlugin(ScrollTrigger);
gsap.defaults({ ease: 'power3.out', duration: 0.6 });

export async function boot(page, opts = {}) {
  const cfg = await initShell({ page, ...opts });
  // sub-page entrance: header lines rise, then the body; skipped under reduced motion
  if (!reduced()) gsap.from('.page-head > *, .steps li, .tabs, .toc', { y: 14, autoAlpha: 0, stagger: 0.06, duration: 0.5 });
  document.documentElement.dataset.ready = '1';
  return cfg;
}
export const svgGlyph = () => '<svg class="vg" viewBox="0 0 14 14" aria-hidden="true"></svg>';
