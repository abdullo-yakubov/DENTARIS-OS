# STATE

Updated: 2026-12-25 · Next tasks: [NEXT.md](NEXT.md) · Evidence: [../audit/EVIDENCE.md](../audit/EVIDENCE.md)

## Current level
Product display name is **Tabassum**; code, namespaces, database and storage keys stay `Tabassum`. No trademark check.
Level 01–03 (foundation): technical gate partially passed. Parts of later levels are built (see [REQUIREMENTS.md](REQUIREMENTS.md)). Nothing is medically or legally validated.

## Round 3 (2026-12-25, EV-036): last verified run
- New: specialty charts, queue and public board, messages, reports, patient merge, care tasks, MFA policy, file encryption, sterilization recall, payroll and booking fixes, readable audit log.
- PASS: build, Unit 245, Architecture 5, Security 46, Integration 185, Vitest 238, frontend build, Playwright 6/6 on an empty database, browser walk by role. The migration is applied to the development database.
- What was not run is listed at the end of EV-036.
- Run integration tests alone: this machine has 8 GB of memory, and a second stack beside them stopped Docker.

## Previous verified run (2026-12-25, EV-035, before round 3)
- Backend build 0 warnings / 0 errors; Unit 128/128; Architecture 5/5; Integration 116/116 on real PostgreSQL.
- Frontend `tsc -b` PASS; Vitest 146/146 (23 files); `vite build` PASS; `npm run lint` exit 0, warnings only.
- Playwright 6/6 in Edge on a clean, separate database.

## Built in the 2026-12-24/25 rounds
- Tabassum brand, icon set, clock and date block, ru/tg/en text modules, 2D tooth chart, profiles for all roles, schedule load and waiting time, stock forecast (EV-030).
- Online booking with staff confirmation (EV-031), printable documents and consents (EV-032), doctors' payroll (EV-033).
- Patient education "what happens if you do not brush": own 3D animation, nine stages, narration and sound; public `/learn`, in-app `/education`; optional sound in the 3D viewer (EV-034).

## Earlier, still valid
First-run setup, login/CSRF/MFA, RBAC, users, patients, appointments, medical records, tooth journal, anatomical 3D viewer, treatment plans, finance ledger, cash shifts, expenses, inventory (batches, FEFO), equipment/sterilization/lab, waitlist, protected patient files, audit log, encrypted backups, optional AI port (off).

## Not done / blockers
- Clinical content (dictionaries, tooth numbers, education texts and stages, starter documents) is `UNVALIDATED`: needs a dentist; document texts also need a lawyer.
- Tajik texts need a native speaker. Browsers usually have no Tajik voice, so narration shows subtitles only.
- Playwright specs depend on order: `smoke` must be first on an empty database (it runs first-time setup).
- Only Edge was used for browser checks. Firefox, Safari, a physical phone, a screen reader and an accessibility audit: NOT RUN.
- `tests/E2E` is empty; OpenTelemetry and HTTPS deploy config are not implemented.
- CI workflow has never run on GitHub.
- Competitive research is PARTIAL ([../research/COMPETITORS.md](../research/COMPETITORS.md)).
- Write and cold-cache load tests NOT RUN.
- The 2026-12-24/25 work, including round 3, is uncommitted.
- In production the API should use a database role that does not own the tables: an owner can disable the append-only triggers.
- `src/Tabassum.Api/storage` is not gitignored and four uploaded files are tracked in git; owner decision needed.
- EV-029 is referenced by older notes but has no entry in EVIDENCE.md.

## Rename (2026-12-25)
Проект переименован в Tabassum: папки, namespaces, DbContext, UI, новый логотип (улыбка). Application/Services разложен по feature-папкам. Технические идентификаторы БД/Docker/env сохранены (см. CLAUDE.md, Naming note).
