namespace Dentalis.Infrastructure.Persistence.Sql;

/// <summary>Database-level protection that EF Core cannot express: the call log is append-only even outside the application.</summary>
public static class QueueSql
{
    public const string Up = """
        CREATE OR REPLACE FUNCTION queue_calls_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'QueueCalls is append-only';
        END $$;

        CREATE TRIGGER trg_queue_calls_append_only BEFORE UPDATE OR DELETE ON "QueueCalls"
            FOR EACH ROW EXECUTE FUNCTION queue_calls_append_only();
        """;

    public const string Down = """
        DROP TRIGGER IF EXISTS trg_queue_calls_append_only ON "QueueCalls";
        DROP FUNCTION IF EXISTS queue_calls_append_only();
        """;
}
