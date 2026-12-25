using Tabassum.Domain.Clinical;

namespace Tabassum.UnitTests;

public class FdiTests
{
    [Theory]
    [InlineData(11, true)] [InlineData(48, true)] [InlineData(18, true)] [InlineData(51, true)] [InlineData(85, true)]
    [InlineData(10, false)] [InlineData(19, false)] [InlineData(49, false)] [InlineData(56, false)] [InlineData(86, false)]
    [InlineData(0, false)] [InlineData(-11, false)] [InlineData(91, false)]
    public void Validates_FDI_numbers(int n, bool expected) => Assert.Equal(expected, Fdi.IsValid(n));

    [Fact]
    public void Has_32_permanent_and_20_primary_teeth()
    {
        Assert.Equal(32, Fdi.All(Dentition.Permanent).Count());
        Assert.Equal(20, Fdi.All(Dentition.Primary).Count());
        Assert.All(Fdi.All(Dentition.Permanent), t => Assert.Equal(Dentition.Permanent, Fdi.DentitionOf(t)));
    }

    [Fact]
    public void Surfaces_round_trip()
    {
        Assert.True(Fdi.TryParseSurfaces("MOD", out var s));
        Assert.Equal(ToothSurface.Mesial | ToothSurface.Occlusal | ToothSurface.Distal, s);
        Assert.False(Fdi.TryParseSurfaces("MZ", out _));
        Assert.True(Fdi.TryParseSurfaces(Fdi.FormatSurfaces(s), out var again));
        Assert.Equal(s, again);
    }
}

public class MedicalRecordTests
{
    private static readonly Guid Doc = Guid.NewGuid();
    private static readonly DateTimeOffset Now = DateTimeOffset.UtcNow;

    private static MedicalRecord Draft() => MedicalRecord.Start(Guid.NewGuid(), MedicalRecordType.Examination, "Exam", "content", Doc);

    [Fact]
    public void Draft_is_editable_then_approved_is_frozen()
    {
        var r = Draft();
        r.EditDraft("Exam", "edited");
        r.Approve(Doc, Now);
        Assert.Equal(MedicalRecordStatus.Approved, r.Status);
        Assert.Throws<InvalidOperationException>(() => r.EditDraft("Exam", "overwrite"));
        Assert.Throws<InvalidOperationException>(() => r.Approve(Doc, Now));
        Assert.Equal("edited", r.Versions.Single().Content);
    }

    [Fact]
    public void Amend_appends_a_version_with_reason_and_keeps_the_original()
    {
        var r = Draft();
        r.Approve(Doc, Now);
        r.Amend("Exam", "corrected", "typo", Doc, Now);
        Assert.Equal(MedicalRecordStatus.Amended, r.Status);
        Assert.Equal(2, r.Versions.Count);
        Assert.Equal("content", r.Versions[0].Content);
        Assert.Equal("typo", r.Versions[1].Reason);
        Assert.Equal(VersionState.Approved, r.Versions[1].State);
    }

    [Fact]
    public void Amend_requires_approval_and_a_reason()
    {
        var r = Draft();
        Assert.Throws<InvalidOperationException>(() => r.Amend("t", "c", "why", Doc, Now));
        r.Approve(Doc, Now);
        Assert.ThrowsAny<Exception>(() => r.Amend("t", "c", " ", Doc, Now));
    }

    [Fact]
    public void Empty_draft_cannot_be_approved()
    {
        var r = MedicalRecord.Start(Guid.NewGuid(), MedicalRecordType.Note, "Note", "", Doc);
        Assert.ThrowsAny<Exception>(() => r.Approve(Doc, Now));
    }

    [Fact]
    public void Archive_needs_a_reason_and_blocks_further_changes()
    {
        var r = Draft();
        r.Approve(Doc, Now);
        Assert.ThrowsAny<Exception>(() => r.Archive("", Doc, Now));
        r.Archive("wrong patient", Doc, Now);
        Assert.Equal(MedicalRecordStatus.Archived, r.Status);
        Assert.ThrowsAny<Exception>(() => r.Amend("t", "c", "why", Doc, Now));
    }
}

public class ToothEntryTests
{
    private static ToothEntry Make(ToothEntryKind kind = ToothEntryKind.Finding, Guid? source = null) =>
        ToothEntry.Create(Guid.NewGuid(), 16, ToothSurface.Occlusal, kind, "caries", null, Guid.NewGuid(), source);

    [Fact]
    public void Rejects_invalid_tooth_and_blank_code()
    {
        Assert.Throws<ArgumentException>(() => ToothEntry.Create(Guid.NewGuid(), 19, ToothSurface.None, ToothEntryKind.Finding, "x", null, Guid.NewGuid()));
        Assert.Throws<ArgumentException>(() => ToothEntry.Create(Guid.NewGuid(), 16, ToothSurface.None, ToothEntryKind.Finding, " ", null, Guid.NewGuid()));
    }

    [Fact]
    public void Only_a_completed_procedure_may_reference_a_plan()
    {
        Assert.Throws<ArgumentException>(() => Make(ToothEntryKind.Finding, Guid.NewGuid()));
        Assert.NotNull(Make(ToothEntryKind.CompletedProcedure, Guid.NewGuid()).SourceEntryId);
    }

    [Fact]
    public void Resolve_requires_reason_and_happens_once()
    {
        var e = Make();
        Assert.True(e.IsActive);
        Assert.ThrowsAny<Exception>(() => e.Resolve(Guid.NewGuid(), "", DateTimeOffset.UtcNow));
        e.Resolve(Guid.NewGuid(), "treated", DateTimeOffset.UtcNow);
        Assert.False(e.IsActive);
        Assert.Throws<InvalidOperationException>(() => e.Resolve(Guid.NewGuid(), "again", DateTimeOffset.UtcNow));
    }
}
