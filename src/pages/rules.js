// The rule catalogue shown on /docs and /verify. Mirrors src/demo/engine.js (provenance, policy) and server/chain.js (contract).
export const RULES = [
  { check: 'provenance', rule: 'recentInjection', verdict: 'stop', label: 'SIM-TESTED' },
  { check: 'provenance', rule: 'noRecipient', verdict: 'stop', label: 'SIM-TESTED' },
  { check: 'provenance', rule: 'untrustedRecipient', verdict: 'hold', label: 'SIM-TESTED' },
  { check: 'provenance', rule: 'allowlistedRecipient', verdict: 'pass', label: 'SIM-TESTED' },
  { check: 'contract', rule: 'noCode', verdict: 'pass', label: 'LIVE RPC', key: 'r.code' },
  { check: 'contract', rule: 'blacklistPresent', verdict: 'stop', label: 'LIVE RPC', key: 'r.blacklist' },
  { check: 'contract', rule: 'proxyUpgradeable', verdict: 'hold', label: 'LIVE RPC', key: 'r.proxy' },
  { check: 'contract', rule: 'mintPresent', verdict: 'hold', label: 'LIVE RPC', key: 'r.mint' },
  { check: 'contract', rule: 'ownerCanPause', verdict: 'hold', label: 'LIVE RPC', key: 'r.pause' },
  { check: 'contract', rule: 'ownerKey', verdict: 'hold', label: 'LIVE RPC' },
  { check: 'contract', rule: 'supplyReadable', verdict: 'pass', label: 'LIVE RPC', key: 'r.supply' },
  { check: 'contract', rule: 'codeClean', verdict: 'pass', label: 'LIVE RPC' },
  { check: 'contract', rule: 'rpcUnavailable', verdict: 'hold', label: 'LIVE RPC' },
  { check: 'policy', rule: 'noUnlimitedApprove', verdict: 'stop', label: 'SIM-TESTED' },
  { check: 'policy', rule: 'maxPerTx', verdict: 'stop', label: 'SIM-TESTED' },
  { check: 'policy', rule: 'dailyCap', verdict: 'stop', label: 'SIM-TESTED' },
  { check: 'policy', rule: 'newAddressDelay', verdict: 'hold', label: 'SIM-TESTED' },
  { check: 'policy', rule: 'withinPolicy', verdict: 'pass', label: 'SIM-TESTED' },
];
export const labelKey = (l) => (l === 'LIVE RPC' ? 'label.live' : 'label.sim');
export const labelClass = (l) => (l === 'LIVE RPC' ? 'live' : 'sim');
