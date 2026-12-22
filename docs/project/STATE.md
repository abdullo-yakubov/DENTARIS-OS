# STATE

Updated: 2026-12-19 · Next tasks: [NEXT.md](NEXT.md) · Evidence: [../audit/EVIDENCE.md](../audit/EVIDENCE.md)

## Current level
Level 01–03 (foundation) — **technical gate partially passed**. Prompt 02 (levels 04–07) NOT started.

## Done and verified
- Backend builds, 0 warnings / 0 errors (TreatWarningsAsErrors).
- Clinical slice: versioned medical records + FDI tooth-entry journal (API, EV-008). UI: 2D odontogram + tooth chart panel on patient page (build+lint OK; NOT yet verified in browser, no Vitest/E2E). Medical-record UI (create, edit draft, approve, amend with reason, archive, version history) added, build+lint OK, not browser-verified. 3D: procedural stylised viewer (Three.js, lazy chunk, shared selection with 2D; NOT anatomical, not browser-verified); real anatomical models NOT DONE.
- MFA/TOTP (EV-012): login second step, /security page, recovery codes; Integration 45/45, E2E PASS.
- Finance slice: invoices (draft→issued→voided), append-only payment ledger with idempotency keys and reversals, `finance.read/write` permissions, migration `Finance`; UI on patient page (create, issue, void, pay, reverse). EV-010: FinanceTests 6/6, Architecture 5/5, Unit 43/43. Full Integration 39/39 on real PostgreSQL; UI not browser-verified.
- Earlier full run: Integration 21/21 on real PostgreSQL (Testcontainers).
- Frontend `tsc -b && vite build` passes; `oxlint` 0 errors.
- Implemented (code exists + integration tests): first-run organization setup, login/logout/CSRF, RBAC permissions, users, clinic settings, patients (search, archive/restore), appointments (conflict-safe, cancel, status), audit log, health checks, Initial migration, ru/en/tg i18n, app shell, command palette, themes, dashboard, schedule.

## Not done / blockers
- Playwright: smoke only (`frontend/e2e`, EV-004); records/reversal/void flows, a11y and cross-browser not covered. `tests/E2E` stays empty.
- `tests/Security` empty; OpenTelemetry, protected-file storage, HTTPS deploy config — not implemented.
- Frontend unit tests: `vitest` configured, no `test` script, no tests — NOT RUN.
- Competitive research: not done (`docs/research/COMPETITORS.md` is a stub).
- CI workflow created but never executed on GitHub.
- No performance baseline measured.
- Nothing committed yet; work tree is untracked on `main`.
- Patient file storage (EV-013): upload/download/archive, magic-byte validation, SHA-256 integrity; Integration 52/52, E2E 6/6 PASS.
- Backup/restore drill (EV-014): scripts/backup.ps1 + restore-verify.ps1 PASS on dev data; backups unencrypted, no schedule, RPO/RTO not yet claimable.
- Encrypted backups + retention + perf baseline (EV-014 addendum, EV-015): DB-level only; backup task registered (DentalisOS-Backup, 4 h); HTTP load test read-only done (EV-016); shm_size fix verified (EV-016: 0 HTTP 500 at c=50); write and cold-cache load NOT RUN.

- Optional AI port (EV-017): off by default, API-level only; tests PASS (unit 53, arch 5, integration 63); no real model run, no UI.
- Facilities, waitlist, cash, equipment/sterilization/lab (EV-023..027, Z-report xlsx): integration 78/78, architecture 5/5 PASS; browser check of /facilities, /waitlist, /cash, /operations NOT RUN.
