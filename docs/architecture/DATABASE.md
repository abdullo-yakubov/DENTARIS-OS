# Database

PostgreSQL 17 via Npgsql/EF Core. Migrations: `src/Dentalis.Infrastructure/Persistence/Migrations` (current: `Initial`, 20261217103412). `Database__AutoMigrate` controls startup migration (dev only).

Rules: parameterized access via EF; `numeric` for money; tenant filter on every owned table; concurrency tokens on mutable aggregates; no destructive migration without a data-loss review and a backup.
Verification: integration tests run on a throwaway PostgreSQL container, never on a user database.
