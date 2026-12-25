using System.Security.Cryptography;
using Tabassum.Application.Abstractions;
using Tabassum.Application.Patients;
using Tabassum.Contracts;
using Tabassum.Domain.Clinical;
using Tabassum.Domain.Patients;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Documents;

/// <summary>
/// Protected patient attachments. Authorization (clinical.*) at the API edge, tenant isolation by the persistence layer,
/// and bytes in an <see cref="IFileStore"/> under server-generated keys. The content type is detected from the bytes
/// (allow-list), never trusted from the client; integrity is verified against the stored SHA-256 on every download.
/// File names are personal data: they are never written to the audit trail.
/// </summary>
public sealed class FileService(IAppDbContext db, ITenantContext tenant, IFileStore store, IAuditWriter audit, TimeProvider clock, IFileScanner? scanner = null)
{
    public const int MaxBytes = 25 * 1024 * 1024;

    public static string? Detect(ReadOnlySpan<byte> b)
    {
        if (b.Length >= 5 && b[..5].SequenceEqual("%PDF-"u8)) return "application/pdf";
        if (b.Length >= 8 && b[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })) return "image/png";
        if (b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "image/jpeg";
        if (b.Length >= 12 && b[..4].SequenceEqual("RIFF"u8) && b.Slice(8, 4).SequenceEqual("WEBP"u8)) return "image/webp";
        if (b.Length >= 132 && b.Slice(128, 4).SequenceEqual("DICM"u8)) return "application/dicom";
        return null;
    }

    public static string SafeName(string? raw)
    {
        var name = Path.GetFileName((raw ?? "").Replace('\\', '/'));
        name = new string(name.Where(c => !char.IsControl(c) && Path.GetInvalidFileNameChars().Contains(c) == false).ToArray()).Trim().TrimStart('.');
        if (name.Length > PatientFile.MaxName) name = name[^PatientFile.MaxName..];
        return name.Length == 0 ? "file" : name;
    }

