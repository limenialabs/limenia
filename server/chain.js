// Read-only chain access for LIMENIA (no keys, no signing, no transactions).
// Robinhood Chain mainnet 4663 + testnet 46630 over public JSON-RPC, server-side only: the RPC URL never leaves this file.
// Env overrides: RPC_4663, RPC_46630 (kept server-side; never echoed in any response).
import { createHash } from 'node:crypto';
import { readFile, appendFile, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const RPC = {
  4663: process.env.RPC_4663 || 'https://rpc.mainnet.chain.robinhood.com',
  46630: process.env.RPC_46630 || 'https://rpc.testnet.chain.robinhood.com',
};
const CHAIN_HEX = { 4663: '0x1237', 46630: '0xb626' };
export const EXPLORER = { 4663: 'https://robinhoodchain.blockscout.com', 46630: 'https://explorer.testnet.chain.robinhood.com' };
export const CHAIN_NAME = { 4663: 'Robinhood Chain', 46630: 'Robinhood Chain Testnet' };

// shared studio rails (TAVOLIA, already deployed and funded; LIMENIA deploys nothing)
export const RAILS = {
  sliceClaim: { address: '0xbdfda35a9ad5d5187aa42ac162faa332f390fe39', name: 'SliceClaim', role: 'Challenger epoch claim rail: the funded pool' },
  answerEscrow: { address: '0xca2402fc4c50b1617d8d70c2cc495945ea5e2723', name: 'AnswerEscrow', role: 'Bounty escrow and answer receipts; forwards only to SliceClaim' },
};

let rid = 0;
async function rpc(chain, method, params = [], timeoutMs = 8000) {
  const url = RPC[chain]; if (!url) throw new Error('chain');
  const ac = new AbortController(); const to = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rid, method, params }), signal: ac.signal });
    if (!r.ok) throw new Error('rpc http ' + r.status);
    const j = await r.json();
    if (j.error) throw new Error('rpc ' + (j.error.code ?? '') );
    return j.result;
  } finally { clearTimeout(to); }
}
const call = (chain, to, data, tag) => rpc(chain, 'eth_call', [{ to, data }, tag]).catch(() => null);
const word = (hex, i = 0) => (hex && hex.length >= 2 + 64 * (i + 1) ? '0x' + hex.slice(2 + 64 * i, 2 + 64 * (i + 1)) : null);
const big = (hex) => (hex && hex !== '0x' ? BigInt(hex).toString() : null);
const addrOf = (w) => (w ? '0x' + w.slice(-40) : null);
const ZERO = '0x0000000000000000000000000000000000000000';
export const ethStr = (wei) => { if (wei == null) return null; const w = BigInt(wei); const i = w / 10n ** 18n, f = (w % 10n ** 18n).toString().padStart(18, '0').slice(0, 6).replace(/0+$/, ''); return f ? `${i}.${f}` : `${i}`; };

async function head(chain) {
  const [cid, bn] = await Promise.all([rpc(chain, 'eth_chainId'), rpc(chain, 'eth_blockNumber')]);
  if (cid !== CHAIN_HEX[chain]) throw new Error('wrong chain');
  return { block: Number(BigInt(bn)), tag: bn };
}

