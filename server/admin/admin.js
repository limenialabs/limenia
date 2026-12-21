// Operator panel. Served no-store with a content-hash version. Never linked from public pages.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const api = (p, body) => fetch(p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' } : { credentials: 'same-origin' }).then(async (r) => ({ ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }));
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const login = $('#login');
  if (login) {
    login.addEventListener('submit', async (e) => {
      e.preventDefault();
      const r = await api('/admin/login', { password: $('#pw').value });
      if (r.ok) location.reload(); else $('#msg').textContent = r.data.error || 'Sign-in failed.';
    });
    return;
  }
  const panel = $('#panel');
  if (!panel) return;

  async function render() {
    const r = await api('/admin/api/state');
    if (!r.ok) { location.reload(); return; }
    const { mode, modes, config: c, concierge } = r.data;
    panel.innerHTML = `
      <h1>LIMENIA operator</h1>
      <p class="msg">admin.js v${esc(panel.dataset.version)} · concierge pool ${concierge ? 'set' : 'missing (public route answers 503)'}</p>
      <h2>Site mode</h2>
      <div class="mode" role="group" aria-label="Site mode">${modes.map((m) => `<button type="button" data-mode="${m}" aria-pressed="${m === mode}">${m}</button>`).join('')}</div>
      <p class="msg" id="modeMsg">Current: ${esc(mode)}. MAINTENANCE answers 503 with Retry-After on every public route. Admin and /api/health stay up.</p>
      <form id="cfg">
        <h2>Token (single source for hero, contracts and footer slots)</h2>
        <div class="row"><div><label for="ticker">Ticker (no $)</label><input id="ticker" value="${esc(c.token.ticker)}" autocomplete="off"></div>
        <div><label for="ca">Contract address</label><input id="ca" value="${esc(c.token.ca)}" autocomplete="off" spellcheck="false"></div></div>
        <label for="chainId">Token chain</label><select id="chainId"><option value="4663" ${c.token.chainId === 4663 ? 'selected' : ''}>4663 mainnet</option><option value="46630" ${c.token.chainId === 46630 ? 'selected' : ''}>46630 testnet</option></select>
        <h2>Networks (copy from official Robinhood Chain docs only)</h2>
        ${['4663', '46630'].map((id) => `<div class="row"><div><label for="rpc${id}">RPC ${id}</label><input id="rpc${id}" value="${esc(c.chains[id].rpc)}"></div><div><label for="exp${id}">Explorer ${id}</label><input id="exp${id}" value="${esc(c.chains[id].explorer)}"></div></div><label for="cur${id}">Currency symbol ${id}</label><input id="cur${id}" value="${esc(c.chains[id].currency)}">`).join('')}
        <h2>Socials (empty shows "Revealed at launch")</h2>
        <div class="row"><div><label for="sx">X URL</label><input id="sx" value="${esc(c.socials.x)}"></div><div><label for="sg">GitHub URL</label><input id="sg" value="${esc(c.socials.github)}"></div></div>
        <label for="st">Telegram URL</label><input id="st" value="${esc(c.socials.telegram)}">
        <h2>Bounty, PyPI, concierge</h2>
        <label><input type="checkbox" id="bf" ${c.bounty.funded ? 'checked' : ''}> Bounty wallet funded</label>
        <div class="row"><div><label for="bw">Bounty wallet</label><input id="bw" value="${esc(c.bounty.wallet)}"></div><div><label for="br">Rules URL</label><input id="br" value="${esc(c.bounty.rulesUrl)}"></div></div>
        <label><input type="checkbox" id="pp" ${c.pypi.published ? 'checked' : ''}> Package published on PyPI</label>
        <label><input type="checkbox" id="ce" ${c.concierge.enabled ? 'checked' : ''}> Concierge enabled</label>
        <button type="submit">Save config</button> <button type="button" class="ghost" id="logout">Sign out</button>
        <p class="msg" id="cfgMsg" role="status"></p>
      </form>`;
    panel.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', async () => {
      const x = await api('/admin/api/mode', { mode: b.dataset.mode });
      if (x.ok) render(); else $('#modeMsg').textContent = 'Mode change failed.';
    }));
    $('#logout').addEventListener('click', async () => { await api('/admin/logout', {}); location.reload(); });
    $('#cfg').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = (id) => $('#' + id).value.trim();
      const x = await api('/admin/api/config', {
        token: { ticker: v('ticker').replace(/^\$/, '').toUpperCase(), ca: v('ca'), chainId: Number(v('chainId')) },
        chains: { 4663: { rpc: v('rpc4663'), explorer: v('exp4663'), currency: v('cur4663') }, 46630: { rpc: v('rpc46630'), explorer: v('exp46630'), currency: v('cur46630') } },
        socials: { x: v('sx'), github: v('sg'), telegram: v('st') },
        bounty: { funded: $('#bf').checked, wallet: v('bw'), rulesUrl: v('br') },
        pypi: { published: $('#pp').checked },
        concierge: { enabled: $('#ce').checked },
      });
      $('#cfgMsg').textContent = x.ok ? 'Saved. Public pages read it on next load.' : 'Not saved. Check: ' + (x.data.fields || []).join(', ');
    });
  }
  render();
})();
