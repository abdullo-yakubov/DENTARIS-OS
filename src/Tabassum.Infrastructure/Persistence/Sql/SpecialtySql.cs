namespace Tabassum.Infrastructure.Persistence.Sql;

/// <summary>
/// Finalized specialty charts, implant stages and orthodontic visits stay as written for any database client.
/// Only the patient reference may change, when duplicate cards are merged.
/// </summary>
public static class SpecialtySql
{
    public const string Up = """
        CREATE OR REPLACE FUNCTION dentalis_specialty_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_ARGV[0] = 'chart' AND to_jsonb(OLD) ->> 'State' = 'Draft' THEN
                IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
                RETURN NEW;
            END IF;
            IF TG_OP = 'DELETE' OR to_jsonb(NEW) - 'PatientId' IS DISTINCT FROM to_jsonb(OLD) - 'PatientId' THEN
                RAISE EXCEPTION '% holds a finalized clinical record', TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
            END IF;
            RETURN NEW;
        END $$;

        CREATE TRIGGER trg_perio_exams_immutable BEFORE UPDATE OR DELETE ON "PerioExams"
            FOR EACH ROW EXECUTE FUNCTION dentalis_specialty_immutable('chart');
        CREATE TRIGGER trg_endo_records_immutable BEFORE UPDATE OR DELETE ON "EndoRecords"
            FOR EACH ROW EXECUTE FUNCTION dentalis_specialty_immutable('chart');
        CREATE TRIGGER trg_implant_records_immutable BEFORE UPDATE OR DELETE ON "ImplantRecords"
            FOR EACH ROW EXECUTE FUNCTION dentalis_specialty_immutable('chart');
        CREATE TRIGGER trg_ortho_records_immutable BEFORE UPDATE OR DELETE ON "OrthoRecords"
            FOR EACH ROW EXECUTE FUNCTION dentalis_specialty_immutable('chart');
        CREATE TRIGGER trg_implant_events_immutable BEFORE UPDATE OR DELETE ON "ImplantEvents"
            FOR EACH ROW EXECUTE FUNCTION dentalis_specialty_immutable('entry');
        CREATE TRIGGER trg_ortho_visits_immutable BEFORE UPDATE OR DELETE ON "OrthoVisits"
            FOR EACH ROW EXECUTE FUNCTION dentalis_specialty_immutable('entry');
        """;

    public const string Down = """
        DROP TRIGGER IF EXISTS trg_ortho_visits_immutable ON "OrthoVisits";
        DROP TRIGGER IF EXISTS trg_implant_events_immutable ON "ImplantEvents";
        DROP TRIGGER IF EXISTS trg_ortho_records_immutable ON "OrthoRecords";
        DROP TRIGGER IF EXISTS trg_implant_records_immutable ON "ImplantRecords";
        DROP TRIGGER IF EXISTS trg_endo_records_immutable ON "EndoRecords";
        DROP TRIGGER IF EXISTS trg_perio_exams_immutable ON "PerioExams";
        DROP FUNCTION IF EXISTS dentalis_specialty_immutable();
        """;
}
