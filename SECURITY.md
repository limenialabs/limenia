# Security Policy

## Scope and status

LIMENIA is pre-release and not audited. Do not use it to protect real funds. No contract is deployed. This repository is a web surface and a local Node server; it holds no funds and no keys, and it ships with no secrets, no default password and no configured endpoints.

## Reporting a vulnerability

Do not open a public issue for a security problem. Use this repository's private vulnerability reporting (Security, then Report a vulnerability). Include the affected file or route, the steps to reproduce, and the impact you observed. Please do not include real secrets or third-party personal data.

## What to expect

This is an owner-run project. Replies come on a best-effort basis. No bounty or payment is promised for reports. We will confirm the report and say what we can about a fix. Nothing here is a warranty.

## Out of scope

- Seeded registry records and demo addresses: they are simulation fixtures, not real deployments.
- Findings that depend on deployment secrets or infrastructure that are not part of this repository.
- Missing hardening for the operator panel when it is enabled with a password, unless the bypass works while it is disabled.

## Safe harbour

Good-faith research on this repository's own code and on a local instance you run yourself is welcome. Do not test systems you do not own or have permission to test.