    public async Task<IReadOnlyList<PatientFileDto>> ListAsync(Guid patientId, bool includeArchived, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        var rows = await db.PatientFiles.AsNoTracking().Where(f => f.PatientId == patientId && (includeArchived || f.ArchivedAt == null))
            .OrderByDescending(f => f.CreatedAt).ToListAsync(ct);
        audit.Record("clinical.files.listed", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return rows.Select(Map).ToList();
    }

    public async Task<PatientFileDto> UploadAsync(Guid patientId, string? fileName, Stream body, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        if (await db.Patients.AnyAsync(p => p.Id == patientId && p.MergedIntoId != null, ct))
            throw new ConflictException("This card was merged into another one.", "merge.card_merged");
        using var buf = new MemoryStream();
        var chunk = new byte[81920];
        int n;
        while ((n = await body.ReadAsync(chunk, ct)) > 0)
        {
            if (buf.Length + n > MaxBytes) throw Invalid("File is larger than the allowed maximum.");
            buf.Write(chunk, 0, n);
        }
        if (buf.Length == 0) throw Invalid("File is empty.");
        var data = buf.ToArray();
        var type = Detect(data) ?? throw Invalid("Unsupported file type. Allowed: PDF, PNG, JPEG, WebP, DICOM.");
        var scan = scanner is null ? FileScanStatus.NotScanned : await scanner.ScanAsync(data, ct);
        if (scan == FileScanStatus.Infected)
        {
            audit.Record("clinical.file.rejected_by_scanner", nameof(Patient), patientId.ToString());
            await db.SaveChangesAsync(ct);
            throw Invalid("The file was rejected by the malware scanner.");
        }
        var org = tenant.RequireOrganization();
        var key = Guid.CreateVersion7();
        await store.WriteAsync(org, key, data, ct);
        var f = PatientFile.Create(patientId, SafeName(fileName), type, data.Length, Convert.ToHexString(SHA256.HashData(data)).ToLowerInvariant(), key, RequireUser(), scan);
        db.PatientFiles.Add(f);
        audit.Record("clinical.file.uploaded", nameof(PatientFile), f.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(f);
    }

    public async Task<PatientFileDto> UpdateAsync(Guid patientId, Guid fileId, UpdateFileRequest request, CancellationToken ct)
    {
        var f = await db.PatientFiles.FirstOrDefaultAsync(x => x.Id == fileId && x.PatientId == patientId, ct) ?? throw new NotFoundException();
        if (f.ArchivedAt is not null) throw new ConflictException("An archived file cannot be edited.", "fileinfo.archived");

        var knownCategory = Enum.TryParse<FileCategory>(request.Category, true, out var category)
            && string.Equals(category.ToString(), request.Category, StringComparison.OrdinalIgnoreCase);
        var latest = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime).AddDays(1);
        var v = new Validator()
            .Check(knownCategory, "category", "Unknown category.")
            .Check(request.ToothFdi is null || Fdi.IsValid(request.ToothFdi.Value), "toothFdi", "Not a valid FDI tooth number.")
            .Check(request.TakenOn is null || (request.TakenOn <= latest && request.TakenOn.Value.Year >= 1900), "takenOn", "Invalid date.")
            .Optional(request.Description, "description", PatientFile.MaxDescription);
        if (request.AppointmentId is { } appointmentId)
            v.Check(await db.Appointments.AnyAsync(a => a.Id == appointmentId && a.PatientId == patientId, ct),
                "appointmentId", "The visit does not belong to this patient.");
        v.ThrowIfInvalid();

        f.Describe(category, request.AppointmentId, request.ToothFdi, request.TakenOn, request.Description);
        audit.Record("clinical.file.updated", nameof(PatientFile), fileId.ToString());
        await db.SaveChangesAsync(ct);
        return Map(f);
    }

    /// <summary>Visits of the patient a file can be bound to: date and status only.</summary>
    public async Task<IReadOnlyList<PatientVisitDto>> VisitsAsync(Guid patientId, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        var visits = await db.Appointments.AsNoTracking().Where(a => a.PatientId == patientId)
            .OrderByDescending(a => a.StartsAt).Take(200)
            .Select(a => new { a.Id, a.StartsAt, a.Status }).ToListAsync(ct);
        return visits.Select(a => new PatientVisitDto(a.Id, a.StartsAt, a.Status.ToString())).ToList();
    }

    public async Task<(PatientFileDto Meta, byte[] Data)> DownloadAsync(Guid patientId, Guid fileId, bool preview, CancellationToken ct)
    {
        var f = await db.PatientFiles.AsNoTracking().FirstOrDefaultAsync(x => x.Id == fileId && x.PatientId == patientId, ct) ?? throw new NotFoundException();
        byte[] data;
        try { data = await store.ReadAsync(tenant.RequireOrganization(), f.StorageKey, ct) ?? throw new NotFoundException(); }
        catch (FileEnvelopeException ex)
        {
            var missingKey = ex.Error == FileEnvelopeError.KeyUnavailable;
            audit.Record(missingKey ? "clinical.file.key_unavailable" : "clinical.file.integrity_failed", nameof(PatientFile), fileId.ToString());
            await db.SaveChangesAsync(ct);
            throw missingKey
                ? new ConflictException("The file cannot be opened: its encryption key is not configured.", "fileinfo.key_unavailable")
                : new ConflictException("Stored file failed its integrity check.", "fileinfo.integrity");
        }
        if (!string.Equals(Convert.ToHexString(SHA256.HashData(data)), f.Sha256, StringComparison.OrdinalIgnoreCase))
        {
            audit.Record("clinical.file.integrity_failed", nameof(PatientFile), fileId.ToString());
            await db.SaveChangesAsync(ct);
            throw new ConflictException("Stored file failed its integrity check.", "fileinfo.integrity");
        }
        // Both are access to the content and both stay in the log; the names keep list thumbnails apart from saved copies.
        audit.Record(preview ? "clinical.file.previewed" : "clinical.file.downloaded", nameof(PatientFile), fileId.ToString());
        await db.SaveChangesAsync(ct);
        return (Map(f), data);
    }

    public async Task ArchiveAsync(Guid patientId, Guid fileId, string reason, CancellationToken ct)
    {
        var f = await db.PatientFiles.FirstOrDefaultAsync(x => x.Id == fileId && x.PatientId == patientId, ct) ?? throw new NotFoundException();
        new Validator().Required(reason, nameof(reason), 500).ThrowIfInvalid();
        if (f.ArchivedAt is not null) throw new ConflictException("Already archived.");
        f.Archive(reason, RequireUser(), clock.GetUtcNow());
        audit.Record("clinical.file.archived", nameof(PatientFile), fileId.ToString());
        await db.SaveChangesAsync(ct);
    }

    private async Task EnsurePatientAsync(Guid id, CancellationToken ct)
    {
        if (!await db.Patients.AnyAsync(p => p.Id == id, ct)) throw new NotFoundException();
    }

    private Guid RequireUser() => tenant.UserId ?? throw new ForbiddenException("No user in context.");
    private static ValidationFailedException Invalid(string msg) => new(new Dictionary<string, string[]> { ["file"] = [msg] });
    private static PatientFileDto Map(PatientFile f) => new(f.Id, f.FileName, f.ContentType, f.SizeBytes, f.Sha256, f.UploadedById, f.CreatedAt, f.ArchivedAt, f.ArchiveReason,
        f.AppointmentId, f.ToothFdi, f.Category.ToString(), f.TakenOn, f.Description, f.ScanStatus.ToString());
}
