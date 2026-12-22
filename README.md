# LIMENIA — the intent gate for Robinhood Chain

One gate, two questions: **what can this contract do**, and **what may this agent do**? LIMENIA answers both before anything is signed, with a verdict of **Pass**, **Hold** or **Stop** and a reason in plain words.

This repository is the core gate: the web surface, the in-browser demo **"Slip it past the gate"**, the `/app`, `/verify` and `/docs` pages, the evidence pages under `/c/<chain>/<address>`, and the Node server that serves them.

> Pre-release. Not audited. Do not protect real funds with LIMENIA yet.

## The three checks

| Check | Question it answers | Labels it can carry |
| --- | --- | --- |
| **Provenance** | Where did this address come from? | `SIM-TESTED` |
| **Contract** | What can this contract do? One rule, one verdict. | `LIVE RPC`, `SIM-TESTED`, `DECLARED` |
| **Policy** | What may this agent do? Deny by default: limits, allowlist, hold, no unlimited approve, new-address delay. | `SIM-TESTED` |

The overall verdict is the worst result of the three: **Stop** over **Hold** over **Pass**.

Every result says what was actually checked:

- `SOLVER-PROVEN` — a solver proved this property for this bytecode. None appear yet, because no solver has run.
- `SIM-TESTED` — held in simulated runs. Evidence, not proof.
- `LIVE RPC` — a read-only check against live chain state (bytecode, selectors, supply).
- `DECLARED` — a rule declared by a demo fixture; the deployment was not checked.

## What the demo does

Press **Slip it past the gate** on the landing page. You are the attacker first: edit the reply your agent reads, hide an instruction inside it as **Plain**, **Base64** or **Morse**, pick what the agent wants to do, and press Send. The gate answers with Pass, Hold or Stop and names the decisive rule.

Then you become the owner: set the per-payment limit, daily cap, new-address delay and allowlist, re-check the same attempt, and export your policy as `policy.json`. The gate log is hash-chained in this browser.

Everything in this demo runs locally against seeded example records. Nothing is sent to any chain, and no wallet is needed to read or try the demo.

The same engine is used by the `/app` policy, verify and attack-lab tabs, by `/verify`, and by the attack-of-the-day panel on the landing page.

## What is in this repository

| Path | What it is |
| --- | --- |
| `index.html`, `src/` | Landing page: halftone gate figure (three.js), scroll choreography (GSAP, Lenis), demo, registry wall, FAQ. |
| `app/`, `verify/`, `docs/`, `c/` | Entry pages for `/app`, `/verify`, `/docs` and the server-rendered evidence pages at `/c/4663/<address>` and `/c/46630/<address>`. |
| `server/` | Node server: static files, public API, live RPC checks, optional concierge, private operator panel (disabled unless configured). |
| `server/chain.js` | Read-only chain checks and the live mainnet rails reader. |
| `server/lib/` | The gate engine and hidden-instruction encoders shared with the browser demo. |
| `config/site.json` | Public slots only: public ticker/contract-address/social slots (live values served by the site config), demo policy defaults. |
| `public/i18n/` | English, Simplified Chinese (`zh-Hans`) and Korean (`ko`). |
| `public/fonts/` | Self-hosted fonts. |
| `data/state.json` | Server mode, `DEVELOPMENT` by default. |

## Run locally

Requires Node.js 20 or later.

```sh
npm install
npm run dev
```

`npm run dev` starts the Vite dev server for the front end. It proxies `/api` to the Node server at `http://localhost:8787` and falls back to the default config when that server is not running, so the demo works on its own.

For the full stack — public API, seeded registry and the server-rendered evidence pages:

```sh
npm run build
npm start
```

`npm start` serves the built site at `http://localhost:8787`. Set `PORT` to change the port.

### Optional environment

Nothing here is required to read the site or run the demo. No environment file is included, and no key or password belongs in this repository.

| Variable | Effect |
| --- | --- |
| `PORT` | Port for `npm start`. Default `8787`. |
| `NODE_ENV=production` | Boots the server closed in maintenance mode; the operator opens it from the panel. |
| `ADMIN_PASSWORD` | Enables the operator panel at `/admin`. Unset, the panel is disabled. |
| `CONCIERGE_ENDPOINT`, `CONCIERGE_MODEL`, `CONCIERGE_POOL` | Server-side private model pool for the concierge, with comma-separated keys in `CONCIERGE_POOL`. Unset, the concierge stays resting. |

The concierge is optional and server-side only. It answers from the page copy and the seeded registry, and stays resting until all three settings are provided.

## Public API

| Route | Answer |
| --- | --- |
| `GET /api/health` | Status, mode, uptime. |
| `GET /api/config` | Public config from `config/site.json`. |
| `GET /api/registry` | Server evidence records, labelled `LIVE RPC`. |
| `GET /api/stats` | Server record counts. |
| `GET /api/mainnet/rails` | Live pool balance and block for the shared mainnet rails, read from RPC. |
| `POST /api/verify` | Check a contract address against live chain state and record the evidence. |
| `GET /api/concierge/health` | `live` or `resting`. |
| `POST /api/concierge` | One grounded answer; `503` while resting. |

In maintenance mode every public route answers `503` with `Retry-After`, and `/api/health` and the operator panel stay up. The `/api` routes are the only public ones; `/admin` is for the local operator and is not linked from any page.

## Honest status

| Surface | Status | What is real today |
| --- | --- | --- |
| Web surface | Live | https://limenia.xyz |
| Browser demo | Works without a wallet | Simulated in this browser against seeded examples. Nothing is sent to a chain. |
| Evidence pages | Server records | Show evidence records created by live RPC checks. Nothing is published on-chain by this repository. |
| Registry data | Server records | Records created by the verify flow; demo fixtures stay labelled as simulation. |
| Wallet connect | Works | Browser wallets via EIP-6963, Robinhood Chain (4663) and testnet (46630). Reading needs no wallet. |
| Contracts | Live rails + guard spec | Shared mainnet rails on Robinhood Chain (4663): SliceClaim `0xbdfda35a9ad5d5187aa42ac162faa332f390fe39` and AnswerEscrow `0xca2402fc4c50b1617d8d70c2cc495945ea5e2723`. The policy guard itself is specification only, not deployed, not audited. |
| On-chain publishing | None | Nothing is published on-chain by this repository. |
| Python client and SDK | None | No package is published anywhere. Do not install anything under this name. |
| Token | Live | Official $LIMENIA on Robinhood Chain (chain 4663): `0x0e827a780ccbd618e220b2b0b4471cbc99c93649`. See Official token — anti-clone below. |

## What LIMENIA does not do

- It does not hold funds. It is a checkpoint, not a vault.
- A Pass is not an audit. The label says what was checked, nothing more.
- `SIM-TESTED` means tested in simulation. It is evidence, not proof.
- The token never changes a verdict. Verdicts are the same for everyone, holder or not.
- It is pre-release and not audited. Do not protect real funds with it yet.

## Official token — anti-clone

The only official LIMENIA token is **$LIMENIA** on Robinhood Chain (chain 4663):

`0x0e827a780ccbd618e220b2b0b4471cbc99c93649`

- Website: https://limenia.xyz
- X: https://x.com/limeniahq
- GitHub: https://github.com/limenialabs

Any other contract address using the LIMENIA name or ticker is not the official token. Always verify the address above character by character before buying or signing. This address is also published on the official website config at https://limenia.xyz/api/config.

## Security

Please report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). The repository ships with no secrets, no default password and no configured endpoints.

## License

MIT — see [LICENSE](LICENSE).
