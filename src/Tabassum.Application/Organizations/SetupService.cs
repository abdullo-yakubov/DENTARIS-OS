using Tabassum.Application.Abstractions;
using Tabassum.Contracts;
using Tabassum.Domain.Organizations;
using Tabassum.Domain.Security;
using Microsoft.Extensions.Options;

namespace Tabassum.Application.Organizations;

public sealed class SetupService(IAppDbContext db, IUserDirectory users, IAuditWriter audit, IOptions<SetupOptions> options)
{
    public async Task<SetupStatusDto> GetStatusAsync(CancellationToken ct)
    {
        var any = await users.AnyOrganizationAsync(ct);
        return new SetupStatusDto(any, !any || options.Value.AllowMultipleOrganizations);
    }

    public async Task<Guid> RegisterOrganizationAsync(RegisterOrganizationRequest r, CancellationToken ct)
    {
        new Validator()
            .Required(r.OrganizationName, nameof(r.OrganizationName)).Required(r.ClinicName, nameof(r.ClinicName))
            .Required(r.AdminFullName, nameof(r.AdminFullName))
            .Required(r.AdminEmail, nameof(r.AdminEmail)).Check(r.AdminEmail is not null && r.AdminEmail.Contains('@'), nameof(r.AdminEmail), "Invalid email.")
            .Required(r.AdminPassword, nameof(r.AdminPassword), 128)
            .ThrowIfInvalid();

        var status = await GetStatusAsync(ct);
        if (!status.CanRegisterOrganization) throw new ForbiddenException("The system is already initialized.");

        await using var tx = await db.BeginTransactionAsync(ct);
        var org = new Organization
        {
            Name = r.OrganizationName.Trim(),
            CountryCode = r.CountryCode ?? "TJ", TimeZoneId = r.TimeZoneId ?? "Asia/Dushanbe",
            CurrencyCode = r.CurrencyCode ?? "TJS", DefaultLocale = r.DefaultLocale ?? "ru",
        };
        var clinic = new Clinic { OrganizationId = org.Id, Name = r.ClinicName.Trim(), IsPrimary = true };
        db.Organizations.Add(org);
        db.Clinics.Add(clinic);
        await db.SaveChangesAsync(ct);

        var owner = await users.CreateAsync(org.Id, clinic.Id, r.AdminFullName.Trim(), r.AdminEmail!.Trim(), r.AdminPassword, RoleNames.Owner, ct);
        await audit.RecordAndSaveAsync(org.Id, owner.Id, "organization.registered", ct);
        await tx.CommitAsync(ct);
        return org.Id;
    }
}
