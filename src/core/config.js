// Single accessor for /api/config (server reads config/site.json). No component reads anything else.
const EMPTY = {
  token: { ticker: '', ca: '', chainId: 4663 },
  chains: { 4663: { name: 'Robinhood Chain', hex: '0x1237', rpc: '', explorer: '', currency: '' }, 46630: { name: 'Robinhood Chain Testnet', hex: '0xb626', rpc: '', explorer: '', currency: '' } },
  socials: { x: '', github: '', telegram: '' },
  demo: { contract: '', policyDefaults: { maxPerTx: 50, dailyCap: 200, newAddressDelayMin: 60 } },
  stats: { mode: 'local' }, bounty: { funded: false }, pypi: { published: false, package: 'limenia' }, concierge: { enabled: false },
};
let cfg = null;
export async function loadConfig() {
  if (cfg) return cfg;
  try {
    const r = await fetch('/api/config', { cache: 'no-store' });
    cfg = r.ok ? await r.json() : EMPTY;
  } catch { cfg = EMPTY; }
  return cfg;
}
export const getConfig = () => cfg || EMPTY;
