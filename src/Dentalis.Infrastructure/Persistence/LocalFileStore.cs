using Dentalis.Application.Abstractions;
using Dentalis.Application.Patients;

namespace Dentalis.Infrastructure.Persistence;

/// <summary>
/// Filesystem store: {root}/{organizationId:N}/{key[0..2]}/{key:N}. Only server-generated GUIDs ever reach the path,
/// so path traversal is impossible by construction. Writes are atomic (temp file then move) and never overwrite.
/// With a configured key ring the bytes are encrypted at rest; older plaintext files remain readable.
/// </summary>
public sealed class LocalFileStore(string root, FileKeyRing? keys = null) : IFileStore
{
    private readonly FileKeyRing _keys = keys ?? FileKeyRing.Disabled;

    private string PathOf(Guid organizationId, Guid key)
    {
        var name = key.ToString("N");
        return Path.Combine(root, organizationId.ToString("N"), name[..2], name);
    }

    public async Task WriteAsync(Guid organizationId, Guid key, byte[] data, CancellationToken ct)
    {
        var path = PathOf(organizationId, key);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temp = $"{path}.{Guid.NewGuid():N}.tmp";
        try
        {
            await File.WriteAllBytesAsync(temp, FileEnvelope.Seal(_keys, data, organizationId, key), ct);
            File.Move(temp, path, overwrite: false);
        }
        finally
        {
            // Only a failed write leaves the temp file behind.
            if (File.Exists(temp)) File.Delete(temp);
        }
    }

    /// <exception cref="FileEnvelopeException">The key is missing or the stored bytes fail authentication.</exception>
    public async Task<byte[]?> ReadAsync(Guid organizationId, Guid key, CancellationToken ct)
    {
        var path = PathOf(organizationId, key);
        if (!File.Exists(path)) return null;
        return FileEnvelope.Open(_keys, await File.ReadAllBytesAsync(path, ct), organizationId, key);
    }
}