// ---------- rails ----------
let railsCache = null, railsAt = 0, lastGood = null;
export async function readRails() {
  if (railsCache && Date.now() - railsAt < 15000) return railsCache;
  const S = RAILS.sliceClaim.address, A = RAILS.answerEscrow.address;
  try {
    const { block, tag } = await head(4663);
    const [codeS, codeA, balS, balA, avail, reserved, day, receiptsS, issued, redeemed, perMin, maxMin, vault, answered, answeredWei, receiptsA, maxPerCall] = await Promise.all([
      rpc(4663, 'eth_getCode', [S, tag]), rpc(4663, 'eth_getCode', [A, tag]), rpc(4663, 'eth_getBalance', [S, tag]), rpc(4663, 'eth_getBalance', [A, tag]),
      call(4663, S, '0x8c121295', tag), call(4663, S, '0x67b872ed', tag), call(4663, S, '0xea018735', tag), call(4663, S, '0x7f038f3c', tag),
      call(4663, S, '0x257d43a6', tag), call(4663, S, '0xdc4cabdf', tag), call(4663, S, '0xb9c10b25', tag), call(4663, S, '0xe9b4bd0d', tag),
      call(4663, A, '0x53313099', tag), call(4663, A, '0xcf52f445', tag), call(4663, A, '0x74f57bc0', tag), call(4663, A, '0x7f038f3c', tag), call(4663, A, '0xb281671e', tag),
    ]);
    let snap = null;
    if (day) {
      const d = await call(4663, S, '0x70d0e9ea' + day.slice(2).padStart(64, '0'), tag);
      if (d) { const root = word(d, 0); snap = { utcDay: Number(BigInt(day)), root: root && /^0x0+$/.test(root) ? null : root, publishedAt: word(d, 2) ? Number(BigInt(word(d, 2))) || null : null }; }
    }
    const bytes = (c) => (c && c !== '0x' ? (c.length - 2) / 2 : 0);
    const sliceLive = bytes(codeS) > 0 && balS != null, escrowLive = bytes(codeA) > 0 && balA != null;
    const out = {
      ok: true, chainId: 4663, network: CHAIN_NAME[4663], block, readAt: new Date().toISOString(), explorer: EXPLORER[4663], source: 'LIVE RPC',
      rails: [
        { key: 'sliceClaim', ...RAILS.sliceClaim, label: sliceLive ? 'LIVE MAINNET' : 'NOT FOUND', codeBytes: bytes(codeS), codeSha256: codeS && codeS !== '0x' ? createHash('sha256').update(codeS).digest('hex') : null,
          balanceWei: big(balS), balanceEth: ethStr(big(balS)),
          reads: { availableBackingWei: big(avail), reservedBackingWei: big(reserved), currentUtcDay: day ? Number(BigInt(day)) : null, todaySnapshot: snap,
            receiptCount: big(receiptsS), voucherMinutesIssued: big(issued), voucherMinutesRedeemed: big(redeemed), backingWeiPerMinute: big(perMin), maxSliceMinutesPerWallet: big(maxMin) } },
        { key: 'answerEscrow', ...RAILS.answerEscrow, label: escrowLive ? 'LIVE MAINNET' : 'NOT FOUND', codeBytes: bytes(codeA), codeSha256: codeA && codeA !== '0x' ? createHash('sha256').update(codeA).digest('hex') : null,
          balanceWei: big(balA), balanceEth: ethStr(big(balA)),
          reads: { sliceClaimVault: addrOf(vault), forwardsToSliceClaim: addrOf(vault) === S, answeredCount: big(answered), totalAnsweredWei: big(answeredWei), receiptCount: big(receiptsA), maxAnswerWeiPerCall: big(maxPerCall) } },
      ],
      pool: { address: S, balanceWei: big(balS), balanceEth: ethStr(big(balS)), note: 'Bounties and epoch claims come from this pool only and never exceed its live balance.' },
      notRead: ['owner/admin keys (these rails expose no owner getter)', 'per-wallet claim state (needs a wallet address)'],
    };
    railsCache = out; railsAt = Date.now(); lastGood = out;
    return out;
  } catch (e) {
    return { ok: false, chainId: 4663, source: 'LIVE RPC', error: 'The chain did not answer. Nothing was read.', readAt: new Date().toISOString(),
      lastGood: lastGood ? { block: lastGood.block, readAt: lastGood.readAt, pool: lastGood.pool } : null,
      rails: Object.entries(RAILS).map(([key, r]) => ({ key, ...r, label: 'UNREAD' })) };
  }
}

// ---------- contract check: bytecode selector scan (read-only) ----------
const SEL = {
  mint: ['40c10f19', 'a0712d68'], pause: ['8456cb59'], blacklist: ['f9f92be4', 'fe575a87', '9cfe42da'], upgrade: ['3659cfe6', '4f1ef286'],
  owner: ['8da5cb5b'], totalSupply: ['18160ddd'], decimals: ['313ce567'], symbol: ['95d89b41'],
};
const SLOT_IMPL = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const SLOT_BEACON = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const has = (code, k) => SEL[k].some((s) => code.includes('63' + s));
const ORDER = { pass: 0, hold: 1, stop: 2 };

