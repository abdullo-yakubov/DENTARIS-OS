# Architecture overview

Modular monolith, Clean Architecture. Dependencies point inward and are enforced by `tests/Architecture`:

```
Api ──► Application ──► Domain
 │          ▲
 └► Infrastructure ──► Application, Domain      Contracts = pure DTOs (no logic)
```

- **Domain**: entities, invariants (`Appointment` time/status rules), `ITenantOwned`, permissions/roles.
- **Application**: services (`PatientService`, `AppointmentService`, `ClinicService`, `UserService`, `SetupService`, `AuditWriter`), abstractions (`IAppDbContext`, `ITenantContext`), errors.
- **Infrastructure**: EF Core `DentalisDbContext` (global tenant query filters), Identity, migrations.
- **Api**: minimal-API endpoints, cookie auth + antiforgery, rate limiting, security headers, ProblemDetails exception handler, health checks (`ready` tag → database).

Tenant isolation: every tenant-owned entity carries `OrganizationId`; a global query filter is derived from `ITenantContext` (claims). A test fails if an `ITenantOwned` entity lacks the filter.

Planned modules (not yet created): Clinical, Dentistry, Imaging, Finance, Inventory, Laboratory, Sterilization, Communication, Analytics, Intelligence, Backup. They are added as folders/namespaces inside the existing projects, not as separate services (see DECISIONS/0001).
