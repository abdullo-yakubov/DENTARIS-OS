namespace Dentalis.Infrastructure.Persistence.Sql;

/// <summary>Run after the columns of the backoffice module exist (one migration, written by the integrator).</summary>
public static class BackofficeSql
{
    /// <summary>
    /// Marks existing documents that may show clinical text, on the safe side: issued from a plan, or from a template
    /// whose text has clinical placeholders, or from a template version that no longer exists (text at issue unknown).
    /// </summary>
    public const string Up = """
        UPDATE "PatientDocuments" AS d SET "NeedsClinical" = TRUE
        FROM "DocumentTemplates" AS t
        WHERE t."Id" = d."TemplateId"
          AND (d."PlanId" IS NOT NULL
               OR d."TemplateVersion" <> t."Version"
               OR t."Body" ~ '\{\{\s*plan_(items|total)\s*\}\}');
        """;

    public const string Down = "SELECT 1;";
}
