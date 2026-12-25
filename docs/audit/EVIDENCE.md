# EVIDENCE

Environment: Windows 11, .NET SDK 10.0.404, Node 22.22.0, npm 10.9.4, Docker Desktop 29.9.3 (PostgreSQL 17 via Testcontainers). Date: 2026-12-18.

| ID | Check | Command | Result |
|---|---|---|---|
| EV-001 | Backend build | `dotnet build Tabassum.slnx -m:1 -p:UseSharedCompilation=false` | **PASS** 0 warnings, 0 errors (3m38s) |
| EV-002 | Frontend build + lint | `npm run build`; `npm run lint` | **PASS** (build fixed: `erasableSyntaxOnly`, Vite alias with a space in path, `manualChunks`); lint 0 errors, React-rule warnings remain |
| EV-003 | Test suites | `dotnet test` per project | Architecture **PASS** 5/5 · Integration **PASS** 17/17 (real PostgreSQL, 8m49s) · Unit **PASS** 15/15 after fixing a flaky test (`End_must_follow_start` used `UtcNow` twice) |
| EV-008 | Clinical slice (CLIN-003, DENT-001) | `dotnet test` Unit/Architecture/Integration, 2026-12-18 | **PASS** Unit 38/38 · Architecture 5/5 · Integration 21/21 (4 new: version immutability + amend, Administrator/Receptionist 403, tenant isolation, chart kinds + plan completion). Clinical dictionaries UNVALIDATED; no UI. |
| EV-009 | Security negative paths (`tests/Integration/SecurityTests.cs`) | `dotnet test --filter SecurityTests`, 2026-12-18 | **PASS** 12/12: anonymous 401 on 6 endpoints, CSRF required on clinical writes, cookie HttpOnly+SameSite=Strict, CSP/nosniff, no X-Powered-By, cross-patient record URL → 404, clinical audit without content, no stack/Npgsql leak. Not covered: MFA, password reset, SSRF, file upload, Secure flag over HTTPS. |
| EV-010 | Finance slice (FIN-001/002 partial) | `dotnet test` Integration `--filter FinanceTests`, Architecture, Unit; 2026-12-19 | **PASS** FinanceTests 6/6 on real PostgreSQL · Architecture 5/5 · Unit 43/43. Full Integration suite 39/39 after the Finance migration. Finance UI: `npm run build` + `npm run lint` OK, NOT browser-verified. |
| EV-004 | Playwright E2E (`frontend/e2e`, Chromium, against dev stack) | `npx playwright test`, 2026-12-19 | **PASS** smoke: first-run setup → dashboard → create patient → 2D chart → 3D toggle → create/issue/partially pay invoice; viewer spec: 3D canvas mounts, no page errors. Found and fixed a real defect: `dev-api.ps1` ran as Production, so Secure antiforgery cookie broke every POST over http (500). Not covered: records UI flow, reversal/void, a11y, other browsers. Visual finding: 3D models are crude (blocky crowns, spike roots, overlap in lower arch). |
| EV-005 | Frontend unit tests | — | **NOT RUN** (no tests, no script) |
| EV-006 | Performance baseline | — | **NOT RUN** |
| EV-007 | CI workflow | `.github/workflows/ci.yml` | **NOT RUN** (never executed on GitHub) |

## EV-003 coverage (integration test names)
First launch → appointment scenario; unauthenticated and missing-CSRF rejected; weak password rejected, login does not leak which field is wrong; lockout after repeated failures; server-side role permissions; deactivated session revoked; owner cannot deactivate self; patient search/pagination/duplicates and validation; audit records no sensitive content; every tenant-owned entity has a global query filter; organization B cannot see or touch A; overlapping appointments rejected, adjacent allowed, cancelled slot rebookable, parallel bookings → exactly one winner; login rate limiting; health endpoints and security headers.
Architecture: Domain independent; Contracts pure DTOs; Application independent of Infrastructure/Web; Infrastructure independent of Api; Api does not use DbContext in endpoints.

