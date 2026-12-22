using Dentalis.Application;
using Dentalis.Domain.Patients;
using Dentalis.Domain.Scheduling;
using Dentalis.Domain.Security;

namespace Dentalis.UnitTests;

public class PermissionTests
{
    [Fact]
    public void Administrator_has_no_clinical_access_by_default()
    {
        Assert.False(Permissions.RoleHas(RoleNames.Administrator, Permissions.ClinicalRead));
        Assert.False(Permissions.RoleHas(RoleNames.Administrator, Permissions.ClinicalWrite));
        Assert.True(Permissions.RoleHas(RoleNames.Administrator, Permissions.UsersManage));
    }

    [Fact]
    public void Only_dentist_and_owner_have_clinical_access()
    {
        var withClinical = RoleNames.All.Where(r => Permissions.RoleHas(r, Permissions.ClinicalRead)).ToHashSet();
        Assert.Equal(new HashSet<string> { RoleNames.Owner, RoleNames.Dentist }, withClinical);
    }

    [Fact]
    public void Manager_is_read_only()
    {
        Assert.False(Permissions.RoleHas(RoleNames.Manager, Permissions.PatientsWrite));
        Assert.False(Permissions.RoleHas(RoleNames.Manager, Permissions.AppointmentsWrite));
    }

    [Fact]
    public void Every_permission_is_granted_to_owner() =>
        Assert.All(Permissions.All, p => Assert.True(Permissions.RoleHas(RoleNames.Owner, p)));

    [Fact]
    public void Unknown_role_grants_nothing() => Assert.Empty(Permissions.ForRoles(["Hacker"]));
}

public class AppointmentTests
{
    private static Appointment New() { var a = new Appointment(); a.SetTime(DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddMinutes(30)); return a; }

    [Fact] public void End_must_follow_start()
    {
        var t = DateTimeOffset.UtcNow;
        Assert.Throws<ArgumentException>(() => new Appointment().SetTime(t, t));
        Assert.Throws<ArgumentException>(() => new Appointment().SetTime(t, t.AddMinutes(-1)));
    }

    [Fact] public void Cancelled_is_terminal()
    {
        var a = New(); a.Cancel("patient request");
        Assert.False(a.IsActive);
        Assert.Throws<InvalidOperationException>(() => a.ChangeStatus(AppointmentStatus.Arrived));
    }

    [Fact] public void Completed_cannot_be_cancelled()
    {
        var a = New(); a.ChangeStatus(AppointmentStatus.Completed);
        Assert.Throws<InvalidOperationException>(() => a.Cancel("x"));
    }

    [Fact] public void Status_change_cannot_cancel_without_reason() =>
        Assert.Throws<InvalidOperationException>(() => New().ChangeStatus(AppointmentStatus.Cancelled));
}

public class PatientSearchTests
{
    [Theory]
    [InlineData("+992 (93) 123-45-67", "992931234567")]
    [InlineData(null, "")]
    [InlineData("abc", "")]
    public void Phone_is_normalized_to_digits(string? input, string expected) =>
        Assert.Equal(expected, PatientSearch.NormalizePhone(input));

    [Fact] public void Search_text_is_lowercase_and_folds_yo() =>
        Assert.Equal("фёдоров иван 992931234567".Replace('ё', 'е'), PatientSearch.Build("Фёдоров", "Иван", null, "+992 93 123 45 67"));
}

public class ValidatorTests
{
    [Fact] public void Collects_errors_per_field()
    {
        var ex = Assert.Throws<ValidationFailedException>(() =>
            new Validator().Required("", "Name").Check(false, "Name", "bad").Optional(new string('x', 10), "Note", 5).ThrowIfInvalid());
        Assert.Equal(2, ex.Errors["Name"].Length);
        Assert.Single(ex.Errors["Note"]);
    }

    [Fact] public void Passes_when_valid() => new Validator().Required("ok", "Name").ThrowIfInvalid();
}
