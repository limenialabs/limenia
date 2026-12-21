// Hash-chained gate log in this browser. SHA-256 (crypto.subtle) over canonical JSON {i, ts, input_sha, results, prev}.
const KEY = 'limenia.gatelog';
export async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const canon = (e) => JSON.stringify({ i: e.i, ts: e.ts, input_sha: e.input_sha, results: e.results, prev: e.prev });
export function readLog() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }
function writeLog(l) { try { localStorage.setItem(KEY, JSON.stringify(l.slice(-500))); } catch {} }
export async function append({ input, results, verdict, meta = {} }) {
  const log = readLog();
  const last = log[log.length - 1];
  const e = { i: (last?.i ?? 0) + 1, ts: new Date().toISOString(), input_sha: await sha256(input), results: results.map((r) => ({ check: r.check, result: r.result, rule: r.rule })), prev: last?.hash || '0'.repeat(64) };
  e.hash = await sha256(canon(e));
  e.verdict = verdict; Object.assign(e, meta);
  log.push(e); writeLog(log);
  window.dispatchEvent(new CustomEvent('limenia:log', { detail: e }));
  return e;
}
export async function verify() {
  const log = readLog();
  let prev = '0'.repeat(64);
  for (const e of log) {
    if (e.prev !== prev || (await sha256(canon(e))) !== e.hash) return { ok: false, at: e.i, n: log.length };
    prev = e.hash;
  }
  return { ok: true, n: log.length };
}
export function clearLog() { try { localStorage.removeItem(KEY); } catch {} window.dispatchEvent(new CustomEvent('limenia:log')); }
export const today = () => new Date().toISOString().slice(0, 10);
export const attemptsToday = () => readLog().filter((e) => e.ts.slice(0, 10) === today() && !e.owner).length;
export function spentToday() {
  return readLog().filter((e) => e.ts.slice(0, 10) === today() && e.verdict === 'pass' && typeof e.amount === 'number').reduce((s, e) => s + e.amount, 0);
}
