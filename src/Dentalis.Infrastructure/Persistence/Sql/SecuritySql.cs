namespace Dentalis.Infrastructure.Persistence.Sql;

/// <summary>
/// Makes the audit log append-only inside PostgreSQL, so raw SQL and bulk EF operations are refused too.
/// The table owner can still drop or disable the trigger; production should connect with a role that does not own the table.
/// </summary>
public static class SecuritySql
{
    public const string Up = """
        CREATE OR REPLACE FUNCTION dentalis_audit_append_only() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'Audit entries are immutable (% is not allowed).', TG_OP
                USING ERRCODE = 'integrity_constraint_violation';
        END;
        $$;

        DROP TRIGGER IF EXISTS trg_audit_entries_append_only ON "AuditEntries";
        CREATE TRIGGER trg_audit_entries_append_only
            BEFORE UPDATE OR DELETE OR TRUNCATE ON "AuditEntries"
            FOR EACH STATEMENT EXECUTE FUNCTION dentalis_audit_append_only();

        -- Fires even when a session sets session_replication_role = replica.
        ALTER TABLE "AuditEntries" ENABLE ALWAYS TRIGGER trg_audit_entries_append_only;
        """;

    public const string Down = """
        DROP TRIGGER IF EXISTS trg_audit_entries_append_only ON "AuditEntries";
        DROP FUNCTION IF EXISTS dentalis_audit_append_only();
        """;
}
