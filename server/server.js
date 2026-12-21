// LIMENIA web service. One Node process: static site, public API, concierge, private admin.
// No framework. Env: PORT, NODE_ENV, ADMIN_PASSWORD, CONCIERGE_ENDPOINT, CONCIERGE_POOL, CONCIERGE_MODEL.
import http from 'node:http';
import { readFile, writeFile, rename, stat, mkdir } from 'node:fs/promises';
import { readFileSync, existsSync } from 'node:fs';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEEDED, findRecord } from './registry.js';
import { askConcierge, conciergeConfigured, sanitize } from './concierge.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const CONFIG_FILE = path.join(ROOT, 'config', 'site.json');
const STATE_FILE = path.join(ROOT, 'data', 'state.json');
const PORT = Number(process.env.PORT || 8787);
const PROD = process.env.NODE_ENV === 'production';
const MODES = ['LIVE', 'MAINTENANCE', 'DEVELOPMENT'];
const BOOT = Date.now();

// ---------- state ----------
let mode = 'DEVELOPMENT';
try { mode = JSON.parse(readFileSync(STATE_FILE, 'utf8')).mode || mode; } catch {}
if (PROD) mode = 'MAINTENANCE'; // production always boots closed; the operator opens it from /admin
if (!MODES.includes(mode)) mode = 'MAINTENANCE';

async function saveState() {
  await mkdir(path.dirname(STATE_FILE), { recursive: true });
  await writeFile(STATE_FILE, JSON.stringify({ mode, at: new Date().toISOString() }, null, 2));
}

async function readConfig() { return JSON.parse(await readFile(CONFIG_FILE, 'utf8')); }
async function writeConfig(cfg) {
  const tmp = CONFIG_FILE + '.tmp';
  await writeFile(tmp, JSON.stringify(cfg, null, 2) + '\n');
  await rename(tmp, CONFIG_FILE);
}

function publicConfig(c) {
  return {
    token: { ticker: c.token.ticker, ca: c.token.ca, chainId: c.token.chainId },
    chains: c.chains,
    socials: { x: c.socials.x, github: c.socials.github, telegram: c.socials.telegram },
    demo: c.demo,
    stats: c.stats,
    bounty: c.bounty.funded && c.bounty.rulesUrl
      ? { funded: true, wallet: c.bounty.wallet, rulesUrl: c.bounty.rulesUrl, multiplier: c.bounty.multiplier }
      : { funded: false },
    pypi: c.pypi,
    concierge: { enabled: !!c.concierge.enabled },
  };
}

// ---------- helpers ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp',
};

function baseHeaders(nonce) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'${nonce ? ` 'nonce-${nonce}'` : ''}; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
  };
}

