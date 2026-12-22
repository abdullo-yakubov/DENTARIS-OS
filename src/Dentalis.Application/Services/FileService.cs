using System.Security.Cryptography;
using Dentalis.Application.Abstractions;
using Dentalis.Contracts;
using Dentalis.Domain.Clinical;
using Dentalis.Domain.Patients;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

/// <summary>
/// Protected patient attachments. Authorization (clinical.*) at the API edge, tenant isolation by the persistence layer,
/// and bytes in an <see cref="IFileStore"/> under server-generated keys. The content type is detected from the bytes
/// (allow-list), never trusted from the client; integrity is verified against the stored SHA-256 on every download.
/// File names are personal data: they are never written to the audit trail.
/// </summary>
public sealed class FileService(IAppDbContext db, ITenantContext tenant, IFileStore store, IAuditWriter audit, TimeProvider clock)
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
        var org = tenant.RequireOrganization();
        var key = Guid.CreateVersion7();
        await store.WriteAsync(org, key, data, ct);
        var f = PatientFile.Create(patientId, SafeName(fileName), type, data.Length, Convert.ToHexString(SHA256.HashData(data)).ToLowerInvariant(), key, RequireUser());
        db.PatientFiles.Add(f);
        audit.Record("clinical.file.uploaded", nameof(PatientFile), f.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(f);
    }

    public async Task<(PatientFileDto Meta, byte[] Data)> DownloadAsync(Guid patientId, Guid fileId, CancellationToken ct)
    {
        var f = await db.PatientFiles.AsNoTracking().FirstOrDefaultAsync(x => x.Id == fileId && x.PatientId == patientId, ct) ?? throw new NotFoundException();
        var data = await store.ReadAsync(tenant.RequireOrganization(), f.StorageKey, ct) ?? throw new NotFoundException();
        if (!string.Equals(Convert.ToHexString(SHA256.HashData(data)), f.Sha256, StringComparison.OrdinalIgnoreCase))
        {
            audit.Record("clinical.file.integrity_failed", nameof(PatientFile), fileId.ToString());
            await db.SaveChangesAsync(ct);
            throw new ConflictException("Stored file failed its integrity check.");
        }
        audit.Record("clinical.file.downloaded", nameof(PatientFile), fileId.ToString());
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
    private static PatientFileDto Map(PatientFile f) => new(f.Id, f.FileName, f.ContentType, f.SizeBytes, f.Sha256, f.UploadedById, f.CreatedAt, f.ArchivedAt, f.ArchiveReason);
}
