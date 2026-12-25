using Tabassum.Domain.Clinical;

namespace Tabassum.Application.Patients;

/// <summary>Optional malware scanner. Without one, files are recorded and shown as "not scanned".</summary>
public interface IFileScanner
{
    Task<FileScanStatus> ScanAsync(byte[] data, CancellationToken ct);
}
