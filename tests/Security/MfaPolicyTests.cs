using Dentalis.Api.Security;
using Dentalis.Application.Abstractions;
using Dentalis.Application.Services;
using Dentalis.Domain.Security;

namespace Dentalis.SecurityTests;

public class MfaPolicyTests
{
    private static readonly DateTimeOffset T0 = new(2030, 1, 1, 0, 0, 0, TimeSpan.Zero);

    private static MfaPolicy Policy(int grace, params string[] roles)
    {
        var p = new MfaPolicy();
        p.Apply(roles, grace, T0);
        return p;
    }

    private static SecurityUser User(DateTimeOffset created, bool mfa, params string[] roles) => new(Guid.NewGuid(), roles, mfa, created);

    [Fact]
    public void A_new_policy_is_off()
    {
        var result = SecurityPolicyService.Evaluate(new MfaPolicy(), User(T0, false, RoleNames.Owner), T0.AddYears(1));
        Assert.False(result.Required);
        Assert.False(result.Enforced);
    }

    [Fact]
    public void Enforcement_starts_only_after_the_grace_period()
    {
        var p = Policy(14, RoleNames.Owner);
        var user = User(T0.AddDays(-100), false, RoleNames.Owner);
        Assert.False(SecurityPolicyService.Evaluate(p, user, T0.AddDays(13)).Enforced);
        Assert.True(SecurityPolicyService.Evaluate(p, user, T0.AddDays(14)).Enforced);
    }

    [Fact]
    public void A_later_account_gets_its_own_grace_period()
    {
        var user = User(T0.AddDays(30), false, RoleNames.Dentist);
        Assert.Equal(T0.AddDays(37), Policy(7, RoleNames.Dentist).DeadlineFor(user.Roles, user.CreatedAt));
    }

    [Fact]
    public void Enrolled_people_and_other_roles_are_never_blocked()
    {
        var p = Policy(0, RoleNames.Dentist);
        Assert.False(SecurityPolicyService.Evaluate(p, User(T0, true, RoleNames.Dentist), T0.AddDays(1)).Enforced);
        Assert.False(SecurityPolicyService.Evaluate(p, User(T0, false, RoleNames.Manager), T0.AddDays(1)).Enforced);
    }

    [Fact]
    public void Adding_a_role_keeps_the_date_of_the_roles_already_required()
    {
        var p = Policy(14, RoleNames.Owner);
        p.Apply([RoleNames.Owner, RoleNames.Dentist], 14, T0.AddDays(60));
        Assert.Equal(T0, p.RequiredSince()[RoleNames.Owner]);
        Assert.Equal(T0.AddDays(60), p.RequiredSince()[RoleNames.Dentist]);
    }

    [Fact]
    public void Unknown_roles_and_out_of_range_grace_are_refused()
    {
        Assert.Throws<ArgumentException>(() => Policy(1, "Superuser"));
        Assert.Throws<ArgumentOutOfRangeException>(() => Policy(-1, RoleNames.Owner));
        Assert.Throws<ArgumentOutOfRangeException>(() => Policy(MfaPolicy.MaxGracePeriodDays + 1, RoleNames.Owner));
    }

    [Theory]
    [InlineData("/api/auth/me", true)]
    [InlineData("/api/auth/mfa/setup", true)]
    [InlineData("/api/profile", true)]
    [InlineData("/api/profile/", true)]
    [InlineData("/api/profile/00000000-0000-0000-0000-000000000001", false)]
    [InlineData("/api/patients", false)]
    [InlineData("/api/authorizations", false)]
    public void Only_sign_in_enrolment_and_own_profile_stay_open(string path, bool open) =>
        Assert.Equal(open, MfaPolicyMiddleware.IsAvailableWithoutMfa(path));
}
