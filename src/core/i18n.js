import { gsap } from 'gsap';
// i18n: ?lang= → localStorage → navigator.languages → en. Swaps text without reload.
const LANGS = ['en', 'zh-Hans', 'ko'];
const CODES = { en: 'EN', 'zh-Hans': '中文', ko: '한국어' };
const dicts = {};
let lang = 'en';

async function load(l) {
  if (!dicts[l]) dicts[l] = await fetch(`/i18n/${l}.json`, { cache: 'no-cache' }).then((r) => r.json());
  return dicts[l];
}
export function t(key, vars) {
  let s = (dicts[lang] && dicts[lang][key]) ?? (dicts.en && dicts.en[key]) ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}
export function getLang() { return lang; }
export function apply(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { const v = t(el.dataset.i18n); if (el.textContent !== v) el.textContent = v; });
  root.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    el.dataset.i18nAttr.split(';').forEach((pair) => { const [a, k] = pair.split(':'); if (a && k) el.setAttribute(a.trim(), t(k.trim())); });
  });
}
function resolve() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (LANGS.includes(q)) return q;
    const s = localStorage.getItem('limenia.lang');
    if (LANGS.includes(s)) return s;
  } catch {}
  for (const n of navigator.languages || []) {
    const l = n.toLowerCase();
    if (l.startsWith('zh')) return 'zh-Hans';
    if (l.startsWith('ko')) return 'ko';
    if (l.startsWith('en')) return 'en';
  }
  return 'en';
}
// target-face preload (plan §3/§5): starts on intent (hover/focus of a language control) and again on click,
// always before apply(), so the swap never flashes the fallback face
const FACES = { 'zh-Hans': ['Noto Sans SC', 500, 700], ko: ['Pretendard', 500, 600] };
const fontPromises = {};
function preloadFonts(l, sample = '') {
  if (!FACES[l] || !document.fonts) return Promise.resolve();
  const key = l + '|' + sample;
  if (!fontPromises[key]) {
    const [fam, w1, w2] = FACES[l];
    const s = sample || (dicts[l] && dicts[l]['hero.h1']) || undefined;
    fontPromises[key] = Promise.all([document.fonts.load(`${w1} 1em "${fam}"`, s), document.fonts.load(`${w2} 1em "${fam}"`, s)]).catch(() => {});
  }
  return fontPromises[key];
}
function swapNow(l) {
  lang = l;
  document.documentElement.lang = l;
  try { localStorage.setItem('limenia.lang', l); } catch {}
  apply();
  document.querySelectorAll('[data-lang-code]').forEach((e) => (e.textContent = CODES[l]));
  window.dispatchEvent(new CustomEvent('limenia:lang', { detail: { lang: l } }));
}
function setChecked(l) {
  document.querySelectorAll('[data-set-lang]').forEach((b) => {
    const on = b.dataset.setLang === l;
    if (b.hasAttribute('aria-checked')) b.setAttribute('aria-checked', on);
    if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', on);
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let gen = 0, tl = null, faded = [];
const stats = { switches: 0, last: null };

// Language switch (plan §3): out 140 ms → swap (font ready, hard cap 320 ms) → in 260 ms. One generation-guarded
// timeline: a newer click kills the running one and starts from the current opacity, so nothing sticks at 0 and the
// final DOM is always the last-clicked language. The scroll position is anchored to the first visible section.
export async function setLang(l, { announce = true } = {}) {
  if (!LANGS.includes(l)) l = 'en';
  const my = ++gen, t0 = performance.now();
  setChecked(l);
  const first = !dicts.en; // boot: no animation, nothing visible yet
  const dictP = Promise.all([load('en'), load(l)]);
  const fontP = dictP.then(() => preloadFonts(l, (dicts[l] && dicts[l]['hero.h1']) || ''));

  if (first || rm()) {
    await dictP; await Promise.race([fontP, wait(320)]);
    if (my !== gen) return;
    swapNow(l);
  } else {
    tl?.kill();
    const vh = innerHeight;
    const h1 = document.getElementById('hero-h1');
    const vis = [...document.querySelectorAll('[data-i18n]')].filter((e) => {
      if (h1 && h1.contains(e)) return false;
      const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < vh;
    });
    const h1Vis = h1 && (() => { const r = h1.getBoundingClientRect(); return r.bottom > 0 && r.top < vh; })();
    faded = vis;
    // scroll anchor: first section whose bottom is below the nav
    const navH = document.getElementById('nav')?.getBoundingClientRect().height || 64;
    const cands = [...document.querySelectorAll('main section[id], footer')].filter((s) => { const r = s.getBoundingClientRect(); return r.height > 0 && r.bottom > navH + 1 && r.top < vh; });
    // the section whose top sits nearest the reading line under the nav (a pinned section's long box never wins)
    const anchor = cands.sort((x, y) => Math.abs(x.getBoundingClientRect().top - navH - 16) - Math.abs(y.getBoundingClientRect().top - navH - 16))[0];
    const anchorTop = anchor?.getBoundingClientRect().top;
    tl = gsap.timeline();
    tl.to(vis, { autoAlpha: 0, duration: 0.14, ease: 'power1.in', overwrite: 'auto' }, 0);
    if (h1Vis) tl.to(h1, { y: -6, filter: 'blur(2px)', autoAlpha: 0, duration: 0.14, ease: 'power1.in', overwrite: 'auto' }, 0);
    await Promise.all([dictP, wait(140)]);
    await Promise.race([fontP, wait(Math.max(0, 320 - (performance.now() - t0)))]);
    if (my !== gen) return;
    swapNow(l);
    if (anchor && anchorTop != null && anchor.isConnected) {
      const d = anchor.getBoundingClientRect().top - anchorTop;
      if (Math.abs(d) > 0.5) (window.__limenia?.scrollToY || ((y) => scrollTo(0, y)))(scrollY + d);
      // the landing refreshes ScrollTrigger (pin spacing) after the fade-in; it re-applies this anchor then
      window.__limenia = window.__limenia || {}; window.__limenia.langAnchor = { el: anchor, top: anchorTop };
    }
    tl = gsap.timeline({ onComplete: () => { if (stats.last) stats.last.inMs = Math.round(performance.now() - t0); } });
    if (h1) {
      tl.set(h1, { y: 0, filter: 'none', autoAlpha: 1 }, 0);
      if (h1Vis) tl.fromTo(h1.querySelectorAll('.lt'), { y: 6, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.26, ease: 'power2.out', stagger: 0.05 }, 0);
    }
    tl.to(vis.filter((e) => e.isConnected), { autoAlpha: 1, duration: 0.18, ease: 'power1.out', overwrite: 'auto' }, 0.04);
    tl.add(() => { faded.forEach((e) => { if (e.isConnected) gsap.set(e, { clearProps: 'opacity,visibility' }); }); if (h1) gsap.set(h1, { clearProps: 'transform,filter,opacity,visibility' }); }, '>');
  }
  if (my !== gen) return;
  stats.switches++; stats.last = { lang: l, swapMs: Math.round(performance.now() - t0), inMs: null };
  if (announce) { const a = document.querySelector('[data-announce]'); if (a) a.textContent = t('lang.announce'); }
  window.__limenia = window.__limenia || {}; window.__limenia.lang = stats;
}
export async function initI18n() {
  const l = resolve();
  await setLang(l, { announce: false });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-set-lang]');
    if (b) { e.preventDefault(); setLang(b.dataset.setLang); }
  });
  // preload on intent: hovering / focusing the language button or an option warms the faces
  const intent = (e) => {
    const b = e.target.closest?.('[data-set-lang], [data-lang-btn], [data-menu-btn]');
    if (!b) return;
    const ls = b.dataset.setLang ? [b.dataset.setLang] : ['zh-Hans', 'ko'];
    ls.forEach((x) => load(x).then(() => preloadFonts(x, dicts[x]['hero.h1'])).catch(() => {}));
  };
  document.addEventListener('pointerover', intent, { passive: true });
  document.addEventListener('focusin', intent);
}
