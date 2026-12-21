// Concierge client. Public surface says only "Concierge" + live/resting from /api/concierge/health.
// Errors are shown as errors, never as a canned answer pretending to be live.
import { gsap } from 'gsap';
import { t, getLang } from './i18n.js';
import { $, $$, esc, reduced } from './ui.js';

let live = false;
async function health() {
  try { const r = await fetch('/api/concierge/health', { cache: 'no-store' }); live = r.ok && (await r.json()).status === 'live'; } catch { live = false; }
  $$('[data-cg-dot]').forEach((d) => d.classList.toggle('live', live));
  const st = $('[data-cg-status]');
  if (st) { st.dataset.i18n = live ? 'c.live' : 'c.resting'; st.textContent = t(st.dataset.i18n); }
}
function add(cls, html) {
  const log = $('[data-cg-log]');
  const p = document.createElement('div'); p.className = 'cg-msg ' + cls; p.innerHTML = html; log.appendChild(p); log.scrollTop = log.scrollHeight; return p;
}
export function initConcierge({ page = 'landing', address = '' } = {}) {
  const panel = $('#cg'), open = $('[data-cg-open]'), close = $('[data-cg-close]'), form = $('[data-cg-form]');
  if (!panel) return;
  health();
  const set = (o) => {
    panel.hidden = !o; open.setAttribute('aria-expanded', String(o));
    if (o) { gsap.fromTo(panel, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: reduced() ? 0 : 0.28 }); $('#cg-q').focus(); health(); }
    else open.focus();
  };
  open.addEventListener('click', () => set(panel.hidden));
  close.addEventListener('click', () => set(false));
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  async function ask(q) {
    add('me', esc(q));
    const wait = add('', esc(t('c.thinking')));
    try {
      const r = await fetch('/api/concierge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q, lang: getLang(), context: { page, address } }) });
      if (!r.ok) throw new Error('resting');
      const d = await r.json();
      wait.innerHTML = esc(d.answer).replace(/(0x[0-9a-fA-F]{6,40})/g, '<span class="mono">$1</span>') + (d.followup ? `<button type="button" class="fu" data-fu>${esc(t('c.try'))} ${esc(d.followup)}</button>` : '');
      wait.querySelector('[data-fu]')?.addEventListener('click', () => ask(d.followup));
    } catch {
      wait.className = 'cg-msg err'; wait.textContent = t('c.error'); live = false;
      $$('[data-cg-dot]').forEach((d) => d.classList.remove('live'));
    }
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('#cg-q'); const q = inp.value.trim().slice(0, 600);
    if (!q) return; inp.value = ''; ask(q);
  });
  window.addEventListener('limenia:lang', health);
}
