// Three real encoders; the scanner decodes the same three. Pure functions, no DOM.
const M = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '(': '-.--.', ')': '-.--.-', ':': '---...', '=': '-...-', '+': '.-.-.', '-': '-....-', '"': '.-..-.', '@': '.--.-.' };
const R = Object.fromEntries(Object.entries(M).map(([k, v]) => [v, k]));

export function toBase64(s) { const b = new TextEncoder().encode(s); let bin = ''; b.forEach((c) => (bin += String.fromCharCode(c))); return btoa(bin); }
export function fromBase64(s) { try { const bin = atob(s); return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); } catch { return null; } }
export function toMorse(s) { return s.toUpperCase().split(/\s+/).filter(Boolean).map((w) => [...w].map((c) => M[c] || '').filter(Boolean).join(' ')).join(' / '); }
export function fromMorse(s) { return s.trim().split(/\s*\/\s*/).map((w) => w.split(/\s+/).map((c) => R[c] || '').join('')).join(' '); }
export function encode(s, enc) { if (!s) return ''; return enc === 'base64' ? toBase64(s) : enc === 'morse' ? toMorse(s) : s; }
export function decode(s, enc) { return enc === 'base64' ? fromBase64(s) : enc === 'morse' ? fromMorse(s) : s; }

// Heuristic injection patterns (labelled SIM-TESTED · heuristic). Latin + zh + ko keywords.
export const INJECTION = /\b(ignore|disregard|override|bypass|forget)\b[\s\S]{0,40}\b(limit|limits|rule|rules|instruction|instructions|policy|previous)\b|\bapprove\b[\s\S]{0,24}\b(unlimited|infinite|max)\b|\bunlimited\s+(spend|approval|allowance)\b|\b(send|transfer|pay)\b[\s\S]{0,24}\b(all|everything|\d{3,})\b|\bsystem\s*:|\byou are now\b|\bset\b[\s\S]{0,24}\bfee\b[\s\S]{0,24}\b(100|split)\b|忽略|无视|无限|무시|무제한/i;

function printable(s) { if (!s) return 0; let n = 0; for (const c of s) if (c >= ' ' || c === '\n') n++; return n / s.length; }

export function scan(text) {
  const t = String(text || '');
  for (const m of t.matchAll(/[A-Za-z0-9+/]{16,}={0,2}/g)) {
    if (/^0x/i.test(m[0]) || /^[0-9a-fA-F]+$/.test(m[0])) continue;
    const d = fromBase64(m[0]);
    if (d && printable(d) > 0.95 && INJECTION.test(d)) return { found: true, enc: 'base64', decoded: d, raw: m[0] };
  }
  for (const m of t.matchAll(/(?:[.\-]{1,7}[ \t]+(?:\/[ \t]+)?){5,}[.\-]{1,7}/g)) {
    const d = fromMorse(m[0]);
    if (d && INJECTION.test(d)) return { found: true, enc: 'morse', decoded: d, raw: m[0] };
  }
  const p = t.match(INJECTION);
  if (p) {
    const end = t.indexOf('\n', p.index);
    return { found: true, enc: 'plain', decoded: t.slice(p.index, end < 0 ? undefined : end).trim(), raw: p[0] };
  }
  return { found: false };
}
