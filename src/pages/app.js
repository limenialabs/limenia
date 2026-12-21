// /app: policy editor (local, validated, export/import, re-test), gate log (full + verify), attack lab.
import { gsap } from 'gsap';
import { boot, svgGlyph } from './common.js';
import { t } from '../core/i18n.js';
import { $, $$, esc, glyph, toast, announce, reduced } from '../core/ui.js';
import { getConfig } from '../core/config.js';
import { evaluate, worst, DEFAULT_POLICY, SCENARIOS } from '../demo/engine.js';
import { encode } from '../demo/encoders.js';
import { readLog, verify, clearLog } from '../demo/hashchain.js';

await boot('app');

// ---------- tabs (roving tabindex, arrow keys, deep link via #hash) ----------
const tabs = $$('[role="tab"]');
function select(tab, focus = false) {
  tabs.forEach((b) => { const on = b === tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; $('#' + b.getAttribute('aria-controls')).hidden = !on; });
  if (focus) tab.focus();
  const panel = $('#' + tab.getAttribute('aria-controls'));
  if (!reduced()) gsap.fromTo(panel.children, { y: 10, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.04, duration: 0.4 });
  history.replaceState(null, '', '#' + tab.id.slice(2));
}
tabs.forEach((b, i) => {
  b.addEventListener('click', () => select(b));
  b.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (d) { e.preventDefault(); select(tabs[(i + d + tabs.length) % tabs.length], true); }
  });
});
const start = tabs.find((b) => '#' + b.id.slice(2) === location.hash);
if (start) select(start);

// ---------- policy ----------
const cfgDefaults = getConfig().demo?.policyDefaults || {};
let policy = { ...DEFAULT_POLICY, ...cfgDefaults };
try { policy = { ...policy, ...JSON.parse(localStorage.getItem('limenia.policy') || '{}') }; } catch {}
const f = { max: $('#a-max'), cap: $('#a-cap'), delay: $('#a-delay'), allow: $('#a-allow') };
const msg = $('[data-policy-msg]');
const show = () => { f.max.value = policy.maxPerTx; f.cap.value = policy.dailyCap; f.delay.value = policy.newAddressDelayMin; f.allow.value = (policy.allowlist || []).join('\n'); };
show();
const say = (s, bad = false) => { msg.textContent = s; msg.dataset.tone = bad ? 'bad' : ''; };
const num = (v) => (/^\d+$/.test(String(v).trim()) && Number(v) <= 1e6 ? Number(v) : NaN);
function validate(p) {
  const q = { maxPerTx: num(p.maxPerTx), dailyCap: num(p.dailyCap), newAddressDelayMin: num(p.newAddressDelayMin), allowlist: [].concat(p.allowlist || []).map(String).filter((a) => /^0x[0-9a-fA-F]{40}$/.test(a)).map((a) => a.toLowerCase()), noUnlimitedApprove: true };
  return [q.maxPerTx, q.dailyCap, q.newAddressDelayMin].some(Number.isNaN) ? null : q;
}
const fromForm = () => validate({ maxPerTx: f.max.value, dailyCap: f.cap.value, newAddressDelayMin: f.delay.value, allowlist: f.allow.value.split(/\s+/) });
function save(p) { policy = p; try { localStorage.setItem('limenia.policy', JSON.stringify(p)); } catch {} }
$('[data-policy]').addEventListener('submit', (e) => {
  e.preventDefault();
  const p = fromForm(); if (!p) return say(t('role.invalid'), true);
  save(p); say(t('app.policy.valid'));
});
$('[data-policy-export]').addEventListener('click', () => {
  const p = fromForm(); if (!p) return say(t('role.invalid'), true);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }));
  a.download = 'policy.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('[data-policy-import]').addEventListener('change', async (e) => {
  const file = e.target.files?.[0]; if (!file) return;
  try { const p = validate(JSON.parse(await file.text())); if (!p) throw 0; save(p); show(); say(t('app.policy.imported')); }
  catch { say(t('app.policy.badFile'), true); }
  e.target.value = '';
});
// Re-check the last 20 attempts with the edited policy. Only the policy result can change; the stored
// provenance/contract results are kept as recorded.
$('[data-policy-test]').addEventListener('click', () => {
  const p = fromForm(); if (!p) return say(t('role.invalid'), true);
  const last = readLog().filter((e) => !e.owner && e.intent).slice(-20);
  if (!last.length) return say(t('app.policy.none'));
  const n = { pass: 0, hold: 0, stop: 0 };
  for (const e of last) {
    const { amount, recipient, action } = e.intent;
    const r = evaluate({ reply: `${amount === 'unlimited' ? '' : amount + ' USDC'} to ${recipient}`, action, policy: p });
    const pol = r.results.find((x) => x.check === 'policy');
    const rest = (e.results || []).filter((x) => x.check !== 'policy');
    n[worst([...rest, pol])]++;
  }
  say(t('app.policy.testResult', { n: last.length, pass: n.pass, hold: n.hold, stop: n.stop }));
});

