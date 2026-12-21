// Shared boot for every surface: config → i18n → nav/socials → CA slots → wallet → concierge → flashlight.
import { loadConfig } from './config.js';
import { initI18n } from './i18n.js';
import { initNav, renderSocials } from './nav.js';
import { renderCaSlots } from './caslot.js';
import { initWallet } from './wallet.js';
import { initConcierge } from './concierge.js';
import { initFlashlight } from './flashlight.js';

export async function initShell(opts = {}) {
  const cfg = await loadConfig();
  await initI18n();
  // Each step is isolated: a throw in one widget (e.g. an injected wallet provider) must not stop the gate from booting.
  for (const [name, fn] of [['nav', initNav], ['socials', renderSocials], ['ca', renderCaSlots], ['wallet', initWallet], ['concierge', () => initConcierge(opts)], ['flashlight', initFlashlight]]) {
    try { fn(); } catch (e) { console.warn(`[limenia] ${name} init skipped:`, e); }
  }
  window.addEventListener('limenia:lang', () => { renderSocials(); renderCaSlots(); });
  return cfg;
}
