using System.Text;
using Tabassum.Application.Patients;
using Tabassum.Domain.Patients;

namespace Tabassum.UnitTests;

public class DuplicateScoringTests
{
    private static DuplicateSubject S(string last, string first, string? birth = "1990-05-17", string? phone = null, Sex sex = Sex.Male, string? middle = null) =>
        new(last, first, middle, birth is null ? null : DateOnly.ParseExact(birth, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), phone, sex);

    private static bool Has(DuplicateScore score, string code) => score.Reasons.Any(r => r.Code == code);

    [Theory]
    [InlineData("Ҳаётӣ", "Хаети")]
    [InlineData("Ҷамшед", "Джамшед")]
    [InlineData("Қосимӣ", "Косими")]
    [InlineData("Ғафуров", "Гафуров")]
    [InlineData("Юсуфӯ", "Юсуфу")]
    public void Tajik_and_russian_spellings_fold_to_the_same_name(string tajik, string russian) =>
        Assert.Equal(DuplicateScoring.Fold(tajik), DuplicateScoring.Fold(russian));

    [Fact]
    public void Same_person_reaches_the_maximum_score_with_reasons()
    {
        var score = DuplicateScoring.Score(S("Раҳимов", "Фаррух", phone: "+992 90 123 45 67"), S("Рахимов", "Фаррух", phone: "901234567"));
        Assert.Equal(100, score.Score);
        Assert.True(Has(score, "name_exact"));
        Assert.True(Has(score, "birth_date"));
        Assert.True(Has(score, "phone"));
    }

    [Fact]
    public void Swapped_first_and_last_name_are_recognised()
    {
        var score = DuplicateScoring.Score(S("Rahimov", "Farrukh"), S("Farrukh", "Rahimov"));
        Assert.True(Has(score, "name_swapped"));
        Assert.True(score.Score >= DuplicateScoring.Threshold);
    }

    [Fact]
    public void Relatives_sharing_a_phone_are_not_offered()
    {
        var score = DuplicateScoring.Score(
            S("Rahimov", "Farrukh", "1985-07-21", "901234567"),
            S("Rahimova", "Zarina", "2010-02-03", "901234567", Sex.Female));
        Assert.True(score.Score < DuplicateScoring.Threshold);
        Assert.True(Has(score, "name_part_differs"));
    }

    [Theory]
    [InlineData("1990-05-17", "1990-05-12")]
    [InlineData("1990-05-07", "1990-07-05")]
    public void Likely_typing_errors_in_the_birth_date_count_as_near(string a, string b) =>
        Assert.True(Has(DuplicateScoring.Score(S("Rahimov", "Farrukh", a), S("Rahimov", "Farrukh", b)), "birth_date_near"));

    [Fact]
    public void Short_phone_numbers_are_ignored()
    {
        Assert.Equal(string.Empty, DuplicateScoring.PhoneKey("12345"));
        Assert.Equal(DuplicateScoring.PhoneKey("+992901234567"), DuplicateScoring.PhoneKey("90 123-45-67"));
    }
}

public class FileEnvelopeTests
{
    private static readonly Guid Org = Guid.NewGuid();
    private static readonly Guid Key = Guid.NewGuid();
    private static readonly byte[] Plain = Encoding.ASCII.GetBytes("%PDF-1.4 secret-marker");

    // Fixed, obviously fake test keys.
    private static string Fake(byte fill) => Convert.ToBase64String(Enumerable.Repeat(fill, FileKeyRing.KeyBytes).ToArray());

    private static FileKeyRing Ring(string active, params (string Id, byte Fill)[] keys) =>
        FileKeyRing.Create(active, keys.Select(k => new KeyValuePair<string, string?>(k.Id, Fake(k.Fill))));

    private static FileEnvelopeError ErrorOf(FileKeyRing ring, byte[] stored, Guid org, Guid key) =>
        Assert.Throws<FileEnvelopeException>(() => FileEnvelope.Open(ring, stored, org, key)).Error;

    [Fact]
    public void Round_trip_hides_the_content()
    {
        var ring = Ring("k1", ("k1", 1));
        var sealedBytes = FileEnvelope.Seal(ring, Plain, Org, Key);
        Assert.True(FileEnvelope.IsEncrypted(sealedBytes));
        Assert.DoesNotContain("secret-marker", Encoding.ASCII.GetString(sealedBytes));
        Assert.NotEqual(sealedBytes, FileEnvelope.Seal(ring, Plain, Org, Key));
        Assert.Equal(Plain, FileEnvelope.Open(ring, sealedBytes, Org, Key));
    }

    [Fact]
    public void Tampering_and_wrong_binding_are_rejected()
    {
        var ring = Ring("k1", ("k1", 1));
        var sealedBytes = FileEnvelope.Seal(ring, Plain, Org, Key);
        var tampered = sealedBytes.ToArray();
        tampered[^1] ^= 1;
        Assert.Equal(FileEnvelopeError.Tampered, ErrorOf(ring, tampered, Org, Key));
        Assert.Equal(FileEnvelopeError.Tampered, ErrorOf(ring, sealedBytes[..12], Org, Key));
        Assert.Equal(FileEnvelopeError.Tampered, ErrorOf(ring, sealedBytes, Guid.NewGuid(), Key));
        Assert.Equal(FileEnvelopeError.Tampered, ErrorOf(ring, sealedBytes, Org, Guid.NewGuid()));
    }

    [Fact]
    public void Rotation_keeps_old_files_readable_and_a_removed_key_fails_clearly()
    {
        var old = FileEnvelope.Seal(Ring("k1", ("k1", 1)), Plain, Org, Key);
        var rotated = Ring("k2", ("k1", 1), ("k2", 2));
        Assert.Equal(Plain, FileEnvelope.Open(rotated, old, Org, Key));
        var fresh = FileEnvelope.Seal(rotated, Plain, Org, Key);
        Assert.Equal(FileEnvelopeError.KeyUnavailable, ErrorOf(Ring("k1", ("k1", 1)), fresh, Org, Key));
        Assert.Equal(FileEnvelopeError.KeyUnavailable, ErrorOf(FileKeyRing.Disabled, old, Org, Key));
    }

    [Fact]
    public void Legacy_plaintext_and_unconfigured_encryption_pass_through()
    {
        Assert.Equal(Plain, FileEnvelope.Open(Ring("k1", ("k1", 1)), Plain, Org, Key));
        Assert.Equal(Plain, FileEnvelope.Seal(FileKeyRing.Disabled, Plain, Org, Key));
    }

    [Fact]
    public void Bad_configuration_is_refused_without_echoing_key_values()
    {
        var shortKey = Convert.ToBase64String(new byte[16]);
        var error = Assert.Throws<InvalidOperationException>(() => FileKeyRing.Create("k1", [new("k1", shortKey)]));
        Assert.DoesNotContain(shortKey, error.Message);
        Assert.Throws<InvalidOperationException>(() => FileKeyRing.Create(null, [new("k1", Fake(1))]));
        Assert.Throws<InvalidOperationException>(() => FileKeyRing.Create("k2", [new("k1", Fake(1))]));
        Assert.False(FileKeyRing.Create(null, []).IsEnabled);
    }
}
