using Tabassum.Application.Abstractions;
using Tabassum.Contracts;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Organizations;

public sealed class ClinicService(IAppDbContext db, IAuditWriter audit)
{
    public async Task<ClinicSettingsDto> GetAsync(CancellationToken ct)
    {
        var org = await db.Organizations.SingleOrDefaultAsync(ct) ?? throw new NotFoundException();
        var c = await db.Clinics.Where(x => x.IsPrimary).SingleOrDefaultAsync(ct) ?? throw new NotFoundException();
        return new ClinicSettingsDto(org.Id, org.Name, org.CountryCode, org.TimeZoneId, org.CurrencyCode, org.DefaultLocale,
            c.Id, c.Name, c.Address, c.Phone, c.Email, c.WorkdayStart.ToString("HH:mm"), c.WorkdayEnd.ToString("HH:mm"), c.SlotMinutes);
    }

    public async Task<ClinicSettingsDto> UpdateAsync(UpdateClinicSettingsRequest r, CancellationToken ct)
    {
        var v = new Validator()
            .Required(r.OrganizationName, nameof(r.OrganizationName)).Required(r.ClinicName, nameof(r.ClinicName))
            .Optional(r.Address, nameof(r.Address), 300).Optional(r.Phone, nameof(r.Phone), 40).Optional(r.Email, nameof(r.Email), 200)
            .Check(r.CurrencyCode is { Length: 3 } && r.CurrencyCode.All(char.IsLetter), nameof(r.CurrencyCode), "Must be a 3-letter ISO code.")
            .Check(r.DefaultLocale is "ru" or "tg" or "en", nameof(r.DefaultLocale), "Supported: ru, tg, en.")
            .Check(r.SlotMinutes is >= 5 and <= 120, nameof(r.SlotMinutes), "Between 5 and 120.")
            .Check(IsKnownZone(r.TimeZoneId), nameof(r.TimeZoneId), "Unknown time zone.");
        var okStart = TimeOnly.TryParseExact(r.WorkdayStart, "HH:mm", out var start);
        var okEnd = TimeOnly.TryParseExact(r.WorkdayEnd, "HH:mm", out var end);
        v.Check(okStart, nameof(r.WorkdayStart), "Use HH:mm.").Check(okEnd, nameof(r.WorkdayEnd), "Use HH:mm.")
         .Check(!okStart || !okEnd || end > start, nameof(r.WorkdayEnd), "Must be after start.");
        v.ThrowIfInvalid();

        var org = await db.Organizations.SingleAsync(ct);
        var clinic = await db.Clinics.SingleAsync(x => x.IsPrimary, ct);
        org.Name = r.OrganizationName.Trim(); org.CurrencyCode = r.CurrencyCode.ToUpperInvariant();
        org.DefaultLocale = r.DefaultLocale; org.TimeZoneId = r.TimeZoneId;
        clinic.Name = r.ClinicName.Trim(); clinic.Address = r.Address; clinic.Phone = r.Phone; clinic.Email = r.Email;
        clinic.WorkdayStart = start; clinic.WorkdayEnd = end; clinic.SlotMinutes = r.SlotMinutes;
        audit.Record("clinic.settings.updated", nameof(Domain.Organizations.Clinic), clinic.Id.ToString());
        await db.SaveChangesAsync(ct);
        return await GetAsync(ct);
    }

    private static bool IsKnownZone(string id)
    {
        try { _ = TimeZoneInfo.FindSystemTimeZoneById(id); return true; }
        catch (Exception e) when (e is TimeZoneNotFoundException or InvalidTimeZoneException) { return false; }
    }
}
