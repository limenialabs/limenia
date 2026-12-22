// Concierge: grounded, short, low effort. Server-side only. Studio standard upstream: a pool of
// chat-completions-compatible endpoints, cheap model, reasoning effort low, max_tokens 480.
// Env (first complete set wins, all optional; missing → resting, the page says so):
//   CONCIERGE_ENDPOINT + CONCIERGE_POOL (comma keys) + CONCIERGE_MODEL (comma models)
//   CONCIERGE_POOL entries may also carry their own base: "https://host/v1|key"
//   ASK_BASE / ASK_KEY or ASK_KEY_FILE / ASK_MODELS (+ _2, _3)
// Nothing about the upstream (host, model, key, request id) leaves this file.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const file = (p) => { try { return p ? readFileSync(p, 'utf8').trim() : ''; } catch { return ''; } };
const cleanBase = (b) => String(b || '').trim().replace(/\/+$/, '').replace(/(\/chat\/completions)+$/, '');
const okBase = (b) => /^https?:\/\//.test(b) || (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(b) && env.NODE_ENV !== 'production');

function buildPool() {
  const out = [];
  const models = String(env.CONCIERGE_MODEL || env.CONCIERGE_MODELS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ep = cleanBase(env.CONCIERGE_ENDPOINT);
  for (const raw of String(env.CONCIERGE_POOL || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const [a, b] = raw.includes('|') ? raw.split('|') : [ep, raw];
    const base = cleanBase(a);
    if (okBase(base) && b && models.length) out.push({ base, key: b.trim(), models });
  }
  for (const k of ['', '_2', '_3']) {
    const base = cleanBase(env['ASK_BASE' + k]), key = file(env['ASK_KEY_FILE' + k]) || String(env['ASK_KEY' + k] || '').trim();
    const m = String(env['ASK_MODELS' + k] || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (okBase(base) && key && m.length) out.push({ base, key, models: m });
  }
  return out;
}
const POOL = buildPool();
const MAX_TOKENS = 480, TIMEOUT = 15000;
let cursor = 0;

export function conciergeConfigured() { return POOL.length > 0; }

// every host, model id and key in the pool is a word that must never reach a visitor
const squash = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}_]+/gu, '');
const HIDDEN = POOL.flatMap((p) => { let host = ''; try { host = new URL(p.base).hostname; } catch {} return [host, p.key, ...p.models, ...p.models.map((m) => m.split('/').pop())]; })
  .map(squash).filter((w) => w.length >= 4);

function pageFacts() {
  let en = {};
  for (const f of ['dist/i18n/en.json', 'public/i18n/en.json']) { try { en = JSON.parse(readFileSync(path.join(ROOT, f), 'utf8')); break; } catch {} }
  return Object.entries(en).filter(([k]) => /^(hero|slice|s\.|v\.|q\.|r\.|a\.|wall|attack|py|limits|faq|label|tag|docs\.|ct\.)/.test(k)).map(([k, v]) => `${k}: ${v}`).join('\n');
}
const FACTS = pageFacts();
const LANG = { en: 'English', 'zh-Hans': 'Simplified Chinese', ko: 'Korean' };

export async function askConcierge({ q, lang, page, address, record, live }) {
  const system = `You are the LIMENIA concierge on the project website. Answer only from the FACTS and LIVE data below.
If they do not cover the question, say "I don't know that from this page." in the reply language.
Never say LIMENIA holds, stores or protects funds. Never call anything audited, proven or guaranteed. Never promise a bounty above the live pool balance.
Do not name or describe the software, company, model or infrastructure behind you. You are "the concierge".
Reply in ${LANG[lang]}. At most 120 words, plain sentences, no markdown headings.
Return the answer, then on a final line starting with "NEXT:" one short follow-up question the visitor could ask.

FACTS
${FACTS}

LIVE
${live || 'none'}`;
  const ctx = `Page: ${page || 'landing'}${address ? `\nAddress in view: ${address}${record ? ` (evidence ${record.id}: ${record.verdict}, ${record.rule}, block ${record.block})` : ' (no evidence record)'}` : ''}`;
  let lastErr = new Error('upstream');
  for (let n = 0; n < POOL.length; n++) {
    const p = POOL[(cursor + n) % POOL.length];
    for (const model of p.models) {
      const ac = new AbortController(); const to = setTimeout(() => ac.abort(), TIMEOUT);
      try {
        const r = await fetch(`${p.base}/chat/completions`, {
          method: 'POST', signal: ac.signal, redirect: 'error',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` },
          body: JSON.stringify({ model, stream: false, max_tokens: MAX_TOKENS, temperature: 0.2, reasoning_effort: 'low',
            messages: [{ role: 'system', content: system }, { role: 'user', content: `${ctx}\n\nQuestion: ${q}` }] }),
        });
        if (!r.ok) { lastErr = new Error('upstream ' + r.status); console.warn('[concierge] upstream status', r.status); continue; }
        const j = await r.json();
        const text = String(j?.choices?.[0]?.message?.content || '').trim();
        if (!text) { lastErr = new Error('empty'); continue; }
        cursor = (cursor + n) % POOL.length;
        const [answer, followup = ''] = text.split(/\n?NEXT:\s*/);
        return { answer: answer.trim(), followup: followup.trim() };
      } catch (e) { lastErr = e; console.warn('[concierge] upstream error', e?.name || 'error'); }
      finally { clearTimeout(to); }
    }
  }
  throw lastErr;
}

// Strip vendor / model / infra names, pool words, URLs and key-like fragments from anything we return.
const DENY = /\b(large language model|language model|LLM)\b/gi;
export function sanitize(s) {
  let out = String(s || '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\b(sk|key|req|msg)[-_][A-Za-z0-9_-]{6,}\b/g, '')
    .replace(DENY, 'the concierge');
  if (HIDDEN.length) out = out.split(/(\s+)/).filter((w) => !HIDDEN.some((h) => squash(w).includes(h))).join('');
  return out.slice(0, 1200);
}
