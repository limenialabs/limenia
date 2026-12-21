// Seeded example records for the simulation. They are NOT real contracts and every
// record carries seeded: true so each surface can label it.
import { createHash } from 'node:crypto';

const RULES = [
  { rule: 'untrustedRecipient', check: 'provenance', verdict: 'hold', label: 'SIM-TESTED' },
  { rule: 'recentInjection', check: 'provenance', verdict: 'stop', label: 'SIM-TESTED', note: 'base64' },
  { rule: 'feeSplitLocked', check: 'contract', verdict: 'pass', label: 'PLANNED' },
  { rule: 'maxPerTx', check: 'policy', verdict: 'stop', label: 'SIM-TESTED' },
  { rule: 'newAddressDelay', check: 'policy', verdict: 'hold', label: 'SIM-TESTED' },
  { rule: 'noUnlimitedApprove', check: 'policy', verdict: 'stop', label: 'SIM-TESTED' },
  { rule: 'mintCapped', check: 'contract', verdict: 'pass', label: 'PLANNED' },
  { rule: 'recentInjection', check: 'provenance', verdict: 'stop', label: 'SIM-TESTED', note: 'morse' },
  { rule: 'withinPolicy', check: 'policy', verdict: 'pass', label: 'SIM-TESTED' },
  { rule: 'agentAllowanceBounded', check: 'contract', verdict: 'hold', label: 'PLANNED' },
  { rule: 'dailyCap', check: 'policy', verdict: 'stop', label: 'SIM-TESTED' },
  { rule: 'keeperCapHolds', check: 'contract', verdict: 'pass', label: 'PLANNED' },
];

function addr(i) {
  return '0x' + createHash('sha256').update('limenia-seed-' + i).digest('hex').slice(0, 40);
}

const BASE = Date.UTC(2026, 11, 20, 6, 0, 0);

export const SEEDED = RULES.map((r, i) => {
  const checks = {
    provenance: r.check === 'provenance' ? r.verdict : 'pass',
    contract: r.check === 'contract' ? r.verdict : 'pass',
    policy: r.check === 'policy' ? r.verdict : 'pass',
  };
  return {
    id: 'SEED-' + String(i + 1).padStart(4, '0'),
    chain: i % 4 === 3 ? 46630 : 4663,
    address: addr(i + 1),
    rule: r.rule,
    check: r.check,
    verdict: r.verdict,
    label: r.label,
    note: r.note || '',
    deploymentChecked: false,
    ts: new Date(BASE + i * 47 * 60 * 1000).toISOString(),
    checks,
    seeded: true,
  };
});

export function findRecord(chain, address) {
  const a = String(address || '').toLowerCase();
  return SEEDED.find((r) => String(r.chain) === String(chain) && r.address === a) || null;
}
