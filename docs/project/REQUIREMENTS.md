# REQUIREMENTS

Status: NOT_STARTED / IN_PROGRESS / PARTIAL / IMPLEMENTED_UNVERIFIED / VERIFIED / BLOCKED / NOT_APPLICABLE.
VERIFIED only with an entry in [EVIDENCE.md](../audit/EVIDENCE.md). Scope: R1 = first commercial release, R2 = extended, R3 = research.

| ID | Requirement | Scope | Status |
|---|---|---|---|
| CORE-001 | Organization registration on first run | R1 | VERIFIED (EV-003) |
| CORE-002 | Clinic settings | R1 | VERIFIED (EV-003) |
| CORE-003 | Users and roles (Owner, Administrator, Dentist, Receptionist, Manager) | R1 | VERIFIED (EV-003) |
| CORE-004 | Localization ru/en/tg | R1 | IMPLEMENTED_UNVERIFIED |
| CORE-005 | Branches, rooms, chairs | R1 | PARTIAL |
| CLIN-001 | Basic patient card + search | R1 | VERIFIED (EV-003) |
| CLIN-002 | Medical history, allergies, contraindications | R1 | PARTIAL (backend+UI+integration test; UNVALIDATED clinical content; EV-020) |
| CLIN-003 | Versioned medical records (Draft/Approved/Amended/Archived) | R1 | IMPLEMENTED (API + tests EV-008; UI built, not browser-verified; clinical content UNVALIDATED) |
| CLIN-004 | Treatment plans, consents, documents | R1 | PARTIAL (plans + recorded consent: backend+UI+2 integration tests; documents/printable consent forms NOT started; EV-022) |
| CLIN-005 | Duplicate-patient detection (no auto-merge) | R1 | PARTIAL (covered by patient search test EV-003; merge workflow absent) |
| DENT-001 | FDI tooth model, permanent/primary/mixed | R1 | IMPLEMENTED (domain+API+tests EV-008; mixed dentition view absent) |
| DENT-002 | 2D odontogram | R1 | NOT_STARTED |
| DENT-003 | Periodontal, endo, implant, ortho charts | R2 | NOT_STARTED |
| DENT-004 | 3D viewer (shares the 2D domain model) | R2 | NOT_STARTED |
| IMG-001 | Protected image storage bound to patient/visit/tooth | R1 | PARTIAL (patient attachments IMPLEMENTED, EV-013; visit/tooth binding, encryption, AV scan absent) |
| IMG-002 | DICOM/PACS | R3 | NOT_STARTED |
| CRM-001 | Appointments, conflict protection, cancel, status | R1 | VERIFIED (EV-003) |
| CRM-002 | Waitlist, queue, reminders, online booking | R2 | PARTIAL (waitlist + reminder worklist, EV-024; no queue, no online booking, no automatic sending) |
| FIN-001 | Invoices, payments, partial payment, debt | R1 | IMPLEMENTED_UNVERIFIED (API + 6 integration + 5 unit tests EV-010; UI built, not browser-verified; no debt report) |
| FIN-002 | Refunds/reversals, cash shifts, expenses, payroll | R1 | PARTIAL (payment reversal + invoice void, EV-010; cash shifts with reconciliation + expenses incl. salary category, EV-025; payroll calculation/schedules NOT_STARTED) |
| ERP-001 | Inventory, batches, FEFO, write-off | R1 | PARTIAL (backend+UI, 3 integration tests PASS; no browser check; EV-021) |
| ERP-002 | Sterilization traceability, equipment, laboratories | R2 | PARTIAL |
| INT-001 | Business analytics (revenue, debt, load) | R1 | PARTIAL (API+3D dashboard; EV-019; no AnalyticsService tests) |
| INT-002 | Local AI, voice input | R3 | PARTIAL (AI port off by default, loopback-only provider, draft-only output, audit without text; EV-017; no real-model run, no UI, no voice) |
| SEC-001 | Tenant isolation (query filters) | R1 | VERIFIED (EV-003) |
| SEC-002 | RBAC + permission authorization | R1 | VERIFIED (EV-003) |
| SEC-003 | CSRF, login rate limiting, lockout (EV-003); cookie flags untested | R1 | PARTIAL |
| SEC-004 | Audit trail | R1 | PARTIAL (writes exist; no immutability test) |
| SEC-005 | MFA | R1 | IMPLEMENTED (EV-012; gaps: QR, enforced policy, admin reset) |
| SEC-006 | Encrypted backups | R1 | PARTIAL (AES-256-GCM backups, retention, verified restore drill, scheduled task DentalisOS-Backup registered (every 4 h, RPO <= 4 h while machine on and DB container running; key stored in user env on the same machine); EV-014/015/016; off-site copy, key escrow, PITR absent) |
| DIST-001 | Docker dev DB | R1 | IMPLEMENTED_UNVERIFIED |
| DIST-002 | CI pipeline | R1 | IMPLEMENTED_UNVERIFIED |
| DIST-003 | PDF / Excel export | R1 | PARTIAL |
