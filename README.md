# JARE

Created by Devin B. Royal

Copyright © 2026 Devin B. Royal. All Rights Reserved.

## Proprietary source snapshot

This repository contains proprietary JAVA1KIND™ source code created by Devin B. Royal. Publication of this source does not grant a licence to use, copy, modify, distribute, or create derivative works, except where a separate licence file in this repository expressly grants those rights.

Repository visibility at publication: **public**.

### Included source components

- `.` — source component `functional-platforms-20261212/projects/jare` (9 files)

Runtime state, credentials, private keys, environment files, dependency directories, databases, logs, backups, and generated build caches were excluded from this snapshot.

---

## Project README

<!-- Copyright © 2026 Devin B. Royal. All Rights Reserved. -->
# JAVA1KIND JARE — Functional Client Platform

Live: https://jare.java1kind.xyz/

JAVA1KIND Autonomous Resilience Engine: hosted evaluation of the JARE
recovery policy (five recovery levels, authorization gate, restart-loop
guard, backoff schedule, verify-before-success, lifecycle transitions) with
signup/login, tenant-isolated saved evaluations, audit trail, and /health.
It does not restart, repair, or roll back real systems.

Storage: `jare_`-prefixed tables in shared D1 `j1k-ai-bridge`
(account 10-database free cap reached 2026-12-12; no D1 deleted).

Run locally (no Docker required):
- `node tests.mjs` — platform tests, plain Node.
- `./start.sh` — tests + `npx wrangler dev --local`.

Copyright © 2026 Devin B. Royal. All Rights Reserved.

---

Created by Devin B. Royal

Copyright © 2026 Devin B. Royal. All Rights Reserved.
