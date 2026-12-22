# BASELINE (2026-12-18)

- Repo: `origin` = github.com/abdullo-yakubov/DENTARIS-OS; one commit (`Initial commit`); all work untracked on `main`.
- Present before this session: complete backend (5 projects, `Initial` migration), React frontend, Unit/Integration/Architecture tests, dev compose, `.env.example`.
- Missing before this session: `CLAUDE.md`, `AGENTS.md`, all of `docs/`, `.github/workflows`, E2E and Security tests.
- Toolchain: .NET 10.0.404, Node 22.22.0, Docker 29.9.3 (daemon must be started manually), Python present, Ollama client 0.40.22 (no running server). `psql` not installed (not needed: tests use Testcontainers).
- MCP: GitHub plugin failed to connect (bad Authorization header) — GitHub operations unavailable until fixed.
- Machine note: shared MSBuild/Roslyn servers hang the build; use `-m:1 -p:UseSharedCompilation=false`.
