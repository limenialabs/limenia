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
export async function setLang(l, { announce = true } = {}) {
  if (!LANGS.includes(l)) l = 'en';
  await Promise.all([load('en'), load(l)]);
  lang = l;
  document.documentElement.lang = l;
  try { localStorage.setItem('limenia.lang', l); } catch {}
  apply();
  document.querySelectorAll('[data-lang-code]').forEach((e) => (e.textContent = CODES[l]));
  document.querySelectorAll('[data-set-lang]').forEach((b) => {
    const on = b.dataset.setLang === l;
    if (b.hasAttribute('aria-checked')) b.setAttribute('aria-checked', on);
    if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', on);
  });
  if (l !== 'en' && document.fonts) {
    const fam = l === 'ko' ? 'Noto Sans KR' : 'Noto Sans SC';
    try { await Promise.all([document.fonts.load(`400 1em "${fam}"`, t('hero.h1')), document.fonts.load(`500 1em "${fam}"`, t('hero.h1'))]); } catch {}
  }
  if (announce) { const a = document.querySelector('[data-announce]'); if (a) a.textContent = t('lang.announce'); }
  window.dispatchEvent(new CustomEvent('limenia:lang', { detail: { lang: l } }));
}
export async function initI18n() {
  const l = resolve();
  await setLang(l, { announce: false });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-set-lang]');
    if (b) { e.preventDefault(); setLang(b.dataset.setLang); }
  });
}
