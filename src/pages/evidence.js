// /c/{chain}/{address}: evidence view. The server renders the record (SSR, readable without JS);
// this script re-renders it in the active language and draws the contract's own gate portrait:
// each part shaded by its check result, grain seeded from the address, coarse dots resolving to fine at 0.5 s.
import { boot } from './common.js';
import { t } from '../core/i18n.js';
import { $, esc, short, copyText, toast, reduced, glyph } from '../core/ui.js';
import { gatePlate, lattice, samplePlate, fitRect, figToPx } from '../gate/plates.js';

let data = null;
try { data = JSON.parse(document.getElementById('ev-data')?.textContent || 'null'); } catch {}
if (!data || typeof data !== 'object') data = { chain: null, address: null, record: null };
await boot('evidence', { address: data.address || '' });

const NET = { 4663: 'Robinhood Chain · 4663', 46630: 'Robinhood Chain Testnet · 46630' };
const SHADE = { pass: 1, hold: 0.62, stop: 0.28 };

function render() {
  const el = $('[data-ev]'); const rec = data.record;
  if (!data.address) { el.innerHTML = `<p>${esc(t('ev.invalid'))}</p>`; return; }
  const head = `<p class="ev-kicker mono">${esc(NET[data.chain] || data.chain)}${rec ? ` · ${esc(t('tag.seeded'))}` : ''}</p><h1 class="ev-h1 mono">${esc(data.address)}</h1>`;
  if (!rec) { el.innerHTML = head + `<p>${esc(t('ev.none'))}</p>`; return; }
  const rows = ['provenance', 'contract', 'policy'].map((k) => `<tr><td>${esc(t('check.' + k))}</td><td><span class="ev-verdict"><svg class="vg" viewBox="0 0 14 14" aria-hidden="true" data-v="${rec.checks[k]}"></svg>${esc(t('verdict.' + rec.checks[k]))}</span></td><td class="mono">${k === rec.check ? esc(rec.rule) : '·'}</td><td><span class="chip ${k === 'contract' ? 'planned' : 'sim'}">${esc(t(k === 'contract' ? 'label.planned' : 'label.sim'))}</span></td><td>${esc(t('label.notChecked'))}</td><td>·</td></tr>`).join('');
  el.innerHTML = head +
    `<p class="ev-verdict"><svg class="vg" viewBox="0 0 14 14" aria-hidden="true" data-v="${rec.verdict}"></svg><strong>${esc(t('verdict.' + rec.verdict))}</strong> · <span class="mono">${esc(rec.rule)}</span> · <span class="chip ${rec.label === 'PLANNED' ? 'planned' : 'sim'}">${esc(t(rec.label === 'PLANNED' ? 'label.planned' : 'label.sim'))}</span></p>
    <h2>${esc(t('ev.checked'))}</h2><p>${esc(t('ev.checkedBody'))}</p>
    <h2>${esc(t('ev.notEstablished'))}</h2><p>${esc(t('ev.notEstablishedBody'))}</p>
    <h2>${esc(t('ev.matrix'))}</h2><div class="table-wrap"><table class="ev-table"><thead><tr><th>${esc(t('col.check'))}</th><th>${esc(t('col.result'))}</th><th>${esc(t('col.rule'))}</th><th>${esc(t('col.label'))}</th><th>${esc(t('col.deployment'))}</th><th>${esc(t('col.artefact'))}</th></tr></thead><tbody>${rows}</tbody></table></div>
    <h2>${esc(t('ev.chain'))}</h2><p>${esc(t('ev.recordId'))} <span class="mono">${esc(rec.id)}</span>. ${esc(t('ev.publishTx'))}: ${esc(t('ev.notPublished'))}</p>`;
  el.querySelectorAll('svg[data-v]').forEach((s) => glyph(s, s.dataset.v));
}
render();
window.addEventListener('limenia:lang', render);
document.title = `LIMENIA · ${data.address ? short(data.address) : t('ev.title')}`;

$('[data-ev-share]').addEventListener('click', async () => { await copyText(location.href); toast(t('ca.copied')); });

// ---------- portrait ----------
// Grain seed: FNV-1a over the address (stands in for a keccak-derived seed; deterministic per address).
function fnv(s) { let h = 0x811c9dc5; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h % 1000; }
const rec = data.record;
const sh = rec ? [SHADE[rec.checks.provenance], SHADE[rec.checks.contract], SHADE[rec.checks.policy], 1] : [0.3, 0.3, 0.3, 0.5];
const plate = gatePlate(240, 192, { seed: fnv(data.address || 'none'), shade: sh, grain: 0.07 });
const canvas = $('[data-portrait]');

function draw(pitch) {
  const box = canvas.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(box.width * dpr); canvas.height = Math.round(box.height * dpr);
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, box.width, box.height);
  const r = fitRect({ left: 0, top: 0, width: box.width, height: box.height });
  const L = lattice(pitch / (r.w / 2));
  for (let i = 0; i < L.length; i += 5) {
    const u = L[i], v = L[i + 1];
    const s = samplePlate(plate, u, v);
    const T = Math.pow(Math.min(1, Math.max(0, (s.L - 0.035) / 0.965)), 1.25);
    if (T < 0.02) continue;
    const rr = Math.min(pitch * Math.sqrt(T / Math.PI), 0.62 * pitch);
    const [x, y] = figToPx(r, u, v);
    const c = Math.round(150 + (243 - 150) * T);
    ctx.fillStyle = `rgb(${c},${c},${c - 3})`;
    ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
  }
}
const fine = () => Math.max(4, Math.round(canvas.getBoundingClientRect().width / 70));
if (reduced()) draw(fine());
else { draw(fine() * 2); setTimeout(() => draw(fine()), 500); }
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => draw(fine()), 150); });