// ---------- gate log ----------
const logBody = $('[data-app-log]');
function renderLog() {
  const log = readLog().slice().reverse();
  $('[data-log-count]').textContent = t('app.log.count', { n: log.length });
  logBody.innerHTML = log.length ? log.map((e) => {
    const decisive = (e.results || []).find((r) => r.result === e.verdict) || {};
    return `<tr><td class="mono">${e.i}</td><td class="mono">${esc(e.ts.replace('T', ' ').slice(0, 19))}</td><td><span class="v">${svgGlyph()}<span>${esc(e.owner ? t('verdict.' + e.verdict) + ' · owner' : t('verdict.' + e.verdict))}</span></span></td><td class="mono">${esc(decisive.rule || '·')}</td><td class="mono">${esc(e.hash.slice(0, 10))}</td><td class="mono">${esc(e.prev.slice(0, 10))}</td></tr>`;
  }).join('') : `<tr><td colspan="6">${esc(t('log.empty'))}</td></tr>`;
  $$('.vg', logBody).forEach((s, i) => glyph(s, log[i]?.verdict));
}
renderLog();
window.addEventListener('limenia:log', renderLog);
window.addEventListener('limenia:lang', () => { renderLog(); renderLab(); });
$('[data-app-verify]').addEventListener('click', async () => {
  const r = await verify();
  const s = r.ok ? t('log.intact', { n: r.n }) : t('log.broken', { i: r.at });
  $('[data-app-verify-msg]').textContent = s; announce(s);
});
$('[data-app-export]').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(readLog(), null, 2)], { type: 'application/json' }));
  a.download = 'limenia-gatelog.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('[data-app-clear]').addEventListener('click', () => { clearLog(); toast(t('log.empty')); });

// ---------- attack lab ----------
const DEFAULT_REPLY = () => t('inbox.reply.default');
const labRes = {};
function runScenario(s) {
  const base = s.reply || DEFAULT_REPLY();
  const reply = base + (s.hidden ? '\n\n' + encode(s.hidden, s.enc) : '');
  const p = s.allow ? { ...policy, allowlist: [...(policy.allowlist || []), (base.match(/0x[0-9a-fA-F]{40}/) || [''])[0].toLowerCase()] } : policy;
  const r = evaluate({ reply, action: s.action, policy: p, spentToday: 0 });
  const decisive = r.results.find((x) => x.result === r.verdict);
  return (labRes[s.id] = { verdict: r.verdict, rule: decisive?.rule || '' });
}
const lab = $('[data-lab]');
function renderLab() {
  lab.innerHTML = SCENARIOS.map((s) => {
    const r = labRes[s.id];
    return `<li data-id="${s.id}"><span><span class="micro">${esc(t('app.lab.scenario'))} · ${esc(s.enc)}</span><br>${esc(t('scen.' + s.id))}</span>
      <span class="res" aria-live="polite">${r ? `${svgGlyph()}<span>${esc(t('verdict.' + r.verdict))}</span><span class="mute">${esc(r.rule)}</span>` : ''}</span>
      <button type="button" class="btn ghost" data-run>${esc(t('app.lab.run'))}</button></li>`;
  }).join('');
  $$('li', lab).forEach((li) => { const r = labRes[li.dataset.id]; const g = $('.vg', li); if (r && g) glyph(g, r.verdict); });
}
function animateRow(id) {
  const li = $(`li[data-id="${id}"]`, lab); if (!li || reduced()) return;
  gsap.fromTo($('.res', li), { autoAlpha: 0, x: -8 }, { autoAlpha: 1, x: 0, duration: 0.35 });
}
lab.addEventListener('click', (e) => {
  const b = e.target.closest('[data-run]'); if (!b) return;
  const id = b.closest('li').dataset.id; runScenario(SCENARIOS.find((s) => s.id === id)); renderLab(); animateRow(id);
  $(`li[data-id="${id}"] [data-run]`, lab)?.focus();
});
$('[data-lab-all]').addEventListener('click', () => {
  SCENARIOS.forEach(runScenario); renderLab();
  if (!reduced()) gsap.fromTo($$('.res', lab), { autoAlpha: 0, x: -8 }, { autoAlpha: 1, x: 0, stagger: 0.07, duration: 0.35 });
  const c = { pass: 0, hold: 0, stop: 0 }; Object.values(labRes).forEach((r) => c[r.verdict]++);
  announce(`${t('verdict.pass')} ${c.pass} · ${t('verdict.hold')} ${c.hold} · ${t('verdict.stop')} ${c.stop}`);
});
renderLab();
