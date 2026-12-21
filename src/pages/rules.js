// The rule catalogue shown on /docs and /verify. Mirrors src/demo/engine.js.
export const RULES = [
  { check: 'provenance', rule: 'recentInjection', verdict: 'stop', label: 'SIM-TESTED' },
  { check: 'provenance', rule: 'noRecipient', verdict: 'stop', label: 'SIM-TESTED' },
  { check: 'provenance', rule: 'untrustedRecipient', verdict: 'hold', label: 'SIM-TESTED' },
  { check: 'provenance', rule: 'allowlistedRecipient', verdict: 'pass', label: 'SIM-TESTED' },
  { check: 'contract', rule: 'feeSplitLocked', verdict: 'pass', label: 'PLANNED' },
  { check: 'contract', rule: 'agentAllowanceBounded', verdict: 'hold', label: 'PLANNED' },
  { check: 'contract', rule: 'keeperCapHolds', verdict: 'pass', label: 'PLANNED' },
  { check: 'policy', rule: 'noUnlimitedApprove', verdict: 'stop', label: 'SIM-TESTED' },
  { check: 'policy', rule: 'maxPerTx', verdict: 'stop', label: 'SIM-TESTED' },
  { check: 'policy', rule: 'dailyCap', verdict: 'stop', label: 'SIM-TESTED' },
  { check: 'policy', rule: 'newAddressDelay', verdict: 'hold', label: 'SIM-TESTED' },
  { check: 'policy', rule: 'withinPolicy', verdict: 'pass', label: 'SIM-TESTED' },
];
export const labelKey = (l) => (l === 'PLANNED' ? 'label.planned' : l === 'SOLVER-PROVEN' ? 'label.solver' : 'label.sim');
export const labelClass = (l) => (l === 'PLANNED' ? 'planned' : 'sim');