### EV-004 addendum (2026-12-19): 3D v2
Procedural lathe crowns, cusps, tapered roots, gum band. Playwright viewer: PASS (1 canvas, 0 console errors), npm run build PASS, lint 0 errors (warnings only). Visual: acceptable schematic look; some root tips still poke through gum on molars. Still NOT anatomical assets.

### EV-011 (2026-12-19): E2E records + payment reversal
`frontend/e2e/records.spec.ts`: draft→approve→amend(reason)→versions 1 and 2 visible: PASS; payment reversal, void button hidden while net paid>0 and shown after reversal: PASS. Tests now self-contained (each creates a unique fake patient via helpers.ts) and re-run PASS twice in a row on the dev DB. a11y checks NOT RUN.

### EV-012 (2026-12-19): MFA/TOTP + recovery codes (SEC-005)
Backend `tests/Integration/MfaTests.cs` 6/6 PASS (enable needs valid code; password alone gives no session; 2fa without password step rejected; recovery code single-use; disable needs password + code; audit has no secrets/codes). Full Integration 45/45 PASS, Architecture 5/5, Unit 43/43, frontend build PASS, lint 0 errors. E2E `frontend/e2e/mfa.spec.ts` PASS (enrol with TOTP → 10 recovery codes → logout → challenge → wrong code rejected → TOTP login → disable with recovery code; shared E2E owner returns to single-factor). Gaps: no QR code (manual key only), no admin-enforced MFA policy or admin reset, a11y NOT RUN, no production HTTPS config.

### EV-013 (2026-12-19): protected patient file storage (IMG-001, partial)
- Backend: `FileService` + `IFileStore`/`LocalFileStore`; type by magic bytes (PDF/PNG/JPEG/WebP/DICOM), 25 MB limit, SHA-256 verified on every download, server-side GUID keys, no deletion (archive with reason), filenames kept out of audit.
- Tests: FileTests 7/7, Integration 52/52, Architecture 5/5, Unit 43/43, frontend build and lint PASS. E2E (6 specs, 1 worker): 6 passed (files, MFA, records x2, smoke, viewer).
- Gaps: no application-level encryption (relies on volume encryption), no antivirus scan, no preview/DICOM viewer, no quotas, no visit/tooth binding, a11y NOT RUN. A flaky login in one earlier parallel run was not root-caused (hypothesis: dev auth rate limiter 10/min); sequential run with raised limit passed.

### EV-014 (2026-12-19): backup and restore drill (SEC-006, partial)
- `scripts/backup.ps1`: pg_dump -Fc (inside the DB container) + zip of the file store + `manifest.json` with SHA-256 per artifact; output in gitignored `backups/`.
- `scripts/restore-verify.ps1`: checks manifest hashes, restores into a scratch DB (refuses to touch the source), compares row counts for all 20 tables, verifies every stored file against the DB SHA-256, drops the scratch DB.
- Measured on the dev machine with a tiny dataset (dump 68 KB, 4 files, 1 KB zip): backup 1.65 s, restore 1.2 s; 20/20 tables match, 4/4 files match. Negative test: a flipped byte in files.zip is rejected ("Integrity failure"). First drill run exposed a script bug (hyphenated GUID vs "N" file names) — fixed, not a product defect.
- NOT a valid RPO/RTO claim: figures come from a toy dataset. Achieved RPO equals the backup interval, and no scheduler exists yet, so RPO is currently undefined (manual). RTO must be re-measured on a realistic volume.
- Gaps: backups are NOT encrypted (they contain patient data; keep the folder on an encrypted volume), no schedule, no retention, no off-site copy, no WAL/PITR, restore tested only on the same Postgres container, restore into the live DB is intentionally not scripted.

