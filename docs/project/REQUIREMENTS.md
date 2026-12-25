# REQUIREMENTS

Status: NOT_STARTED / IN_PROGRESS / PARTIAL / IMPLEMENTED_UNVERIFIED / VERIFIED / BLOCKED / NOT_APPLICABLE.
VERIFIED only with an entry in [EVIDENCE.md](../audit/EVIDENCE.md). Scope: R1 = first commercial release, R2 = extended, R3 = research.

| ID | Requirement | Scope | Status |
|---|---|---|---|
| CORE-001 | Organization registration on first run | R1 | VERIFIED (EV-003) |
| CORE-002 | Clinic settings | R1 | VERIFIED (EV-003) |
| CORE-003 | Users and roles (Owner, Administrator, Dentist, Receptionist, Manager) | R1 | VERIFIED (EV-003) |
| CORE-004 | Localization ru/en/tg | R1 | IMPLEMENTED_UNVERIFIED (key parity tested; native Tajik review open; EV-030) |
| CORE-005 | Branches, rooms, chairs | R1 | PARTIAL |
| CLIN-001 | Basic patient card + search | R1 | VERIFIED (EV-003) |
| CLIN-002 | Medical history, allergies, contraindications | R1 | PARTIAL (backend+UI+integration test; UNVALIDATED clinical content; EV-020) |
| CLIN-003 | Versioned medical records (Draft/Approved/Amended/Archived) | R1 | IMPLEMENTED (API + tests EV-008; UI built, not browser-verified; clinical content UNVALIDATED) |
| CLIN-004 | Treatment plans, consents, documents | R1 | PARTIAL (plans + recorded consent EV-022; document templates, approval, printable consents, signature record EV-032; texts not reviewed by dentist or lawyer) |
| CLIN-005 | Duplicate-patient detection (no auto-merge) | R1 | VERIFIED (duplicate search, comparison, merge with undo; EV-036; merge itself tested by integration tests, comparison in the browser) |
| DENT-001 | FDI tooth model, permanent/primary/mixed | R1 | IMPLEMENTED (domain+API+tests EV-008; mixed dentition view absent) |
| DENT-002 | 2D odontogram | R1 | IMPLEMENTED (redrawn chart on the patient page, checked in Edge; EV-030) |
| DENT-003 | Periodontal, endo, implant, ortho charts | R2 | IMPLEMENTED_UNVERIFIED (integration tests PASS, perio also in the browser; perio, endo, implant, ortho charts; content UNVALIDATED; EV-036) |
| DENT-004 | 3D viewer (shares the 2D domain model) | R2 | IMPLEMENTED (EV-028, EV-029: browser check with the real API; dentist sign-off open) |
| IMG-001 | Protected image storage bound to patient/visit/tooth | R1 | PARTIAL (visit/tooth binding and optional encryption at rest EV-036, integration-tested; AV scan absent) |
| IMG-002 | DICOM/PACS | R3 | NOT_STARTED |
| CRM-001 | Appointments, conflict protection, cancel, status | R1 | VERIFIED (EV-003) |
| CRM-002 | Waitlist, queue, reminders, online booking | R2 | VERIFIED (waitlist EV-024, online booking EV-031; slot hold, queue with public board, messages prepared with consent EV-036; messages are sent by staff, not automatically) |
| FIN-001 | Invoices, payments, partial payment, debt | R1 | IMPLEMENTED_UNVERIFIED (API + 6 integration + 5 unit tests EV-010; UI built, not browser-verified; no debt report) |
| FIN-002 | Refunds/reversals, cash shifts, expenses, payroll | R1 | PARTIAL (reversal + void EV-010; cash shifts + expenses EV-025; payroll EV-033, extended in EV-036; no taxes) |
| ERP-001 | Inventory, batches, FEFO, write-off | R1 | PARTIAL (backend+UI, 3 integration tests PASS; no browser check; EV-021) |
| ERP-002 | Sterilization traceability, equipment, laboratories | R2 | PARTIAL (sterilization cycles linked to visits, recall with exposed patients; EV-036, integration-tested, recall not run in the browser) |
| INT-001 | Business analytics (revenue, debt, load) | R1 | PARTIAL (API+3D dashboard; EV-019; no AnalyticsService tests) |
| INT-002 | Local AI, voice input | R3 | PARTIAL (AI port off by default EV-017; assistant UI and dictation written in EV-036, dictation not tried with a microphone; no real-model run) |
| SEC-001 | Tenant isolation (query filters) | R1 | VERIFIED (EV-003) |
| SEC-002 | RBAC + permission authorization | R1 | VERIFIED (EV-003) |
| SEC-003 | CSRF, login rate limiting, lockout (EV-003); cookie flags untested | R1 | PARTIAL |
| SEC-004 | Audit trail | R1 | VERIFIED (append-only triggers in the database; EV-036) |
| SEC-005 | MFA | R1 | IMPLEMENTED (EV-012; QR, enforced policy with a grace period, admin reset EV-036; not scanned with a real phone) |
| SEC-006 | Encrypted backups | R1 | PARTIAL (AES-256-GCM backups, retention, verified restore drill, scheduled task DentalisOS-Backup registered (every 4 h, RPO <= 4 h while machine on and DB container running; key stored in user env on the same machine); EV-014/015/016; off-site copy, key escrow, PITR absent) |
| DIST-001 | Docker dev DB | R1 | IMPLEMENTED_UNVERIFIED |
| DIST-002 | CI pipeline | R1 | IMPLEMENTED_UNVERIFIED |
| DIST-003 | PDF / Excel export | R1 | PARTIAL (xlsx download checked; PDF only through the browser print dialog, not checked; Z-report EV-027; debts, receipts, schedule quality and other reports with xlsx export EV-036) |
| EDU-001 | Patient education: consequences of not brushing (3D animation, narration) | R2 | IMPLEMENTED (EV-034; content UNVALIDATED) |
