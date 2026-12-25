namespace Tabassum.Infrastructure.Persistence.Sql;

/// <summary>
/// Database-level protection of the append-only tables and of same-organization links, so that it holds for any client.
/// The migration runs <see cref="Up"/> after creating the tables and <see cref="Down"/> before dropping them.
/// </summary>
public static class CareTasksSql
{
    public const string Up = """
        CREATE OR REPLACE FUNCTION dentalis_care_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
        END $$;

        CREATE TRIGGER trg_care_task_events_append_only BEFORE UPDATE OR DELETE ON "CareTaskEvents"
            FOR EACH ROW EXECUTE FUNCTION dentalis_care_append_only();
        CREATE TRIGGER trg_sterilization_uses_append_only BEFORE UPDATE OR DELETE ON "SterilizationUses"
            FOR EACH ROW EXECUTE FUNCTION dentalis_care_append_only();
        CREATE TRIGGER trg_sterilization_recalls_append_only BEFORE UPDATE OR DELETE ON "SterilizationRecalls"
            FOR EACH ROW EXECUTE FUNCTION dentalis_care_append_only();

        CREATE OR REPLACE FUNCTION dentalis_sterilization_same_org() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM "SterilizationCycles" c WHERE c."Id" = NEW."CycleId" AND c."OrganizationId" = NEW."OrganizationId") THEN
                RAISE EXCEPTION 'cycle belongs to another organization' USING ERRCODE = 'foreign_key_violation';
            END IF;
            IF TG_TABLE_NAME = 'SterilizationUses' THEN
                IF NOT EXISTS (SELECT 1 FROM "Appointments" a WHERE a."Id" = NEW."AppointmentId" AND a."OrganizationId" = NEW."OrganizationId") THEN
                    RAISE EXCEPTION 'visit belongs to another organization' USING ERRCODE = 'foreign_key_violation';
                END IF;
            END IF;
            RETURN NEW;
        END $$;

        CREATE TRIGGER trg_sterilization_uses_same_org BEFORE INSERT ON "SterilizationUses"
            FOR EACH ROW EXECUTE FUNCTION dentalis_sterilization_same_org();
        CREATE TRIGGER trg_sterilization_recalls_same_org BEFORE INSERT ON "SterilizationRecalls"
            FOR EACH ROW EXECUTE FUNCTION dentalis_sterilization_same_org();
        """;

    public const string Down = """
        DROP TRIGGER IF EXISTS trg_sterilization_recalls_same_org ON "SterilizationRecalls";
        DROP TRIGGER IF EXISTS trg_sterilization_uses_same_org ON "SterilizationUses";
        DROP TRIGGER IF EXISTS trg_sterilization_recalls_append_only ON "SterilizationRecalls";
        DROP TRIGGER IF EXISTS trg_sterilization_uses_append_only ON "SterilizationUses";
        DROP TRIGGER IF EXISTS trg_care_task_events_append_only ON "CareTaskEvents";
        DROP FUNCTION IF EXISTS dentalis_sterilization_same_org();
        DROP FUNCTION IF EXISTS dentalis_care_append_only();
        """;
}
