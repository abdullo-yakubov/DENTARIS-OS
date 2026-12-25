# Tabassum — project rules

Independent dental platform (Dushanbe first, then Central Asia). **DentalLocal CRM is a separate product: never modify or merge it.**
Respond to the user in Russian; code and identifiers in English. Global standard: `~/.claude/CLAUDE.md`.

## Start of every session
1. Read `docs/project/STATE.md` then `docs/project/NEXT.md`. Read only the relevant `REQUIREMENTS.md` sections.
2. `git status`; do not rescan the whole repo. Use Grep/Glob first.
3. Do not redo research that is in `docs/research/` and still current.

## Stack
.NET 10, ASP.NET Core minimal APIs, EF Core + Npgsql, ASP.NET Identity (cookie + CSRF), PostgreSQL 17.
React 19, TypeScript strict, Vite, Tailwind 4, Radix, TanStack Query/Table, RHF + Zod, i18next (ru/en/tg), ECharts.
Layout: `src/Tabassum.{Domain,Application,Infrastructure,Api,Contracts}`, `frontend/`, `tests/{Unit,Integration,Architecture,Security,E2E}`.
Modular monolith, Clean Architecture: Domain depends on nothing (enforced by `tests/Architecture`).

## Commands (verified 2026-12-18)
- Build backend: `dotnet build Tabassum.slnx -m:1 -p:UseSharedCompilation=false` (≈4 min cold; the shared build server hangs on this machine).
- Unit: `dotnet test tests/Unit/Tabassum.UnitTests.csproj`
- Architecture: `dotnet test tests/Architecture/Tabassum.ArchitectureTests.csproj`
- Integration (real PostgreSQL via Testcontainers, **Docker Desktop must be running**, ≈9 min): `dotnet test tests/Integration/Tabassum.IntegrationTests.csproj`
- Frontend (in `frontend/`): `npm run build` (tsc + vite), `npm run lint`
- Dev DB: `scripts/dev-init.ps1` (creates gitignored `.env`), `docker compose -f infrastructure/dev/docker-compose.yml up -d`, API: `scripts/dev-api.ps1` (http://localhost:5080), UI: `npm run dev` (http://localhost:5173).

## Non-negotiable rules
- Every tenant-owned entity implements `ITenantOwned`; isolation is enforced by global query filters. Any new entity needs a tenant-isolation test.
- Authorization via permissions (`Domain/Security/Access.cs`), never role-name checks in handlers. Administrators have NO clinical access by design.
- Money: `decimal` / PostgreSQL `numeric`. Posted financial and approved medical records are immutable; corrections are new versions or reversing entries, with author, time and reason.
- Business rules live on the server. UI only renders and validates input.
- Never commit secrets or `.env`; no real patient data anywhere; no real notifications in tests.
- Never weaken a test or security control to get green. Report PASS / FAIL / BLOCKED / NOT RUN honestly; a requirement is VERIFIED only with evidence in `docs/audit/EVIDENCE.md`.
- No commit/push/merge without explicit user authorization. No destructive git or DB operations.
- Clinical content (dictionaries, forms, rules) is `UNVALIDATED` until a dentist signs it off; never claim medical readiness.

## Docs map
`docs/project/` spec, roadmap, requirements, state, next · `docs/architecture/` overview, DB, `DECISIONS/` ADRs · `docs/security/THREAT_MODEL.md` · `docs/design/DESIGN_SYSTEM.md` · `docs/research/` · `docs/audit/` baseline and evidence.
Update `STATE.md`, `NEXT.md`, `REQUIREMENTS.md`, `EVIDENCE.md` at the end of every work session.

## Naming note
Project name is **Tabassum** (renamed from Dentalis, 2026-12-25). Code, namespaces, folders and UI use Tabassum. Runtime/data identifiers intentionally keep the old name to avoid losing local data: PostgreSQL DB/user `dentalis`, volume `dentalis-os-pgdata`, containers, compose project names, `DENTALIS_*` env vars and the `ConnectionStrings__Dentalis` key. Renaming them needs a separate data migration.