export async function checkContract(chain, address) {
  chain = Number(chain); address = String(address).toLowerCase();
  if (!RPC[chain] || !/^0x[0-9a-f]{40}$/.test(address)) throw Object.assign(new Error('input'), { status: 400 });
  const { block, tag } = await head(chain);
  const [code, bal] = await Promise.all([rpc(chain, 'eth_getCode', [address, tag]), rpc(chain, 'eth_getBalance', [address, tag])]);
  const base = { chain, network: CHAIN_NAME[chain], address, block, readAt: new Date().toISOString(), label: 'LIVE RPC', balanceWei: big(bal), balanceEth: ethStr(big(bal)) };
  if (!code || code === '0x') {
    const r = { result: 'pass', rule: 'noCode', key: 's.noCode', vars: { block } };
    return { ...base, code: { present: false, bytes: 0, sha256: null }, findings: [r], contract: r, token: null, proxy: null };
  }
  let scanCode = code.toLowerCase(), proxy = null;
  const [impl, beacon] = await Promise.all([rpc(chain, 'eth_getStorageAt', [address, SLOT_IMPL, tag]).catch(() => null), rpc(chain, 'eth_getStorageAt', [address, SLOT_BEACON, tag]).catch(() => null)]);
  const implAddr = impl && BigInt(impl) !== 0n ? addrOf(impl) : null, beaconAddr = beacon && BigInt(beacon) !== 0n ? addrOf(beacon) : null;
  if (implAddr || beaconAddr) {
    proxy = { standard: 'EIP-1967', implementation: implAddr, beacon: beaconAddr, implementationScanned: false };
    if (implAddr) { const ic = await rpc(chain, 'eth_getCode', [implAddr, tag]).catch(() => null); if (ic && ic !== '0x') { scanCode += ic.toLowerCase(); proxy.implementationScanned = true; } }
  }
  const F = [];
  if (has(scanCode, 'blacklist')) F.push({ result: 'stop', rule: 'blacklistPresent', key: 's.blacklistPresent' });
  if (proxy || has(scanCode, 'upgrade')) F.push({ result: 'hold', rule: 'proxyUpgradeable', key: 's.proxyUpgradeable', vars: { impl: proxy?.implementation || '' } });
  if (has(scanCode, 'mint')) F.push({ result: 'hold', rule: 'mintPresent', key: 's.mintPresent' });
  if (has(scanCode, 'pause')) F.push({ result: 'hold', rule: 'ownerCanPause', key: 's.ownerCanPause' });
  let owner = null;
  if (has(scanCode, 'owner')) { const o = await call(chain, address, '0x8da5cb5b', tag); owner = o ? addrOf(word(o, 0)) : null; if (owner && owner !== ZERO) F.push({ result: 'hold', rule: 'ownerKey', key: 's.ownerKey', vars: { owner } }); }
  let token = null;
  if (has(scanCode, 'totalSupply')) {
    const [ts, dec, sym] = await Promise.all([call(chain, address, '0x18160ddd', tag), has(scanCode, 'decimals') ? call(chain, address, '0x313ce567', tag) : null, has(scanCode, 'symbol') ? call(chain, address, '0x95d89b41', tag) : null]);
    let symbol = null;
    try { if (sym && sym.length >= 194) { const len = Number(BigInt(word(sym, 1))); symbol = Buffer.from(sym.slice(130, 130 + len * 2), 'hex').toString('utf8').replace(/[^\x20-\x7e]/g, '').slice(0, 16) || null; } } catch {}
    token = { totalSupply: big(word(ts, 0)), decimals: dec ? Number(BigInt(word(dec, 0))) : null, symbol, supplyReadable: ts != null };
    F.push({ result: 'pass', rule: 'supplyReadable', key: 's.supplyReadable', vars: { supply: token.totalSupply ?? '?' }, info: true });
  }
  const decisive = F.filter((f) => !f.info).sort((a, b) => ORDER[b.result] - ORDER[a.result])[0] || { result: 'pass', rule: 'codeClean', key: 's.codeClean', vars: { block } };
  return { ...base, code: { present: true, bytes: (code.length - 2) / 2, sha256: createHash('sha256').update(code).digest('hex') }, findings: F, contract: decisive, token, proxy, owner };
}

// ---------- evidence store: append-only JSONL, sha256 hash chain ----------
export function createEvidence(file) {
  let recs = [];
  try { if (existsSync(file)) recs = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { recs = []; }
  const digest = (r) => createHash('sha256').update(JSON.stringify({ ...r, hash: undefined })).digest('hex');
  let queue = Promise.resolve();
  return {
    all: () => recs,
    find: (chain, address) => recs.filter((r) => String(r.chain) === String(chain) && r.address === String(address).toLowerCase()),
    add(check, source) {
      const job = queue.then(async () => {
        const prev = recs.length ? recs[recs.length - 1].hash : '0'.repeat(64);
        const rec = { i: recs.length + 1, id: 'ev-' + (recs.length + 1).toString().padStart(5, '0'), source, ...check, verdict: check.contract.result, rule: check.contract.rule, prev };
        rec.hash = digest(rec);
        await mkdir(path.dirname(file), { recursive: true });
        await appendFile(file, JSON.stringify(rec) + '\n');
        recs.push(rec);
        return rec;
      });
      queue = job.catch(() => {});
      return job;
    },
    verify() {
      let prev = '0'.repeat(64);
      for (const r of recs) { if (r.prev !== prev || digest(r) !== r.hash) return { ok: false, at: r.i, n: recs.length }; prev = r.hash; }
      return { ok: true, n: recs.length, head: prev };
    },
  };
}
