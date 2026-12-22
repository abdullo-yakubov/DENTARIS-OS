namespace Dentalis.Application.Abstractions;

/// <summary>Opaque blob storage. Keys are server-generated; callers never pass client-supplied names.</summary>
public interface IFileStore
{
    Task WriteAsync(Guid organizationId, Guid key, byte[] data, CancellationToken ct);
    Task<byte[]?> ReadAsync(Guid organizationId, Guid key, CancellationToken ct);
}
