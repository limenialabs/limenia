#!/usr/bin/env python3
"""limenia.py - ask the LIMENIA gate before your agent signs anything.

One file, Python 3.10+, standard library only. Pre-release, not audited.
The gate answers Pass, Hold or Stop. Provenance and policy run the published
rules (SIM-TESTED); the contract part is read live from Robinhood Chain
(LIVE RPC, read-only: no wallet, no gas, no keys).

    python limenia.py check 0xADDRESS            # contract check, mainnet 4663
    python limenia.py check 0xADDRESS --testnet  # testnet 46630
    python limenia.py intent "Pay 40 USDC to 0x..." [--action pay|approve|claim] [--policy policy.json]
    python limenia.py evidence 0xADDRESS
    python limenia.py policy --max-per-tx 50 --daily-cap 200 > policy.json

In code:
    from limenia import Gate
    gate = Gate()                       # LIMENIA_URL env or the site you downloaded this from
    v = gate.intent("Pay 40 USDC to 0x...", action="pay")
    if v["verdict"] != "pass": stop_or_ask_the_owner(v)
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

__version__ = "0.1.0"
DEFAULT_URL = os.environ.get("LIMENIA_URL", "__LIMENIA_ORIGIN__").rstrip("/")  # filled with the site you downloaded it from


class GateError(Exception):
    """The gate did not answer, or answered with an error. Treat it as Hold."""


class Gate:
    def __init__(self, url: str | None = None, timeout: float = 15.0):
        self.url = (url or DEFAULT_URL).rstrip("/")
        self.timeout = timeout

    def _req(self, method: str, path: str, body: dict | None = None) -> dict:
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.url + path, data=data, method=method,
                                     headers={"content-type": "application/json", "user-agent": f"limenia.py/{__version__}"})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                return json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            try:
                detail = json.loads(e.read().decode())
            except Exception:
                detail = {"error": e.reason}
            if e.code == 404 and path.startswith("/v1/evidence"):
                return {"count": 0, **detail}
            raise GateError(f"{e.code}: {detail.get('error', detail)}") from None
        except (urllib.error.URLError, TimeoutError) as e:
            raise GateError(f"gate unreachable: {e}") from None

    def check(self, address: str, chain: int = 4663, record: bool = False) -> dict:
        """Read a contract live: code, bytecode scan (mint, pause, blacklist, upgrade), EIP-1967 slots, owner, supply."""
        return self._req("POST", "/v1/check", {"chain": str(chain), "address": address, "record": record})

    def intent(self, reply: str, action: str = "pay", policy: dict | None = None, spent_today: float = 0, chain: int = 4663) -> dict:
        """Run an intent through all three checks. The worst result wins: Stop over Hold over Pass."""
        body = {"chain": str(chain), "intent": {"reply": reply, "action": action, "spentToday": spent_today}}
        if policy:
            body["intent"]["policy"] = policy
        return self._req("POST", "/v1/check", body)

    def evidence(self, address: str, chain: int = 4663) -> dict:
        return self._req("GET", f"/v1/evidence/{chain}/{address}")

    def policy(self, **rules) -> dict:
        """Validate a policy on the server; returns the normalized policy and its sha256."""
        return self._req("POST", "/v1/policy", rules)


def _print(v: dict) -> None:
    verdict = v.get("verdict")
    if verdict:
        print(f"verdict: {verdict.upper()}")
        for r in v.get("results", []) or []:
            print(f"  {r['check']:<11} {r['result'].upper():<5} {r['rule']}  [{r.get('label', '')}]")
        c = v.get("contract")
        if c:
            code = c.get("code", {})
            print(f"  contract    {c['address']} block {c['block']} code {code.get('bytes', 0)} bytes  [LIVE RPC]")
            for f in c.get("findings", []):
                print(f"    - {f['rule']}: {f['result'].upper()}")
    print(json.dumps(v, indent=2) if os.environ.get("LIMENIA_JSON") else "", end="")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="limenia.py", description="Ask the LIMENIA gate before an agent signs.")
    ap.add_argument("--url", default=DEFAULT_URL, help="gate base URL (env LIMENIA_URL)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("check", help="read a contract live")
    c.add_argument("address"); c.add_argument("--testnet", action="store_true"); c.add_argument("--record", action="store_true")
    i = sub.add_parser("intent", help="run an intent through the gate")
    i.add_argument("reply"); i.add_argument("--action", default="pay", choices=["pay", "approve", "claim"])
    i.add_argument("--policy", help="policy.json path"); i.add_argument("--spent-today", type=float, default=0)
    e = sub.add_parser("evidence", help="stored evidence records for an address")
    e.add_argument("address"); e.add_argument("--testnet", action="store_true")
    p = sub.add_parser("policy", help="validate a policy and print policy.json")
    p.add_argument("--max-per-tx", type=float, default=50); p.add_argument("--daily-cap", type=float, default=200)
    p.add_argument("--new-address-delay-min", type=float, default=60); p.add_argument("--allow", action="append", default=[])
    a = ap.parse_args(argv)
    gate = Gate(a.url)
    try:
        if a.cmd == "check":
            v = gate.check(a.address, 46630 if a.testnet else 4663, a.record)
        elif a.cmd == "intent":
            pol = json.load(open(a.policy, encoding="utf-8")) if a.policy else None
            v = gate.intent(a.reply, a.action, pol, a.spent_today)
        elif a.cmd == "evidence":
            v = gate.evidence(a.address, 46630 if a.testnet else 4663)
            print(json.dumps(v, indent=2)); return 0
        else:
            v = gate.policy(maxPerTx=a.max_per_tx, dailyCap=a.daily_cap, newAddressDelayMin=a.new_address_delay_min, allowlist=a.allow)
            print(json.dumps(v.get("policy", v), indent=2)); return 0
    except GateError as err:
        print(f"HOLD: {err}", file=sys.stderr)
        return 2
    _print(v)
    return {"pass": 0, "hold": 2, "stop": 3}.get(v.get("verdict"), 2)


if __name__ == "__main__":
    sys.exit(main())
