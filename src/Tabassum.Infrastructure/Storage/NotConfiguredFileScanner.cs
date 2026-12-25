using Tabassum.Application.Patients;
using Tabassum.Domain.Clinical;

namespace Tabassum.Infrastructure.Storage;

/// <summary>No scanner is connected: files are honestly recorded as not scanned.</summary>
public sealed class NotConfiguredFileScanner : IFileScanner
{
    public Task<FileScanStatus> ScanAsync(byte[] data, CancellationToken ct) => Task.FromResult(FileScanStatus.NotScanned);
}
