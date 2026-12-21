// Landing boot. gsap.ticker drives the field, the scan clock and the lettering (no second render loop).
import './styles.css';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { initShell } from './core/shell.js';
import { createStage } from './gate/stage.js';
import { initDemo } from './demo/ui.js';
import { initSections } from './sections.js';
import { initScroll, settleHash } from './core/scroll.js';

gsap.registerPlugin(ScrollTrigger);
gsap.defaults({ ease: 'power3.out', duration: 0.7 });

(async () => {
  if ('scrollRestoration' in history && location.hash) history.scrollRestoration = 'manual';
  try { initScroll(); } catch (e) { console.warn('[limenia] scroll:', e); }
  try { await initShell({ page: 'landing' }); } catch (e) { console.warn('[limenia] shell:', e); }
  const stage = createStage();
  let demo = null;
  try { demo = initDemo(stage); } catch (e) { console.warn('[limenia] demo:', e); }
  try { initSections(stage, demo); } catch (e) { console.warn('[limenia] sections:', e); }
  // hide the concierge launcher on small screens while the hero CA slot is in view (no overlap)
  const launch = document.querySelector('[data-cg-open]');
  if (launch) ScrollTrigger.create({ trigger: '.hero', start: 'top top', end: 'bottom 70%', onToggle: (s) => gsap.to(launch, { autoAlpha: s.isActive && innerWidth <= 600 ? 0 : 1, duration: 0.2 }) });
  if (innerWidth <= 600) gsap.set(launch, { autoAlpha: 0 });
  // hash landing: after fonts and the ScrollTrigger refresh (pin spacing), jump instantly to the corrected offset
  const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
  fontsReady.then(() => requestAnimationFrame(() => { ScrollTrigger.refresh(); settleHash(); }));
  document.documentElement.dataset.ready = '1';
})();
