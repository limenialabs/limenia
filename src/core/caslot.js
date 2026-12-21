// CA + ticker slot. One component, three places (hero, docs/contracts, footer), one config object.
// Prelaunch: no ticker spelling is rendered anywhere.
import { t } from './i18n.js';
import { getConfig } from './config.js';
import { copyText, toast, esc, short } from './ui.js';

const EXT = '<svg viewBox="0 0 14 14" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="4" cy="10" r="1.2"/><circle cx="7" cy="7" r="1.2"/><circle cx="10" cy="4" r="1.6"/><circle cx="6" cy="3" r=".9"/><circle cx="11" cy="8" r=".9"/></svg>';

export function renderCaSlots() {
  const c = getConfig();
  const ca = c.token?.ca || '';
  const ticker = c.token?.ticker || '';
  const chain = c.chains?.[String(c.token?.chainId || 4663)] || {};
  const explorer = ca && chain.explorer ? chain.explorer.replace(/\/+$/, '') + '/address/' + ca : '';
  document.querySelectorAll('[data-ca-slot]').forEach((el) => {
    el.classList.add('ca-slot');
    if (!ca) {
      el.dataset.state = 'empty';
      el.innerHTML = `<span class="ca-t">${esc(t('ca.token'))}</span><span class="ca-v">${esc(t('ca.revealed'))}</span><button type="button" class="ca-copy" aria-disabled="true" aria-label="${esc(t('ca.copyLabel'))}">${esc(t('ca.copy'))}</button>`;
      return;
    }
    el.dataset.state = 'filled';
    el.innerHTML = `<span class="ca-t">${ticker ? '$' + esc(ticker) : esc(t('ca.token'))}</span><span class="ca-v" title="${esc(ca)}">${esc(short(ca))}</span><button type="button" class="ca-copy" aria-label="${esc(t('ca.copyLabel'))}">${esc(t('ca.copy'))}</button><a class="ca-x" ${explorer ? `href="${esc(explorer)}"` : 'hidden'} target="_blank" rel="noopener noreferrer" aria-label="${esc(t('ca.explorer'))}">${EXT}</a>`;
    el.querySelector('.ca-copy').addEventListener('click', async () => { if (await copyText(ca)) toast(t('ca.copied')); });
  });
}
