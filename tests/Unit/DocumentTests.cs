using Tabassum.Application.Documents;
using Tabassum.Domain.Documents;

namespace Tabassum.UnitTests;

public class DocumentTests
{
    private static readonly DateOnly Today = new(2026, 12, 25);

    private static DocumentValues Values() => new(Today, "TJS")
    {
        ClinicName = "Sample clinic", PatientName = "Sample Patient", BirthDate = new DateOnly(1990, 5, 17), CardNumber = 7,
    };

    private static DocumentTemplate Template(string body = "Text {{patient_name}}") =>
        DocumentTemplate.Create(DocumentKind.Consent, "Consent", body, "en");

    [Fact]
    public void Inserted_values_are_never_expanded_again()
    {
        var values = Values() with { PatientName = "{{phone}}", Phone = "secret-number" };
        Assert.Equal("Name: {{phone}}", DocumentRenderer.Render("Name: {{patient_name}}", "en", values));
    }

    [Theory]
    [InlineData("{{unknown}}")]
    [InlineData("{{PATIENT_NAME}}")]
    [InlineData("{{}}")]
    [InlineData("{{address}}")]
    [InlineData("{{plan_items}}")]
    [InlineData("{{plan_total}}")]
    [InlineData("{{dentist_name}}")]
    public void Unknown_or_missing_values_leave_a_visible_blank_line(string template) =>
        Assert.Equal($"[{DocumentRenderer.Blank}]", DocumentRenderer.Render($"[{template}]", "en", Values()));

    [Fact]
    public void Spaces_inside_braces_are_allowed_and_broken_braces_stay_as_typed()
    {
        Assert.Equal("Sample Patient", DocumentRenderer.Render("{{ patient_name }}", "en", Values()));
        Assert.Equal("{{patient_name", DocumentRenderer.Render("{{patient_name", "en", Values()));
    }

    [Fact]
    public void Line_breaks_in_data_cannot_add_lines_to_the_form()
    {
        var values = Values() with { Address = "Street 1\r\nI agree to everything" };
        Assert.Equal("Street 1 I agree to everything", DocumentRenderer.Render("{{address}}", "en", values));
    }

    [Theory]
    [InlineData("ru", "17 мая 1990 г.")]
    [InlineData("tg", "17 майи соли 1990")]
    [InlineData("en", "17 May 1990")]
    public void Dates_follow_the_document_language(string language, string expected) =>
        Assert.Equal(expected, DocumentRenderer.Render("{{birth_date}}", language, Values()));

    [Fact]
    public void Money_follows_the_document_language()
    {
        Assert.Equal("1\u00A0234,50", DocumentRenderer.FormatMoney(1234.5m, "ru"));
        Assert.Equal("1\u00A0234,50", DocumentRenderer.FormatMoney(1234.5m, "tg"));
        Assert.Equal("1,234.50", DocumentRenderer.FormatMoney(1234.5m, "en"));
    }

    [Fact]
    public void Plan_items_and_total_are_listed_exactly()
    {
        var values = Values() with { PlanItems = [new PlanLine("Filling", 36, 100.10m), new PlanLine("Cleaning", null, 0.20m)] };
        Assert.Equal("1. Filling (tooth 36) — 100.10 TJS\n2. Cleaning — 0.20 TJS\n100.30 TJS",
            DocumentRenderer.Render("{{plan_items}}\n{{plan_total}} {{currency}}", "en", values));
    }

    [Theory]
    [InlineData("ru")]
    [InlineData("tg")]
    [InlineData("en")]
    public void Starter_texts_are_complete_and_use_only_known_placeholders(string language)
    {
        var starters = StarterTexts.For(language);
        Assert.Equal(9, starters.Count);
        Assert.Equal(9, starters.Select(s => s.Key).Distinct().Count());
        var known = DocumentRenderer.Placeholders.Select(p => p.Key).ToHashSet();
        foreach (var s in starters)
        {
            var template = DocumentTemplate.Create(s.Kind, s.Title, s.Body, s.Language, s.Key);
            Assert.False(template.IsApproved);
            var used = System.Text.RegularExpressions.Regex.Matches(s.Body, @"\{\{([^{}]*)\}\}").Select(m => m.Groups[1].Value);
            Assert.All(used, key => Assert.Contains(key, known));
        }
    }

    [Fact]
    public void Changing_the_text_raises_the_version_and_drops_the_approval()
    {
        var template = Template();
        template.Approve(Guid.NewGuid(), DateTimeOffset.UtcNow);
        Assert.Throws<InvalidOperationException>(() => template.Approve(Guid.NewGuid(), DateTimeOffset.UtcNow));
        template.Update(DocumentKind.Consent, "Consent", "New text", "en");
        Assert.Equal(2, template.Version);
        Assert.False(template.IsApproved);
    }

    [Fact]
    public void A_document_keeps_its_snapshot_and_needs_an_approved_text_to_be_signed()
    {
        var template = Template();
        var document = PatientDocument.Issue(Guid.NewGuid(), template, "Text", null, Guid.NewGuid());
        template.Approve(Guid.NewGuid(), DateTimeOffset.UtcNow);
        Assert.False(document.TextApproved);
        Assert.Throws<InvalidOperationException>(() => document.RecordSignature("Sample", Guid.NewGuid(), DateTimeOffset.UtcNow));
    }

    [Fact]
    public void Signing_and_voiding_happen_once_and_voiding_needs_a_reason()
    {
        var template = Template();
        template.Approve(Guid.NewGuid(), DateTimeOffset.UtcNow);
        var document = PatientDocument.Issue(Guid.NewGuid(), template, "Text", null, Guid.NewGuid());
        document.RecordSignature("Sample", Guid.NewGuid(), DateTimeOffset.UtcNow);
        Assert.Throws<InvalidOperationException>(() => document.RecordSignature("Other", Guid.NewGuid(), DateTimeOffset.UtcNow));
        Assert.Throws<ArgumentException>(() => document.Void(" ", Guid.NewGuid(), DateTimeOffset.UtcNow));
        document.Void("Wrong form", Guid.NewGuid(), DateTimeOffset.UtcNow);
        Assert.Equal(DocumentStatus.Voided, document.Status);
        Assert.Throws<InvalidOperationException>(() => document.Void("Again", Guid.NewGuid(), DateTimeOffset.UtcNow));
    }

    [Theory]
    [InlineData("{{plan_items}}", true)]
    [InlineData("Total: {{ plan_total }}", true)]
    [InlineData("Patient: {{patient_name}}, {{today}}", false)]
    [InlineData("plan_items", false)]
    public void Clinical_placeholders_make_a_text_clinical(string body, bool expected) =>
        Assert.Equal(expected, Tabassum.Application.Documents.DocumentRenderer.NeedsClinical(body));
}
