using Tabassum.Domain.Security;

namespace Tabassum.SecurityTests;

/// <summary>Snapshot of who may do what. A change here is a security decision and must be reviewed as one.</summary>
public class PermissionMatrixTests
{
    private static readonly Dictionary<string, string[]> Expected = new()
    {
        [RoleNames.Administrator] =
        [
            "appointments.read", "appointments.write", "audit.read", "clinic.manage", "finance.read", "finance.write",
            "inventory.read", "inventory.write", "patients.merge", "patients.read", "patients.write", "payroll.manage",
            "payroll.read", "users.manage",
        ],
        [RoleNames.Dentist] =
        [
            "ai.use", "appointments.read", "appointments.write", "clinical.read", "clinical.write", "inventory.read",
            "patients.read", "patients.write",
        ],
        [RoleNames.Receptionist] =
        [
            "appointments.read", "appointments.write", "finance.read", "finance.write", "patients.read", "patients.write",
        ],
        [RoleNames.Manager] = ["appointments.read", "audit.read", "finance.read", "inventory.read", "patients.read"],
    };

    [Theory]
    [InlineData(RoleNames.Administrator)]
    [InlineData(RoleNames.Dentist)]
    [InlineData(RoleNames.Receptionist)]
    [InlineData(RoleNames.Manager)]
    public void Role_has_exactly_the_reviewed_permissions(string role) =>
        Assert.Equal(Expected[role], Permissions.ForRoles([role]).Order(StringComparer.Ordinal));

    [Fact]
    public void Owner_has_every_permission() =>
        Assert.Equal(Permissions.All.Order(StringComparer.Ordinal), Permissions.ForRoles([RoleNames.Owner]).Order(StringComparer.Ordinal));

    [Fact]
    public void Every_role_is_covered_by_the_snapshot() =>
        Assert.Equal(RoleNames.All.Order(StringComparer.Ordinal), Expected.Keys.Append(RoleNames.Owner).Order(StringComparer.Ordinal));

    [Fact]
    public void Administrator_has_no_clinical_permission()
    {
        Assert.DoesNotContain(Permissions.ForRoles([RoleNames.Administrator]), p => p.StartsWith("clinical.", StringComparison.Ordinal));
        Assert.False(Permissions.RoleHas(RoleNames.Administrator, Permissions.AiUse));
    }

    [Fact]
    public void Unknown_role_grants_nothing() => Assert.Empty(Permissions.ForRoles(["Superuser"]));
}