### EV-014 addendum (2026-12-19): encrypted backups, retention, schedule
- `scripts/backup-crypt.mjs`: streaming AES-256-GCM (format `DBK1|iv|ciphertext|tag`), key from `DENTALIS_BACKUP_KEY` (base64, 32 bytes, `keygen` command). Decrypt writes `.partial` and renames only after the tag verifies.
- `backup.ps1` now refuses to run without a key (unless `-AllowUnencrypted`), deletes plaintext after encrypting, keeps the newest 14 timestamped folders (`-KeepLast`). `restore-verify.ps1` decrypts to a temp dir that is removed even on failure; RTO includes decryption.
- Verified: encrypted backup + restore PASS (20/20 tables, 4/4 files); wrong key -> rejected; flipped ciphertext byte -> rejected, no output file left; missing key -> backup refused; no leftover temp dirs.
- `scripts/register-backup-task.ps1` (Windows scheduled task, `-IntervalHours`, default 4) written but NOT registered (changes machine state; needs the user's decision). Until it runs, RPO is undefined.
- Still absent: key escrow/rotation, off-site copy, PITR/WAL archiving, restore into a fresh server (only same-container scratch DB tested).

### EV-015 (2026-12-19): performance baseline, DB level (measured)
- Setup: scratch DB cloned from schema, synthetic data via `scripts/perf/seed.sql`: 100k patients, 300k appointments, 175k invoices, 350k lines, 58k payments. PostgreSQL 17 in Docker on a dev workstation, single session, warm cache, 3 runs of `scripts/perf/queries.sql` (EXPLAIN ANALYZE execution time).
- Results (ms, range of 3 runs): patient search selective 5.6-7.4; common token 4.0-8.0; list page 1: 0.06-0.09; list offset 50000: 11.4-15.8; schedule day (all dentists) 23.2-32.5; day for one dentist 1.1-2.3; patient invoices 0.1-0.3; invoice detail 0.2-6.7. Indexes are used (trigram GIN for search, composite for schedule); no table scans on the measured paths.
- Backup/restore at that scale: backup 6.83 s, dump 52.8 MB encrypted; restore incl. decryption 28.05 s, 20/20 tables and 4/4 files verified. This is the first usable RTO figure for the DB part (~28 s for ~0.9M rows); it grows with data size and excludes provisioning a new server, API deploy and DNS.
- NOT measured: API/HTTP latency, concurrent load, cold cache, frontend metrics, file-store throughput. Synthetic uniform data; real distributions may differ. Deep offset pagination grows linearly (keyset pagination is a candidate if lists exceed ~100k rows per tenant).

### EV-016 (2026-12-19): HTTP load test, read-only mix (measured, partial)
- Setup: `scripts/perf/api-load.mjs` against a scratch API (port 5081, DB `dentalis_perf`, data as EV-015), authenticated session + CSRF, closed-loop workers, 20 s per level, mix of patient search/list/detail, schedule day, patient invoices, invoice detail. API, client and PostgreSQL share one workstation (c=50 includes CPU contention). `Security:ApiPermitPerMinute` was raised for the test; reads only, warm cache.
- Results (PostgreSQL parallel workers disabled for the scratch DB, see finding): c=1 81 rps, p50 11.3 / p95 30.7 / p99 38.5 ms; c=10 291 rps, p50 23.4 / p95 98.7 / p99 137.7 ms; c=50 315 rps, p50 130.7 / p95 329.7 / p99 453.4 ms; 0 errors. Slowest path: schedule day (c=50 p50 292 / p95 446 ms).
- Finding: with parallel query workers enabled, c=50 gave 66 rps, 33x HTTP 500, p95 2.4 s. Cause: Docker's default `/dev/shm` of 64 MB is exhausted by parallel workers (PostgreSQL error 53100). Mitigation applied in `infrastructure/dev/docker-compose.yml`: `shm_size: 256mb`. NOT YET VERIFIED: the running container has not been recreated, so the fix itself is untested.
- Rate limiter check (incidental): a rerun with the default `ApiPermitPerMinute` (1200) returned 1198 x 200 and 66838 x 429 in 15 s, i.e. the per-IP limit works. This rerun is not a performance result.
- NOT measured: writes, cold cache, mixed read/write, separate hosts, long soak, frontend metrics.
- Verification of the shm fix (same day): container recreated with `shm_size: 256mb` (HostConfig.ShmSize 268435456, healthy, data volume intact), scratch DB re-seeded, parallel workers ENABLED (default `max_parallel_workers_per_gather=2`). Result: c=10 163 rps, p50 42.7 / p95 151.9 ms, 0 errors; c=50 203 rps, p50 182 / p95 625 / p99 1267 ms, 0 errors (before the fix: 33x HTTP 500). Errors in API log: 0. Throughput is lower than the run without parallel workers (315 rps); the fresh container and freshly seeded DB were not pre-warmed or analyzed, so this is not a like-for-like comparison. Schedule day remains slowest (c=50 p50 486 / p95 881 ms).
- Analysis of the slowest path (schedule day): the synthetic data fills all 24 h with 10 dentists, i.e. ~480 appointments per day are returned per request (a realistic clinic day is ~100-200). The DB query itself is 23-32 ms with index use (EV-015); the remaining time is serialization of ~480 rows, the patient join and the per-request user directory lookup (`users.ListAsync`) in `AppointmentService.ListAsync`. No code change made: the number is dominated by the unrealistic row count, and optimizing without a realistic dataset would be speculative. Open options if real schedules prove slow: dentist/clinic filter by default in the UI, narrower DTO, caching the user directory per request.

### EV-017 (2026-12-19): optional AI port, disabled by default (INT-002, partial)
- Implemented: `IAiProvider` port + `AiOptions` (`Ai:Enabled=false` default), `AiService`, `OllamaAiProvider` (local Ollama-compatible `/api/generate`), `NullAiProvider`, endpoints `GET /api/ai/status`, `POST /api/ai/assist`, permission `ai.use` (Owner, Dentist; not Administrator/Receptionist/Manager).
- Guarantees enforced and tested: disabled install returns 404 on assist and never calls a provider; client picks only a whitelisted task (summarize, rephrase), instructions are fixed server-side and user text is delimited as data; output is a draft (`IsDraft=true`), capped, never saved to a record; audit records `ai.assist.<task>` only, never the text; provider failures return 503 without internal detail; endpoint must be loopback unless `Ai:AllowRemoteEndpoint` is set; model required when enabled.
- Evidence: unit 53/53 PASS (incl. 8 new AI tests), architecture 5/5 PASS, integration 63/63 PASS (incl. 11 new AI tests; full suite, real PostgreSQL via Testcontainers), build 0 warnings 0 errors.
- NOT verified: behavior against a real local model (no Ollama run here), real latency/quality, prompt-injection resistance beyond the delimiter design, UI. No clinical use of AI output is implemented or approved; any future clinical suggestion needs dentist sign-off (content stays UNVALIDATED).

## EV-018 — Demo launch with synthetic data (2026-12-19)
- `scripts/demo-run.ps1` starts the API on http://localhost:5081 against a separate database `dentalis_demo` (the working `dentalis` DB is untouched); `scripts/demo-seed.mjs` seeds it through the public API only (no SQL), synthetic data only.
- Result: PASS — 6 users (all roles), 30 patients, 68 appointments, 10 records (≈70% approved), 10 chart entries, 12 issued invoices with payments. UI via Vite on http://localhost:5173 proxies to 5081; `/api/setup/status` through the proxy returns initialized=true.
- NOT VERIFIED: Docker image build / `scripts/install.ps1` (prod stack) never completed in this session; Program.cs static-file/fallback change has no integration run yet.
- Clinical text in the demo is synthetic and UNVALIDATED.

## EV-019 — Analytics overview + 3D dashboard (2026-12-19)
- Backend: `GET /api/analytics/overview?months=` (permission `finance.read`; `AnalyticsService`, tenant-filtered projections). Checked on the demo API: 200; 6 monthly revenue points after `scripts/demo-backdate.sql` (demo DB only), outstanding debt 3300, 9 open invoices.
- Frontend: three.js `Bar3D` / `Donut3D` (lazy-loaded, reduced-motion aware, sr-only table for Bar3D), animated KPI cards, glass cards. `tsc --noEmit` PASS, `npm run build` PASS, `npm run lint` 0 errors (warnings only).
- NOT RUN: unit/integration tests for `AnalyticsService` (none written yet), tenant-isolation test for the endpoint, browser/WebGL visual check, accessibility check of Donut3D. INT-001 stays PARTIAL.

## EV-020 — Medical history / allergies (CLIN-002) (2026-12-19)
- `HealthItem` (append-only, closed with reason+author), endpoints `/api/patients/{id}/health`, migration `HealthItems`, UI `HealthHistory` with severe-allergy alert. `ClinicalTests` 5/5 PASS.
- NOT RUN: browser check. Content is UNVALIDATED until a dentist signs off.

## EV-021 — Inventory with batches, FEFO, write-off (ERP-001) (2026-12-19)
- Domain `StockItem/StockBatch/StockMovement`, `InventoryService`, permissions `inventory.read|write`, endpoints `/api/inventory/*`, migration `Inventory`, UI `/inventory` (ru/en/tg).
- `InventoryTests` 3/3 PASS on real PostgreSQL: FEFO order, shortage -> 409, expired receipt -> 400, write-off requires reason, movement log append-only, tenant isolation, Receptionist 403 / Dentist read-only.
- Build 0 errors/0 warnings; frontend tsc + vite build PASS, lint 0 errors.
- NOT RUN: full integration suite after these changes, browser check, skipping of expired batches on issue (an expired batch cannot be created via the API).

## EV-022 — Treatment plans with recorded consent (CLIN-004, part) (2026-12-19)
- `TreatmentPlan`/`TreatmentPlanItem` (Draft -> Proposed -> Accepted|Declined; Accepted -> Completed), endpoints `/api/patients/{id}/plans/*` (clinical.read/write), migration `TreatmentPlans`, UI `TreatmentPlans` on the patient page (ru/en/tg). Prices `decimal` (numeric(18,2)), check constraint >= 0; items of non-draft plans cannot be removed (DbContext guard + service rule); plans never deleted.
- `TreatmentPlanTests` 2/2 PASS on real PostgreSQL: items validated, propose needs items, consent requires a name, items frozen after acceptance, completion auto-closes plan, decline needs reason, Administrator 403, other tenant 404.
- Build 0 errors; frontend tsc/lint/build PASS.
- NOT DONE: printable/signed consent documents, e-signature, link plan -> invoice, browser check. Clinical content UNVALIDATED.

## EV-023 — Branches, rooms, chairs (CORE-005, part) (2026-12-19)
- `Room`/`Chair` (ITenantOwned, archived never deleted), `FacilityService`, endpoints `/api/clinic/branches|rooms|chairs/*` (write: `clinic.manage`), optional `Appointment.ChairId`, migration `Facilities` with PostgreSQL exclusion constraint `ex_appointments_chair_overlap`, UI block in clinic settings (ru/en/tg).
- `FacilityTests` 2/2 PASS on real PostgreSQL: chair double-booking -> 409 (different dentist/patient), no chair allowed, unknown/archived/foreign-tenant chair -> 400, tenant isolation, Dentist 403 on write.
- Full integration suite 71/71 PASS; backend build 0 errors; frontend `npm run build` PASS.
- NOT DONE: per-branch schedule filtering, chair picker in the appointment form, per-branch working hours, browser check of the new UI. Lint not re-run after the final change (output not captured).

## EV-024 — Waitlist and reminder worklist (CRM-002, part) (2026-12-19)
- `WaitlistEntry` (Waiting -> Booked|Removed, never deleted; unique waiting entry per patient via partial index), `WaitlistService`, endpoints `/api/waitlist` (+`/book`, `/remove`) and `/api/reminders?hours=` (permissions `appointments.read|write`), migration `Waitlist`, UI `/waitlist` (ru/en/tg). Booking reuses `AppointmentService.CreateAsync`, so dentist/patient/chair conflict protection applies.
- `WaitlistTests` 2/2 PASS on real PostgreSQL: duplicate -> 409, unknown patient/invalid range -> 400, booking closes entry, repeated booking -> 409, removal needs reason, tenant isolation (list and remove 404), Receptionist can read, reminders list only upcoming Scheduled/Confirmed appointments of the own tenant, invalid window -> 400.
- Full integration suite 73/73 PASS; architecture tests 5/5 PASS; backend build 0 errors; frontend tsc/lint (0 errors)/build PASS.
- Reminders are a staff worklist (tel: links); NOTHING is sent automatically. NOT DONE: queue/check-in board, online booking, SMS/messenger delivery with consent, reminder-sent marker, browser check of the new UI. Booking is two saves (appointment, then entry); a failure between them leaves the entry Waiting.

## EV-025 — Cash shifts and expenses (FIN-002, part) (2026-12-19)
- `CashShift` (one open shift per organisation via partial unique index; closed shift immutable, never deleted — DbContext guard) and `Expense` (never deleted, voided with author/time/reason; categories incl. Salary), `CashService`, endpoints `/api/cash/{shifts,current,open,close,expenses,expenses/{id}/void}` (read `finance.read`, write `finance.write`), migration `CashAndExpenses`, UI `/cash` (ru/en/tg).
- Expected cash = opening float + Cash payments − Cash reversals − non-voided cash expenses of the shift; Card/Transfer do not count. Cash expenses require an open shift; expenses of a closed shift cannot be voided.
- `CashTests` 2/2 PASS on real PostgreSQL: expected 144.50 and difference −4.50 in the reconciliation scenario, double open/close -> 409, invalid amounts -> 400, void needs reason and is once-only, tenant isolation, Manager read-only (403 on write), Dentist 403.
- Full integration suite 75/75 PASS; architecture 5/5 PASS; backend build 0 errors/0 warnings; frontend tsc PASS, lint 0 errors (pre-existing warnings only).
- NOT DONE: payroll calculation (rates, advances, periods), per-cashier shifts, cash-in/out other than invoice payments, browser check of `/cash`, Z-report export (DIST-003).

## EV-026 — Equipment, sterilization log, lab orders (ERP-002, part) (2026-12-19)
- `Equipment` (service dates, archive; never deleted), `SterilizationCycle` (append-only: Modified/Deleted rejected by DbContext guard; autoclave only; unique BatchCode per organisation -> 409; failed cycle requires a note), `LabOrder` (Sent/Received/Cancelled; cancel needs a reason; FDI tooth 11–85; due ≥ sent; cost decimal(18,2)). `OperationsService`, endpoints `/api/operations/*` (read `inventory.read`, write `inventory.write`), migration `Operations`.
- UI `/operations` (tabs Equipment / Sterilization / Lab; "service due" and "overdue" badges), i18n ru/en/tg.
- `OperationsTests` 2/2 PASS on real PostgreSQL. Architecture 5/5 PASS; backend build 0/0; frontend tsc + vite build PASS, lint 0 errors.
- NOT DONE: linking sterilization batches to patient visits/instruments, consumable write-off, lab price list, browser check of `/operations`, full integration suite 77/77 PASS.

## EV-027 — Excel export of the cash shift Z-report (DIST-003, part) (2026-12-19)
- Dependency-free `XlsxWriter` (System.IO.Compression; inline text cells, never formulas; XML-escaped, control characters stripped). `GET /api/cash/shifts/{id}/export.xlsx` (`finance.read`, audited as `cash.shift.exported`): sheet "Z-report" (opening, cash in/out, expected, counted, difference) + sheet "Expenses". UI: "Excel" link per closed shift on `/cash`, i18n ru/en/tg.
- `ExportTests` 1/1 PASS: totals present, hostile description escaped and XML well-formed, unknown id -> 404, other tenant -> 404.
- PDF: printable Z-report page `/cash/shifts/:id/print` (print stylesheet, no dependency; "Print / PDF" -> browser "Save as PDF", so Cyrillic/Tajik use system fonts; shell chrome hidden via `print:` variants). Chosen over a PDF library to avoid a dependency; a server-side PDF remains an option if automated delivery (e-mail/archive) is needed. Frontend tsc/lint/build PASS; actual print/PDF output NOT RUN (no browser check).
- NOT DONE: other reports (patients, debts, analytics), browser check of the download.

## EV-028 — Anatomical 3D tooth viewer "tooth scanner" (DENT-004) (2026-12-24)
- Replaces the procedural viewer. Five switchable dimensions: 3D form (views, gums, mouth opening), 4D time (timeline of the tooth journal), 5D depth (X-ray view; a tooth opens through enamel and dentin to the pulp), 6D numbers (volume shares, mm on the cut, chart statistics, depth probe), 7D life (pulse, vessels, nerve; illustrative). Geometry: BodyParts3D, CC BY 4.0, modified (`teeth3d/ATTRIBUTION.md`). No backend change, no new dependency.
- `npm run build` PASS (viewer chunk 86 kB, `teeth.bin` 696 kB, both lazy); `npm run lint` 0 errors.
- Browser check in Chrome with the real `ToothChart` and a **mocked API**: tooth selection, opening, surface click fills the entry form, read-only user cannot pick surfaces, depth probe, Escape, primary teeth, dark/light, reduced motion, full screen, ru/en/tg, 390 px without horizontal overflow, failed asset load and retry: PASS.
- History (`includeResolved=true`, an audited read) is requested only after 4D is switched on: 0 requests before, 1 after.
- NOT RUN: real API and database, existing Playwright specs, Firefox/Safari, a physical phone, screen reader. Delivery of `.bin` was checked only against the content-type list of ASP.NET static files, not by a request. No automated tests written, on the user's request.
- Content is `UNVALIDATED`: numbers in `docs/research/SOURCES.md`, Tajik terms need a native dentist.

## EV-030 — Tabassum design round (CORE-004, DENT-002) (2026-12-24)
- Display name and logo Tabassum, own icon set, clock and date block, navigation by role, sign-in screens, ru/tg/en text modules, 2D tooth chart, profiles (`/api/profile`), schedule load and waiting time with slot and candidate suggestions, stock forecast.
- Results: see EV-035. Contracts: `docs/design/BUILD_CONTRACTS.md`.
- NOT DONE: trademark check, native Tajik review.

## EV-031 — Online booking (CRM-002, part) (2026-12-25)
- Public `/book/{slug}` without sign-in; a request becomes an appointment only after staff confirm it. Honeypot, rate limits, limits per phone and organisation, same 404 for unknown and disabled links.
- Covered by `BookingTests` (part of the integration run in EV-035). Edge: public request with calendar file (.ics) and the staff request list: PASS.
- Limits are listed in `docs/project/NEXT.md` item 6.

## EV-032 — Printable documents and consents (CLIN-004, part) (2026-12-25)
- Templates with versions and dentist approval, placeholders, issue to a patient, signature record, voiding, print page. Unapproved texts print with a draft mark.
- Covered by `DocumentTests`. Edge: template list and print view: PASS.
- Starter texts are NOT reviewed by a dentist or a lawyer. A printed or saved PDF on paper size was not checked.

## EV-033 — Doctors payroll (FIN-002, part) (2026-12-25)
- Rules (percent + fixed, effective date), runs for a period, adjustments, post, reverse, discard. Basis: plan items done in the period. Permissions `payroll.read/manage`: Owner and Administrator.
- Covered by `PayrollTests` and unit tests. Edge: page and run view: PASS.
- Gaps are listed in `docs/project/NEXT.md` item 5. Taxes are not calculated.

## EV-034 — Patient education and sound (EDU-001, DENT-004) (2026-12-25)
- Own 3D animation on the BodyParts3D tooth (CC BY 4.0, attribution on the page): healthy, plaque, tartar, white spot, dark spot, dentin, pulp, loss, prevention. No video from third-party services, no new dependency, no backend change.
- Sound is made with Web Audio; narration uses the browser speech synthesis. Public `/learn`, in-app `/education` for all roles; sound toggle in the 3D viewer, off by default.
- Vitest covers the stage model and narration. Edge: all nine stages in ru light 1280 px and tg dark 390 px, no horizontal overflow; no sound before a user gesture; Russian voice starts; pause keeps the position; Tajik shows a "no voice" note; viewer sound toggle is remembered. PASS.
- Found and fixed during the check: brush head detached from the handle; spots hidden on stages 4–5; plaque barely visible.
- NOT RUN: listening by ear, English page, fallback without WebGL, reduced motion, other browsers.
- Content is `UNVALIDATED`: stages and texts need a dentist, Tajik needs a native speaker.

## EV-035 — Full verification of the 2026-12-24/25 work
- `dotnet build`: 0 warnings, 0 errors. Unit 128/128, Architecture 5/5, Integration 116/116 (real PostgreSQL). Backend unchanged after this run.
- Frontend: `tsc -b` PASS, Vitest 146/146 (23 files), `vite build` PASS, `npm run lint` exit 0 with warnings.
- Playwright 6/6 in Edge (`channel: msedge`, temporary config; bundled Chromium not installed) on a separate database. On an empty database 4 specs fail if `smoke` does not run first, because it performs first-time setup. No test was weakened.
- Browser walk with demo data in Edge (ru light 1440 px, tg dark 390 px, roles in en): home, schedule, patients and patient card, inventory, operations, cash, waitlist, users, audit, settings, documents, payroll, booking, profile, sign-in. PASS. `/facilities` NOT RUN.

## EV-036 — Round 3: clinic modules (2026-12-25)
- Written: specialty charts, live queue with a public board, consented messages, reports, patient merge with undo, care tasks, MFA policy/QR/reset, file encryption and visit/tooth binding, sterilization links and recall, booking slot hold, payroll rule corrections and pay by money received, document reissue, dictation. Migration `ClinicModules` (24 tables).
- PASS: solution build; Unit 245/245; Architecture 5/5; Security 46/46; `tsc -b`; Vitest 238/238 (34 files); `npm run build`; lint has warnings only. `ef migrations has-pending-model-changes`: none.
- PASS: the migration applied to two empty databases in a separate PostgreSQL 17 container; `demo-seed.mjs` ran against the new API.
- Integration, run 1: 85 of 181 passed, 96 failed with 429 from the general rate limit (1200 per minute per address). The limit was raised in the test host only and got its own test.
- Integration, run 2: BLOCKED, no result. Docker Desktop's virtual machine stopped during the run (8 GB machine, under 1 GB free while the run and a second stack were active).
- Integration, final run, alone: PASS 185/185 on real PostgreSQL.
- Playwright: PASS 6/6 in Edge on a new empty database, against the final production build served by the API.
- Migration `ClinicModules`: PASS on empty databases, on a copy of the development database, then on the development database itself (backup taken first).
- Browser walk on demo data (Edge, no console errors, failed requests or untranslated keys): owner 23 pages at 1440 px; all pages at 390 px in the dark theme; dentist, reception and administrator menus.
- Browser flows, PASS: arrival → ticket → call shown on the public board (codes only) → start → finish; board link create and replace; automation preview 29 / created 29 tasks; payroll rule and draft run (1000 a month, 25 of 31 days = 806.45); all 7 reports and one xlsx download; merge comparison; perio entry by keyboard, totals checked by hand, draft saved; MFA QR form; reminder preparation refuses patients without consent (8 of 8).
- Defects found in the browser and fixed: theme script blocked by CSP (moved to a file, policy unchanged); 5 px horizontal overflow on phones; English number format in Russian charts; audit log showed raw codes (now names in three languages, with a test that fails on a missing one); current menu item out of view; ticket number and perio labels wrapped badly.
- NOT RUN: migration `Down`; posting a payroll run, performing a merge, sterilization recall and slot hold through the UI (covered by integration tests only); QR scan with a real phone; sound by ear; dictation with a microphone; browsers other than Edge.
