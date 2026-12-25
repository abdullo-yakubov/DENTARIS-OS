using Dentalis.Application.Abstractions;
using Dentalis.Contracts;
using Dentalis.Domain.Patients;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

public sealed class PatientService(IAppDbContext db, IAuditWriter audit)
{
    public const int MaxPageSize = 100;

    public async Task<PagedResult<PatientDto>> SearchAsync(string? query, bool includeArchived, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, MaxPageSize);
        var q = db.Patients.AsNoTracking().Where(p => includeArchived || !p.IsArchived);
        if (!string.IsNullOrWhiteSpace(query))
        {
            foreach (var token in PatientSearch.NormalizeQuery(query).Split(' ', StringSplitOptions.RemoveEmptyEntries).Take(5))
            {
                var pattern = "%" + EscapeLike(token) + "%";
                q = q.Where(p => EF.Functions.Like(p.SearchText, pattern, "\\"));
            }
        }
        var total = await q.CountAsync(ct);
        var rows = await q.OrderBy(p => p.LastName).ThenBy(p => p.FirstName).ThenBy(p => p.Number)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<PatientDto>(rows.Select(Map).ToList(), total, page, pageSize);
    }

    public async Task<PatientDto> GetAsync(Guid id, CancellationToken ct)
    {
        var p = await db.Patients.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        audit.Record("patient.viewed", nameof(Patient), id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(p);
    }

    public async Task<CreatePatientResult> CreateAsync(PatientInput input, CancellationToken ct)
    {
        Validate(input);
        var clinicId = await db.Clinics.Where(c => c.IsPrimary).Select(c => c.Id).SingleAsync(ct);
        var p = new Patient { ClinicId = clinicId, LastName = input.LastName.Trim(), FirstName = input.FirstName.Trim() };
        Apply(p, input);
        var duplicates = await FindDuplicatesAsync(p, ct);
        db.Patients.Add(p);
        audit.Record("patient.created", nameof(Patient), p.Id.ToString());
        await db.SaveChangesAsync(ct);
        return new CreatePatientResult(Map(p), duplicates);
    }

    public async Task<PatientDto> UpdateAsync(Guid id, PatientInput input, CancellationToken ct)
    {
        Validate(input);
        var p = await db.Patients.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        EnsureNotMerged(p);
        p.LastName = input.LastName.Trim(); p.FirstName = input.FirstName.Trim();
        Apply(p, input);
        audit.Record("patient.updated", nameof(Patient), id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(p);
    }

    public async Task SetArchivedAsync(Guid id, bool archived, CancellationToken ct)
    {
        var p = await db.Patients.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        EnsureNotMerged(p);
        p.IsArchived = archived;
        audit.Record(archived ? "patient.archived" : "patient.restored", nameof(Patient), id.ToString());
        await db.SaveChangesAsync(ct);
    }

    /// <summary>A merged card changes only through undoing the merge, otherwise the undo would restore stale data.</summary>
    private static void EnsureNotMerged(Patient p)
    {
        if (p.MergedIntoId is not null) throw new ConflictException("This card was merged into another one.", "merge.card_merged");
    }

    /// <summary>Possible duplicates are only reported. Records are never merged automatically.</summary>
    private async Task<IReadOnlyList<DuplicateCandidateDto>> FindDuplicatesAsync(Patient p, CancellationToken ct)
    {
        var phone = PatientSearch.NormalizePhone(p.Phone);
        var last = p.LastName.ToLower(); var first = p.FirstName.ToLower(); var birth = p.BirthDate;
        var rows = await db.Patients.AsNoTracking()
            .Where(x => x.Id != p.Id && !x.IsArchived &&
                ((birth != null && x.BirthDate == birth && x.LastName.ToLower() == last && x.FirstName.ToLower() == first) ||
                 (phone != "" && x.SearchText.EndsWith(phone))))
            .OrderBy(x => x.Number).Take(10).ToListAsync(ct);
        return rows.Select(x => new DuplicateCandidateDto(x.Id, x.Number, $"{x.LastName} {x.FirstName} {x.MiddleName}".Trim(), x.BirthDate, x.Phone)).ToList();
    }

    private static void Apply(Patient p, PatientInput i)
    {
        p.MiddleName = Clean(i.MiddleName); p.BirthDate = i.BirthDate;
        p.Sex = Enum.TryParse<Sex>(i.Sex, true, out var s) ? s : Sex.Unspecified;
        p.Phone = Clean(i.Phone); p.Email = Clean(i.Email); p.Address = Clean(i.Address); p.Note = Clean(i.Note);
        p.RefreshSearchText();
    }

    private static void Validate(PatientInput i) =>
        new Validator()
            .Required(i.LastName, nameof(i.LastName), 100).Required(i.FirstName, nameof(i.FirstName), 100)
            .Optional(i.MiddleName, nameof(i.MiddleName), 100).Optional(i.Address, nameof(i.Address), 300).Optional(i.Note, nameof(i.Note), 2000)
            .Check(i.Phone is null || (i.Phone.Length <= 40 && PatientSearch.NormalizePhone(i.Phone).Length is >= 7 and <= 15 or 0), nameof(i.Phone), "Invalid phone.")
            .Check(i.Email is null || (i.Email.Length <= 200 && i.Email.Contains('@')), nameof(i.Email), "Invalid email.")
            .Check(i.BirthDate is null || (i.BirthDate <= DateOnly.FromDateTime(DateTime.UtcNow) && i.BirthDate.Value.Year >= 1900), nameof(i.BirthDate), "Invalid birth date.")
            .Check(i.Sex is null || Enum.TryParse<Sex>(i.Sex, true, out _), nameof(i.Sex), "Invalid value.")
            .ThrowIfInvalid();

    private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
    private static string EscapeLike(string s) => s.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

    private static PatientDto Map(Patient p) => new(p.Id, p.Number, p.LastName, p.FirstName, p.MiddleName, p.BirthDate,
        p.Sex.ToString(), p.Phone, p.Email, p.Address, p.Note, p.IsArchived, p.CreatedAt);
}
