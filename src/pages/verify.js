// /verify: Address → Read → Record. The server reads the contract from Robinhood Chain (read-only, no wallet, no gas),
// stores a hash-chained evidence record and /c/<chain>/<address> renders it.
import { gsap } from 'gsap';
import { boot } from './common.js';
import { t } from '../core/i18n.js';
import { $, $$, esc, reduced } from '../core/ui.js';
import { RULES, labelKey, labelClass } from './rules.js';

await boot('verify');

const rulesEl = $('[data-rules]');
let last = null;
function renderRules() {
  const hit = new Map((last?.findings || []).map((f) => [f.rule, f.result]));
  if (last) hit.set(last.rule, last.verdict);
  rulesEl.innerHTML = RULES.filter((r) => r.check === 'contract' && r.rule !== 'rpcUnavailable').map((r) =>
    `<li${hit.has(r.rule) ? ' class="hit"' : ''}><span><span class="micro">${esc(r.key ? t(r.key) : t('check.contract'))}</span><br><span class="mono">${esc(r.rule)}</span></span><span class="chip ${labelClass(r.label)}">${esc(t(labelKey(r.label)))}</span>${hit.has(r.rule) ? `<span class="chip">${esc(t('verdict.' + hit.get(r.rule)))}</span>` : ''}</li>`).join('');
}
renderRules();
window.addEventListener('limenia:lang', () => { renderRules(); if (last) showDone(); });

const steps = $$('.steps li');
const setStep = (n) => steps.forEach((li) => (li.dataset.step == n ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current')));
const msg = $('#v-msg'), addr = $('#v-addr'), btn = $('[data-verify] button[type=submit]');
const q = new URLSearchParams(location.search);
if (/^0x[0-9a-fA-F]{40}$/.test(q.get('address') || '')) addr.value = q.get('address');
if (q.get('chain') === '46630') $('#v-chain').value = '46630';
function showDone() {
  const href = `/c/${last.chain}/${last.address}`;
  msg.dataset.tone = '';
  msg.innerHTML = `${esc(t('verify.done', { id: last.id, block: last.block, verdict: t('verdict.' + last.verdict) }))} <a href="${href}">${esc(t('verify.open'))}</a>`;
}
$('[data-verify]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const a = addr.value.trim(), chain = $('#v-chain').value;
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) { msg.dataset.tone = 'bad'; msg.textContent = t('verify.invalid'); addr.setAttribute('aria-invalid', 'true'); return; }
  addr.removeAttribute('aria-invalid'); msg.dataset.tone = ''; msg.textContent = t('verify.reading'); btn.disabled = true; setStep(2);
  try {
    const r = await fetch('/api/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chain, address: a }) });
    if (r.status === 429) throw new Error('busy');
    if (!r.ok) throw new Error('fail');
    last = (await r.json()).record;
    setStep(3); showDone(); renderRules();
    if (!reduced()) gsap.fromTo('[data-rules] li', { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, stagger: 0.05, duration: 0.35 });
  } catch (err) {
    setStep(1); msg.dataset.tone = 'bad'; msg.textContent = t(err.message === 'busy' ? 'verify.busy' : 'verify.fail');
  } finally { btn.disabled = false; }
});
