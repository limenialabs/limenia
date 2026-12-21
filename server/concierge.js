// Concierge: grounded, short, low effort. Server-side only.
// Keys come from the environment pool and rotate on 429 or 5xx. Nothing about the
// upstream (endpoint, model, request id) leaves this file.
//
// The concierge talks to a private model pool behind an HTTP endpoint that accepts a
// chat-style JSON body and answers with choices[0].message.content. It stays resting
// until CONCIERGE_ENDPOINT, CONCIERGE_MODEL and CONCIERGE_POOL are all set.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEEDED } from './registry.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const POOL = (process.env.CONCIERGE_POOL || '').split(',').map((s) => s.trim()).filter(Boolean);
const ENDPOINT = (process.env.CONCIERGE_ENDPOINT || '').trim();
const MODEL = (process.env.CONCIERGE_MODEL || '').trim();
let cursor = 0;

export function conciergeConfigured() { return POOL.length > 0 && ENDPOINT !== '' && MODEL !== ''; }

function facts() {
  let en = {};
  for (const f of ['dist/i18n/en.json', 'public/i18n/en.json']) {
    try { en = JSON.parse(readFileSync(path.join(ROOT, f), 'utf8')); break; } catch {}
  }
  const pick = Object.entries(en).filter(([k]) => /^(hero|slice|s\.|v\.|q\.|r\.|a\.|wall|attack|py|f\.|limits|faq|label|tag|docs\.)/.test(k));
  const lines = pick.map(([k, v]) => `${k}: ${v}`).join('\n');
  const reg = SEEDED.map((r) => `${r.id} chain ${r.chain} ${r.address} rule ${r.rule} verdict ${r.verdict} label ${r.label} seeded example`).join('\n');
  return `PAGE COPY\n${lines}\n\nREGISTRY (seeded examples for the simulation, not real contracts)\n${reg}`;
}
const FACTS = facts();

const LANG = { en: 'English', 'zh-Hans': 'Simplified Chinese', ko: 'Korean' };

export async function askConcierge({ q, lang, page, address, record }) {
  const system = `You are the LIMENIA concierge on the project website. Answer only from the FACTS below.
If the facts do not cover the question, say "I don't know that from this page." in the reply language.
Never say LIMENIA holds, stores or protects funds. Never call anything audited, proven or guaranteed unless the facts say so. Seeded registry records are examples, say so.
Do not name or describe the software, company, model or infrastructure behind you. You are "the concierge".
Reply in ${LANG[lang]}. At most 120 words, plain sentences, no markdown headings.
Return the answer, then on a final line starting with "NEXT:" one short follow-up question the visitor could ask.

FACTS
${FACTS}`;
  const ctx = `Page: ${page || 'landing'}${address ? `\nAddress in view: ${address}${record ? ` (seeded record ${record.id}, ${record.verdict}, ${record.rule})` : ' (no record)'}` : ''}`;
  let lastErr;
  for (let attempt = 0; attempt < POOL.length; attempt++) {
    const key = POOL[cursor % POOL.length];
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 480,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: `${ctx}\n\nQuestion: ${q}` },
          ],
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (res.status === 429 || (res.status >= 500 && res.status < 600)) { cursor++; continue; }
      if (!res.ok) throw new Error('upstream');
      const data = await res.json();
      const raw = data?.choices?.[0]?.message?.content ?? data?.output_text ?? data?.answer ?? '';
      const text = (typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.map((b) => (typeof b === 'string' ? b : b?.text || '')).join('') : '').trim();
      const [answer, followup = ''] = text.split(/\n?NEXT:\s*/);
      return { answer: answer.trim() || "I don't know that from this page.", followup: followup.trim() };
    } catch (e) {
      lastErr = e;
      const s = e?.status;
      if (s === 429 || (s >= 500 && s < 600) || !s) { cursor++; continue; }
      throw new Error('upstream');
    }
  }
  throw lastErr || new Error('upstream');
}

// Strip URLs, bearer tokens and key-like fragments from anything we return.
export function sanitize(s) {
  return String(s || '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\bBearer\s+\S+/gi, '')
    .replace(/\b(sk|key|req|msg)[-_][A-Za-z0-9_-]{6,}\b/g, '')
    .slice(0, 1200);
}
