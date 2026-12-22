# NEXT

00. Done: EV-023 CORE-005, EV-024 CRM-002, EV-025 FIN-002, EV-026 ERP-002, EV-027 DIST-003 Excel (partial each). Next: DIST-003 more reports (patients, debts, analytics) + browser check of print/PDF, CLIN-004 consent docs, AnalyticsService tests, browser check of /facilities, /waitlist, /cash.

0. PROMPT 03/03 received (AI, Shield, Vault, performance, distribution, audit). NOT started beyond security negative tests (EV-009). Missing prerequisites: Prompt 02 Part 2A UI and Part 2B (finance, CRM, ERP). Order: (MFA done, EV-012) protected file storage → backup/restore (done EV-014, task registered) → perf baseline DB-level (EV-015) and HTTP read load (EV-016) done; next: re-measure schedule day with a realistic dataset (~150 rows/day; not optimized, see EV-016) → (AI port done, EV-017; next: AI UI toggle in settings, optional) → distribution (Docker Compose, wizard) → audit.
1. Close gate 01: add `test` script + first Vitest tests; configure Playwright and the first-run E2E (setup → login → patient → appointment → visible in schedule).
2. Fill `tests/Security` (CSRF required, rate limit on login, Administrator denied clinical.*, cookie flags).
3. Ask the user to authorize the first commit; commit foundation as one logical commit.
4. (done, EV-008) Clinical slice API. Remaining: records UI, allergies/history (CLIN-002).
5. Part 2A slice 2 — 2D SVG odontogram bound to that model (keyboard navigation, non-color markers).
6. (done, EV-010, EV-025) Finance ledger, cash shifts, expenses. Remaining: debt report; payroll (FIN-002).
7. (partly done, EV-004) Browser smoke passes. Next: improve 3D models (currently crude), extend E2E (records, reversal/void), get user visual feedback.
8. Next slices: CRM/ERP/insights, imaging, documents (PDF/Excel).
