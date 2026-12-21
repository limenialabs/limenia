// /verify: Contract → Rules → Publish. Lookup against the local registry is real; submission is PLANNED.
import { gsap } from 'gsap';
import { boot } from './common.js';
import { t } from '../core/i18n.js';
import { $, $$, esc, reduced } from '../core/ui.js';
import { RULES, labelKey, labelClass } from './rules.js';

await boot('verify');

const rulesEl = $('[data-rules]');
function renderRules() {
  rulesEl.innerHTML = RULES.filter((r) => r.check === 'contract').map((r) =>
    `<li><span><span class="micro">${esc(t('check.' + r.check))}</span><br><span class="mono">${esc(r.rule)}</span></span><span class="chip ${labelClass(r.label)}">${esc(t(labelKey(r.label)))}</span><span class="chip planned">${esc(t('label.notChecked'))}</span></li>`).join('');
}
renderRules();
window.addEventListener('limenia:lang', renderRules);

const steps = $$('.steps li');
const setStep = (n) => steps.forEach((li) => (li.dataset.step == n ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current')));
const msg = $('#v-msg');
const addr = $('#v-addr');
$('[data-verify]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const a = addr.value.trim(), chain = $('#v-chain').value;
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) { msg.dataset.tone = 'bad'; msg.textContent = t('verify.invalid'); addr.setAttribute('aria-invalid', 'true'); return; }
  addr.removeAttribute('aria-invalid'); msg.dataset.tone = '';
  let rec = null;
  try {
    const j = await (await fetch('/api/registry')).json();
    rec = (j.records || j || []).find?.((x) => x.address === a.toLowerCase() && String(x.chain) === chain) || null;
  } catch {}
  const href = `/c/${chain}/${a.toLowerCase()}`;
  msg.innerHTML = rec ? `${esc(t('verify.found'))} <a href="${href}">${esc(t('verify.open'))}</a>` : esc(t('verify.notFound'));
  setStep(2);
  if (!reduced()) gsap.fromTo('[data-rules] li', { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, stagger: 0.06, duration: 0.4 });
});
