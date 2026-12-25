namespace Tabassum.Infrastructure.Persistence.Sql;

/// <summary>Database-level guarantees of the merge journal. Run from the migration after the tables are created.</summary>
public static class PatientMergeSql
{
    public const string Up = """
        CREATE OR REPLACE FUNCTION dentalis_patient_merge_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'The patient merge journal is append-only';
        END;
        $$;

        CREATE TRIGGER trg_patient_merge_rows_append_only
            BEFORE UPDATE OR DELETE ON "PatientMergeRows"
            FOR EACH ROW EXECUTE FUNCTION dentalis_patient_merge_append_only();

        CREATE TRIGGER trg_patient_merges_no_delete
            BEFORE DELETE ON "PatientMerges"
            FOR EACH ROW EXECUTE FUNCTION dentalis_patient_merge_append_only();

        -- FOR KEY SHARE waits for a merge in progress, so a record saved at the same moment cannot be left on the merged card.
        CREATE OR REPLACE FUNCTION dentalis_patient_not_merged() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE target uuid;
        BEGIN
            IF NEW."PatientId" IS NULL THEN RETURN NEW; END IF;
            SELECT "MergedIntoId" INTO target FROM "Patients" WHERE "Id" = NEW."PatientId" FOR KEY SHARE;
            IF target IS NOT NULL THEN
                RAISE EXCEPTION 'The patient card was merged into another one'
                    USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_patient_not_merged';
            END IF;
            RETURN NEW;
        END $$;

        DO $$
        DECLARE t text;
        BEGIN
            FOR t IN SELECT c.table_name FROM information_schema.columns c
                     JOIN information_schema.tables b ON b.table_schema = c.table_schema AND b.table_name = c.table_name
                     WHERE c.table_schema = current_schema() AND c.column_name = 'PatientId' AND b.table_type = 'BASE TABLE'
            LOOP
                EXECUTE format('CREATE TRIGGER trg_patient_not_merged BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION dentalis_patient_not_merged()', t);
            END LOOP;
        END $$;
        """;

    public const string Down = """
        DROP TRIGGER IF EXISTS trg_patient_merge_rows_append_only ON "PatientMergeRows";
        DROP TRIGGER IF EXISTS trg_patient_merges_no_delete ON "PatientMerges";
        DROP FUNCTION IF EXISTS dentalis_patient_merge_append_only();
        DROP FUNCTION IF EXISTS dentalis_patient_not_merged() CASCADE; -- its triggers on the patient tables go with it
        """;
}
