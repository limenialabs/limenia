// Vanilla EIP-1193 + EIP-6963 discovery. No wallet library. Reads never need a wallet.
// Mainnet 4663 (0x1237) is the default target; testnet 46630 (0xb626) is an explicit choice.
import { getConfig } from './config.js';
import { t } from './i18n.js';
import { $, $$, esc, short, copyText, toast } from './ui.js';
import { popover } from './nav.js';

const CHAINS = { 4663: '0x1237', 46630: '0xb626' };
const providers = new Map();
const state = { status: 'disconnected', account: '', chainId: null, target: 4663, provider: null, msg: '' };
try { const s = Number(localStorage.getItem('limenia.chain')); if (s === 46630) state.target = 46630; } catch {}

window.addEventListener('eip6963:announceProvider', (e) => { const d = e.detail; if (d?.info?.uuid) providers.set(d.info.uuid, d); render(); });
function discover() {
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  if (!providers.size && window.ethereum) providers.set('injected', { info: { uuid: 'injected', name: 'Browser wallet' }, provider: window.ethereum });
}

export const walletState = () => ({ ...state });
const emit = () => { window.dispatchEvent(new CustomEvent('limenia:wallet', { detail: walletState() })); render(); };

async function connect(p) {
  state.status = 'connecting'; state.msg = ''; state.provider = p.provider; emit();
  try {
    const [acc] = await p.provider.request({ method: 'eth_requestAccounts' });
    const cid = await p.provider.request({ method: 'eth_chainId' });
    state.account = acc || ''; state.chainId = parseInt(cid, 16);
    state.status = state.account ? 'connected' : 'disconnected';
    p.provider.on?.('accountsChanged', (a) => { state.account = a?.[0] || ''; state.status = state.account ? 'connected' : 'disconnected'; emit(); });
    p.provider.on?.('chainChanged', (c) => { state.chainId = parseInt(c, 16); emit(); });
  } catch (e) {
    state.status = 'disconnected'; state.msg = e?.code === 4001 ? t('wallet.declined') : t('wallet.error');
  }
  emit();
}

async function switchChain(id) {
  const p = state.provider; if (!p) return;
  const hex = CHAINS[id];
  try { await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }); state.msg = ''; }
  catch (e) {
    if (e?.code === 4902) {
      const c = getConfig().chains?.[String(id)] || {};
      if (c.rpc && c.explorer && c.currency) {
        try {
          await p.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, chainName: c.name, rpcUrls: [c.rpc], blockExplorerUrls: [c.explorer], nativeCurrency: { name: c.currency, symbol: c.currency, decimals: 18 } }] });
          state.msg = '';
        } catch (e2) { state.msg = e2?.code === 4001 ? t('wallet.declined') : t('wallet.error'); }
      } else state.msg = t('wallet.addMissing');
    } else state.msg = e?.code === 4001 ? t('wallet.declined') : t('wallet.error');
  }
  emit();
}

function menuHtml() {
  const tgt = `<div class="note"><span class="micro">${esc(t('wallet.target'))}</span></div>
    <button type="button" role="menuitemradio" aria-checked="${state.target === 4663}" data-w-target="4663">${esc(t('wallet.mainnet'))}</button>
    <button type="button" role="menuitemradio" aria-checked="${state.target === 46630}" data-w-target="46630">${esc(t('wallet.testnet'))}</button>`;
  const msg = state.msg ? `<p class="note" role="status">${esc(state.msg)}</p>` : '';
  if (state.status === 'connected') {
    const wrong = state.chainId !== state.target;
    return `${msg}<p class="note mono">${esc(short(state.account))} · ${esc(String(state.chainId))}</p>
      ${wrong ? `<button type="button" data-w-switch>${esc(t(state.target === 4663 ? 'wallet.switch' : 'wallet.switchTestnet'))}</button>` : ''}
      <button type="button" data-w-copy>${esc(t('wallet.copy'))}</button><div class="sep"></div>${tgt}<div class="sep"></div>
      <button type="button" data-w-disconnect>${esc(t('wallet.disconnect'))}</button>`;
  }
  if (!providers.size) return `<p class="note">${esc(t('wallet.noProvider'))}</p><div class="sep"></div>${tgt}`;
  return `${msg}<p class="note"><span class="micro">${esc(t('wallet.pick'))}</span></p>${[...providers.values()].map((p) => `<button type="button" data-w-pick="${esc(p.info.uuid)}">${p.info.icon && /^data:image\/(png|svg\+xml|webp);/.test(p.info.icon) ? `<img src="${esc(p.info.icon)}" alt="" width="18" height="18">` : ''}<span>${esc(p.info.name)}</span></button>`).join('')}<div class="sep"></div>${tgt}<p class="note">${esc(t('wallet.readOnly'))}</p>`;
}

function render() {
  const label = $('[data-wallet-label]');
  const btns = $$('[data-wallet-btn]');
  const wrong = state.status === 'connected' && state.chainId !== state.target;
  let text = t('wallet.connect');
  if (state.status === 'connecting') text = t('wallet.checking');
  else if (state.status === 'connected') text = wrong ? t('wallet.wrong') : short(state.account);
  if (label) {
    label.textContent = text;
    label.removeAttribute('data-i18n');
    const btn = label.closest('button');
    btn.querySelector('.badge')?.remove();
    if (state.status === 'connected') btn.insertAdjacentHTML('beforeend', `<span class="badge">${state.chainId === 46630 ? 'TESTNET' : esc(String(state.chainId))}</span>`);
  }
  btns.forEach((b) => { b.setAttribute('aria-busy', String(state.status === 'connecting')); if (b.classList.contains('wallet-icon')) b.setAttribute('aria-label', text); });
  const menu = $('[data-wallet-menu]');
  if (menu && !menu.hidden) menu.innerHTML = menuHtml();
}

export function initWallet() {
  const menu = $('[data-wallet-menu]');
  if (!menu) return;
  discover();
  $$('[data-wallet-btn]').forEach((b) => {
    b.addEventListener('click', () => { discover(); menu.innerHTML = menuHtml(); });
    popover(b, menu);
  });
  menu.addEventListener('click', async (e) => {
    const pick = e.target.closest('[data-w-pick]');
    if (pick) { const p = providers.get(pick.dataset.wPick); if (p) { await connect(p); if (state.status === 'connected' && state.chainId !== state.target) await switchChain(state.target); } return; }
    const tg = e.target.closest('[data-w-target]');
    if (tg) { state.target = Number(tg.dataset.wTarget); try { localStorage.setItem('limenia.chain', String(state.target)); } catch {} if (state.status === 'connected' && state.chainId !== state.target) await switchChain(state.target); emit(); return; }
    if (e.target.closest('[data-w-switch]')) return switchChain(state.target);
    if (e.target.closest('[data-w-copy]')) { if (await copyText(state.account)) toast(t('wallet.copied')); return; }
    if (e.target.closest('[data-w-disconnect]')) { state.status = 'disconnected'; state.account = ''; state.provider = null; state.msg = t('wallet.disconnected'); emit(); }
  });
  window.addEventListener('limenia:lang', render);
  render();
}