function send(res, status, body, headers = {}) {
  const h = { ...baseHeaders(headers.__nonce), ...headers };
  delete h.__nonce;
  if (mode !== 'LIVE') h['X-Robots-Tag'] = 'noindex, nofollow';
  res.writeHead(status, h);
  res.end(body);
}
function json(res, status, obj, extra = {}) {
  send(res, status, JSON.stringify(obj), { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', ...extra });
}
function readBody(req, limit = 8192) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
function ip(req) { return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?'; }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const b = buckets.get(key) || { n: 0, t: now };
  if (now - b.t > windowMs) { b.n = 0; b.t = now; }
  b.n++; buckets.set(key, b);
  return b.n > max;
}

async function serveFile(res, file, { status = 200, cache } = {}) {
  try {
    const st = await stat(file);
    if (!st.isFile()) throw new Error('nf');
    const ext = path.extname(file);
    const body = await readFile(file);
    const immutable = file.includes(path.join(DIST, 'assets')) || file.includes(path.join(DIST, 'fonts'));
    send(res, status, body, {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': cache || (ext === '.html' || ext === '.json' ? 'no-cache' : immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=3600'),
    });
    return true;
  } catch { return false; }
}

// ---------- maintenance page (self-contained, no admin link) ----------
async function maintenancePage(res) {
  const cfg = await readConfig().catch(() => null);
  const ca = cfg?.token?.ca || '';
  const ticker = cfg?.token?.ticker || '';
  const nonce = randomBytes(12).toString('base64');
  const slot = ca
    ? `<span class="t">$${esc(ticker)}</span><span class="m">${esc(ca.slice(0, 6) + '…' + ca.slice(-4))}</span>`
    : `<span class="t" data-k="token">TOKEN</span><span class="m" data-k="revealed">Revealed at launch</span>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>LIMENIA · Closed for maintenance</title>
<style>
@font-face{font-family:"Instrument Sans";src:url(/fonts/instrument-sans-latin.woff2) format("woff2");font-weight:400 700;font-display:swap}
@font-face{font-family:"Spline Sans Mono";src:url(/fonts/spline-sans-mono-latin-400.woff2) format("woff2");font-display:swap}
html,body{margin:0;background:#050505;color:#EDEDE8;font-family:"Instrument Sans",system-ui,sans-serif}
main{min-height:100svh;display:grid;place-items:center;padding:24px;box-sizing:border-box;text-align:center}
h1{font-weight:400;letter-spacing:-.025em;font-size:clamp(1.875rem,1.35rem + 2.2vw,3rem);margin:0 0 12px;text-wrap:balance}
p{color:#BDBDB7;margin:0 auto 28px;max-width:40ch;line-height:1.6}
.sill{height:6px;margin:32px auto;max-width:720px;background:radial-gradient(circle,#F3F3EF 1.1px,transparent 1.6px) 0 0/6px 6px repeat-x}
.ca{display:inline-flex;gap:12px;align-items:center;height:40px;padding:0 14px;border:1px solid #363636;border-radius:4px;font-family:"Spline Sans Mono",monospace;font-size:.875rem;color:#BDBDB7}
.ca .t{color:#EDEDE8;letter-spacing:.12em}
nav{display:flex;gap:8px;justify-content:center;margin-top:28px}
button{font:inherit;color:#BDBDB7;background:none;border:1px solid #222;border-radius:4px;min-height:44px;min-width:44px;padding:0 12px;cursor:pointer}
button[aria-pressed=true]{color:#FAFAF6;border-color:#363636}
button:focus-visible{outline:2px solid #FAFAF6;outline-offset:2px}
</style></head><body><main><div>
<div aria-hidden="true" style="font:500 15px/1 'Instrument Sans';letter-spacing:.22em;margin-bottom:40px">LIMENIA</div>
<h1 data-k="title">The gate is closed for maintenance.</h1>
<p data-k="body">Back soon. Nothing you saved in this browser is lost.</p>
<div class="sill" aria-hidden="true"></div>
<div class="ca">${slot}</div>
<nav aria-label="Language"><button data-l="en">English</button><button data-l="zh-Hans">中文</button><button data-l="ko">한국어</button></nav>
</div></main>
<script nonce="${nonce}">
const D={en:{title:"The gate is closed for maintenance.",body:"Back soon. Nothing you saved in this browser is lost.",token:"TOKEN",revealed:"Revealed at launch"},
"zh-Hans":{title:"这道门正在维护，暂时关闭。",body:"很快回来。你在这个浏览器里保存的内容不会丢失。",token:"代币",revealed:"上线时公布"},
ko:{title:"점검 중이라 게이트가 닫혀 있습니다.",body:"곧 돌아옵니다. 이 브라우저에 저장한 내용은 사라지지 않습니다.",token:"토큰",revealed:"출시 때 공개"}};
function set(l){if(!D[l])l="en";document.documentElement.lang=l;document.querySelectorAll("[data-k]").forEach(e=>{e.textContent=D[l][e.dataset.k]});
document.querySelectorAll("[data-l]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.l===l));try{localStorage.setItem("limenia.lang",l)}catch(e){}}
document.querySelectorAll("[data-l]").forEach(b=>b.addEventListener("click",()=>set(b.dataset.l)));
let l="en";try{l=new URLSearchParams(location.search).get("lang")||localStorage.getItem("limenia.lang")||"en"}catch(e){}set(l);
</script></body></html>`;
  send(res, 503, html, { 'Content-Type': TYPES['.html'], 'Retry-After': '3600', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', __nonce: nonce });
}

// ---------- evidence SSR ----------
async function evidencePage(res, chain, address) {
  const tpl = await readFile(path.join(DIST, 'c', 'index.html'), 'utf8').catch(() => null);
  if (!tpl) return send(res, 500, 'build missing', { 'Content-Type': 'text/plain' });
  const valid = /^0x[0-9a-fA-F]{40}$/.test(address) && (chain === '4663' || chain === '46630');
  const rec = valid ? findRecord(chain, address) : null;
  const net = chain === '46630' ? 'Robinhood Chain Testnet (46630)' : 'Robinhood Chain (4663)';
  let text;
  if (!valid) {
    text = `<h1 class="ev-h1">Not a valid address</h1><p>Use /c/4663/0x… or /c/46630/0x… with a 40-character hex address.</p>`;
  } else if (!rec) {
    text = `<p class="ev-kicker mono">${esc(net)}</p><h1 class="ev-h1 mono">${esc(address.toLowerCase())}</h1>
<p data-i18n="ev.none">No record for this address. Nothing was checked here, so nothing is established.</p>`;
  } else {
    const rows = ['provenance', 'contract', 'policy'].map((k) => `<tr><td class="mono">${k.toUpperCase()}</td><td>${rec.checks[k]}</td><td class="mono">${k === rec.check ? esc(rec.rule) : '·'}</td><td>${k === 'contract' ? 'PLANNED' : 'SIM-TESTED'}</td><td>no</td><td>·</td></tr>`).join('');
    text = `<p class="ev-kicker mono">${esc(net)} · <span data-i18n="tag.seeded">SEEDED EXAMPLE</span></p>
<h1 class="ev-h1 mono">${esc(rec.address)}</h1>
<p><strong>${esc(rec.verdict.toUpperCase())}</strong> · <span class="mono">${esc(rec.rule)}</span> · ${esc(rec.label)}</p>
<h2 data-i18n="ev.checked">What was checked</h2><p data-i18n="ev.checkedBody">The three gate checks ran in the local simulation against a seeded example. The decisive rule is shown above.</p>
<h2 data-i18n="ev.notEstablished">What this does not establish</h2><p data-i18n="ev.notEstablishedBody">This is a seeded example, not a deployed contract. No solver ran. No deployment was compared. It says nothing about real funds.</p>
<h2 data-i18n="ev.matrix">Evidence matrix</h2><div class="table-wrap"><table class="ev-table"><thead><tr><th>Check</th><th>Result</th><th>Rule</th><th>Label</th><th>Deployment checked</th><th>Artefact</th></tr></thead><tbody>${rows}</tbody></table></div>
<h2 data-i18n="ev.chain">Chain evidence</h2><p>Record ID <span class="mono">${esc(rec.id)}</span>. Publish tx: <span data-i18n="ev.notPublished">not published. On-chain publishing is planned.</span></p>`;
  }
  const html = tpl
    .replace('<!--EVIDENCE-->', text)
    .replace('"__EVIDENCE_JSON__"', JSON.stringify({ chain, address: valid ? address.toLowerCase() : null, record: rec }).replace(/</g, '\\u003c'));
  send(res, valid ? 200 : 404, html, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' });
}

// ---------- admin ----------
const sessions = new Map();
const ADMIN_JS = path.join(ROOT, 'server', 'admin', 'admin.js');
let adminVersion = '0';
try { adminVersion = createHash('sha256').update(readFileSync(ADMIN_JS)).digest('hex').slice(0, 10); } catch {}

function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((p) => p.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}
function authed(req) {
  const id = cookies(req).lm_admin;
  const s = id && sessions.get(id);
  if (!s || s.exp < Date.now()) return false;
  return true;
}
function safeEqual(a, b) {
  const ha = createHash('sha256').update(String(a)).digest();
  const hb = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}
const adminHead = (title) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${title}</title><link rel="stylesheet" href="/admin/admin.css?v=${adminVersion}"></head><body>`;

async function handleAdmin(req, res, url) {
  const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
  if (!process.env.ADMIN_PASSWORD) {
    return send(res, 503, adminHead('Admin disabled') + '<main><h1>Admin is disabled</h1><p>Set ADMIN_PASSWORD in the server environment and restart.</p></main></body></html>', { 'Content-Type': TYPES['.html'], ...noStore });
  }
  const p = url.pathname;
  if (p === '/admin/admin.js') return serveFile(res, ADMIN_JS, { cache: 'no-store' });
  if (p === '/admin/admin.css') return serveFile(res, path.join(ROOT, 'server', 'admin', 'admin.css'), { cache: 'no-store' });

  if (p === '/admin/login' && req.method === 'POST') {
    if (!sameOrigin(req)) return json(res, 403, { error: 'origin' });
    if (limited('login:' + ip(req), 8, 10 * 60 * 1000)) return json(res, 429, { error: 'Too many attempts. Wait ten minutes.' }, { 'Retry-After': '600' });
    let pw = '';
    try {
      const raw = await readBody(req, 2048);
      pw = req.headers['content-type']?.includes('json') ? JSON.parse(raw).password : new URLSearchParams(raw).get('password');
    } catch {}
    if (!pw || !safeEqual(pw, process.env.ADMIN_PASSWORD)) return json(res, 401, { error: 'Wrong password.' });
    const id = randomBytes(32).toString('hex');
    sessions.set(id, { exp: Date.now() + 8 * 3600 * 1000 });
    const secure = req.headers['x-forwarded-proto'] === 'https' || PROD ? '; Secure' : '';
    return json(res, 200, { ok: true }, { 'Set-Cookie': `lm_admin=${id}; HttpOnly; SameSite=Strict; Path=/admin; Max-Age=28800${secure}` });
  }
  if (p === '/admin/logout' && req.method === 'POST') {
    const id = cookies(req).lm_admin; if (id) sessions.delete(id);
    return json(res, 200, { ok: true }, { 'Set-Cookie': 'lm_admin=; HttpOnly; SameSite=Strict; Path=/admin; Max-Age=0' });
  }
  if (p.startsWith('/admin/api/')) {
    if (!authed(req)) return json(res, 401, { error: 'login' });
    if (req.method !== 'GET' && (!sameOrigin(req) || !String(req.headers['content-type']).includes('application/json'))) return json(res, 403, { error: 'origin' });
    if (p === '/admin/api/state' && req.method === 'GET') return json(res, 200, { mode, modes: MODES, config: await readConfig(), concierge: conciergeConfigured() });
    if (p === '/admin/api/mode' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req) || '{}');
      if (!MODES.includes(body.mode)) return json(res, 400, { error: 'mode' });
      mode = body.mode; await saveState();
      return json(res, 200, { ok: true, mode });
    }
    if (p === '/admin/api/config' && req.method === 'POST') {
      let patch;
      try { patch = JSON.parse(await readBody(req)); } catch { return json(res, 400, { error: 'json' }); }
      const cfg = await readConfig();
      const errs = [];
      const str = (v) => (typeof v === 'string' ? v.trim() : undefined);
      const url = (v, k) => { if (v === '' || /^https:\/\/[^\s<>"']+$/.test(v)) return true; errs.push(k); return false; };
      if (patch.token) {
        const t = str(patch.token.ticker), ca = str(patch.token.ca);
        if (t !== undefined) { if (t === '' || /^[A-Z0-9]{1,12}$/.test(t)) cfg.token.ticker = t; else errs.push('ticker'); }
        if (ca !== undefined) { if (ca === '' || /^0x[0-9a-fA-F]{40}$/.test(ca)) cfg.token.ca = ca; else errs.push('ca'); }
        if (patch.token.chainId !== undefined) { if ([4663, 46630].includes(Number(patch.token.chainId))) cfg.token.chainId = Number(patch.token.chainId); else errs.push('chainId'); }
      }
      if (patch.socials) for (const k of ['x', 'github', 'telegram']) { const v = str(patch.socials[k]); if (v !== undefined && url(v, k)) cfg.socials[k] = v; }
      if (patch.chains) for (const id of ['4663', '46630']) {
        const c = patch.chains[id]; if (!c) continue;
        for (const k of ['rpc', 'explorer']) { const v = str(c[k]); if (v !== undefined && url(v, id + '.' + k)) cfg.chains[id][k] = v; }
        const cur = str(c.currency); if (cur !== undefined) { if (cur === '' || /^[A-Za-z]{1,10}$/.test(cur)) cfg.chains[id].currency = cur; else errs.push('currency'); }
      }
      if (patch.bounty) {
        if (typeof patch.bounty.funded === 'boolean') cfg.bounty.funded = patch.bounty.funded;
        const w = str(patch.bounty.wallet); if (w !== undefined) { if (w === '' || /^0x[0-9a-fA-F]{40}$/.test(w)) cfg.bounty.wallet = w; else errs.push('bounty.wallet'); }
        const r = str(patch.bounty.rulesUrl); if (r !== undefined && url(r, 'bounty.rulesUrl')) cfg.bounty.rulesUrl = r;
      }
      if (patch.pypi && typeof patch.pypi.published === 'boolean') cfg.pypi.published = patch.pypi.published;
      if (patch.concierge && typeof patch.concierge.enabled === 'boolean') cfg.concierge.enabled = patch.concierge.enabled;
      if (errs.length) return json(res, 400, { error: 'invalid', fields: errs });
      await writeConfig(cfg);
      return json(res, 200, { ok: true, config: cfg });
    }
    return json(res, 404, { error: 'nf' });
  }
  if (p === '/admin' || p === '/admin/') {
    const page = authed(req)
      ? adminHead('LIMENIA operator') + `<main id="panel" data-version="${adminVersion}"></main><script src="/admin/admin.js?v=${adminVersion}"></script></body></html>`
      : adminHead('Sign in') + `<main class="login"><h1>Operator sign-in</h1><form id="login"><label for="pw">Password</label><input id="pw" name="password" type="password" autocomplete="current-password" required><button type="submit">Sign in</button><p id="msg" role="alert"></p></form></main><script src="/admin/admin.js?v=${adminVersion}"></script></body></html>`;
    return send(res, 200, page, { 'Content-Type': TYPES['.html'], ...noStore });
  }
  return send(res, 404, 'Not found', { 'Content-Type': 'text/plain', ...noStore });
}

// ---------- API ----------
async function handleApi(req, res, url) {
  const p = url.pathname;
  if (p === '/api/health') return json(res, 200, { ok: true, mode, uptimeS: Math.round((Date.now() - BOOT) / 1000), time: new Date().toISOString() });
  if (mode === 'MAINTENANCE') return json(res, 503, { error: 'maintenance' }, { 'Retry-After': '3600' });
  if (p === '/api/config') return json(res, 200, publicConfig(await readConfig()));
  if (p === '/api/registry') return json(res, 200, { seeded: true, label: 'SIMULATION', count: SEEDED.length, records: SEEDED });
  if (p === '/api/stats') return json(res, 200, { mode: 'local', registryEntries: SEEDED.length, label: 'SIMULATION' });
  if (p === '/api/concierge/health') {
    const cfg = await readConfig();
    const live = !!cfg.concierge.enabled && conciergeConfigured();
    return json(res, 200, { status: live ? 'live' : 'resting' });
  }
  if (p === '/api/concierge' && req.method === 'POST') {
    const cfg = await readConfig();
    if (!cfg.concierge.enabled || !conciergeConfigured()) return json(res, 503, { error: 'resting' }, { 'Retry-After': '60' });
    if (limited('cg:' + ip(req), 12, 60 * 1000)) return json(res, 429, { error: 'resting' }, { 'Retry-After': '60' });
    let body;
    try { body = JSON.parse(await readBody(req, 4096)); } catch { return json(res, 400, { error: 'bad request' }); }
    const q = String(body.q || '').slice(0, 600).trim();
    if (!q) return json(res, 400, { error: 'empty' });
    const lang = ['en', 'zh-Hans', 'ko'].includes(body.lang) ? body.lang : 'en';
    const address = /^0x[0-9a-fA-F]{40}$/.test(body.context?.address || '') ? body.context.address : '';
    try {
      const out = await askConcierge({ q, lang, page: String(body.context?.page || '').slice(0, 40), address, record: address ? SEEDED.find((r) => r.address === address.toLowerCase()) : null });
      return json(res, 200, { answer: sanitize(out.answer), followup: sanitize(out.followup || '') });
    } catch {
      return json(res, 503, { error: 'resting' }, { 'Retry-After': '60' });
    }
  }
  return json(res, 404, { error: 'not found' });
}

// ---------- router ----------
const PAGES = { '/': 'index.html', '/app': 'app/index.html', '/verify': 'verify/index.html', '/docs': 'docs/index.html' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (p === '/admin' || p.startsWith('/admin/')) return await handleAdmin(req, res, url);
    if (p.startsWith('/api/')) return await handleApi(req, res, url);
    if (p === '/robots.txt') return send(res, 200, mode === 'LIVE' ? 'User-agent: *\nDisallow: /admin\n' : 'User-agent: *\nDisallow: /\n', { 'Content-Type': TYPES['.txt'] });
    // fonts stay reachable so the maintenance page renders in its own type
    if (p.startsWith('/fonts/')) { if (await serveFile(res, path.join(DIST, path.normalize(p).replace(/^([/\\])+/, '')))) return; }
    if (mode === 'MAINTENANCE') return await maintenancePage(res);

    const m = p.match(/^\/c\/(4663|46630)\/([^/]+)\/?$/);
    if (m) return await evidencePage(res, m[1], m[2]);
    const key = p.replace(/\/+$/, '') || '/';
    if (PAGES[key]) return void (await serveFile(res, path.join(DIST, PAGES[key])));
    const safe = path.normalize(p).replace(/^([/\\])+/, '');
    const file = path.join(DIST, safe);
    if (file.startsWith(DIST) && !safe.includes('..') && (await serveFile(res, file))) return;
    const nf = await readFile(path.join(DIST, 'index.html'), 'utf8').catch(() => 'Not found');
    return send(res, 404, '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found · LIMENIA</title></head><body style="background:#050505;color:#EDEDE8;font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0"><main><h1 style="font-weight:400">Nothing crosses here.</h1><p><a style="color:#FAFAF6" href="/">Back to the gate</a></p></main></body></html>', { 'Content-Type': TYPES['.html'] }) || nf;
  } catch (e) {
    return json(res, 500, { error: 'server' });
  }
});

server.listen(PORT, () => {
  console.log(`limenia listening on http://localhost:${PORT} mode=${mode}${PROD ? ' (production)' : ''}`);
  if (!existsSync(DIST)) console.log('dist/ missing: run npm run build');
});
