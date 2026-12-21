# LIMENIA — the intent gate for Robinhood Chain

One gate, two questions: **what can this contract do**, and **what may this agent do**? LIMENIA answers both before anything is signed, with a verdict of **Pass**, **Hold** or **Stop** and a reason in plain words.

This repository is the core gate: the web surface, the in-browser demo **"Slip it past the gate"**, the `/app`, `/verify` and `/docs` pages, the evidence pages under `/c/<chain>/<address>`, and the Node server that serves them.

> Pre-release. Not audited. Do not protect real funds with LIMENIA yet. No token exists.

## The three checks

| Check | Question it answers | Labels it can carry |
| --- | --- | --- |
| **Provenance** | Where did this address come from? | `SIM-TESTED` |
| **Contract** | What can this contract do? One rule, one verdict. | `SIM-TESTED`, `PLANNED` |
| **Policy** | What may this agent do? Deny by default: limits, allowlist, hold, no unlimited approve, new-address delay. | `SIM-TESTED` |

The overall verdict is the worst result of the three: **Stop** over **Hold** over **Pass**.

Every result says what was actually checked:

- `SOLVER-PROVEN` — a solver proved this property for this bytecode. None appear yet, because no solver has run.
- `SIM-TESTED` — held in simulated runs. Evidence, not proof.
- `PLANNED` — not running yet.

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
| `server/` | Node server: static files, public API, optional concierge, private operator panel at `/admin` (disabled unless configured). |
| `server/registry.js` | Twelve seeded example records used by the demo, the evidence pages and the registry API. Every one is a simulation fixture, not a real contract. |
| `config/site.json` | Public slots only: empty ticker and contract-address slots, empty social slots, demo policy defaults. |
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
| `GET /api/registry` | The seeded records, labelled `SIMULATION`. |
| `GET /api/stats` | Local counts, labelled `SIMULATION`. |
| `GET /api/concierge/health` | `live` or `resting`. |
| `POST /api/concierge` | One grounded answer; `503` while resting. |

In maintenance mode every public route answers `503` with `Retry-After`, and `/api/health` and the operator panel stay up. The `/api` routes are the only public ones; `/admin` is for the local operator and is not linked from any page.

## Honest status

| Surface | Status | What is real today |
| --- | --- | --- |
| Web surface | Built, in maintenance, not public | Runs locally; no website is open to the public yet. |
| Browser demo | Works without a wallet | Simulated in this browser against seeded examples. Nothing is sent to a chain. |
| Evidence pages | Simulation | Show seeded example records. No record is published on-chain. |
| Registry data | Simulation-labelled | Seeded examples only. Not real contracts. |
| Wallet connect | Works | Browser wallets via EIP-6963, Robinhood Chain (4663) and testnet (46630). Reading needs no wallet. |
| Contracts | Planned | Not written, not deployed, not audited. |
| On-chain publishing | Planned | Nothing is published. |
| Python client and SDK | Planned | Not published anywhere. |
| Token | None | No token, no ticker, no contract address. |

## What LIMENIA does not do

- It does not hold funds. It is a checkpoint, not a vault.
- A Pass is not an audit. The label says what was checked, nothing more.
- `SIM-TESTED` means tested in simulation. It is evidence, not proof.
- The token never changes a verdict. Verdicts are the same for everyone, holder or not.
- It is pre-release and not audited. Do not protect real funds with it yet.

## Security

Please report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). The repository ships with no secrets, no default password and no configured endpoints.

## License

MIT — see [LICENSE](LICENSE).
