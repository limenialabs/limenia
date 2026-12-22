// /docs: rule table from the catalogue, TOC current-section tracking, CA slot as the third location.
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { boot } from './common.js';
import { t } from '../core/i18n.js';
import { $, $$, esc } from '../core/ui.js';
import { RULES, labelKey, labelClass } from './rules.js';

await boot('docs');

const body = $('[data-rules-table]');
function renderTable() {
  body.innerHTML = RULES.map((r) => `<tr><td>${esc(t('check.' + r.check))}</td><td class="mono">${esc(r.rule)}</td><td>${esc(t('verdict.' + r.verdict))}</td><td><span class="chip ${labelClass(r.label)}">${esc(t(labelKey(r.label)))}</span></td></tr>`).join('');
}
renderTable();
window.addEventListener('limenia:lang', renderTable);

const links = $$('.toc a');
links.forEach((a) => {
  const sec = $(a.getAttribute('href')); if (!sec) return;
  ScrollTrigger.create({ trigger: sec, start: 'top 45%', end: 'bottom 45%',
    onToggle: (s) => { if (s.isActive) links.forEach((l) => l.setAttribute('aria-current', String(l === a))); } });
});

// curl examples point at this site's own origin
document.querySelectorAll('[data-origin-code]').forEach((el) => { el.textContent = el.textContent.split('{origin}').join(location.origin); });
