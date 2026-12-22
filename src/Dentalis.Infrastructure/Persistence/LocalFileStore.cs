using Dentalis.Application.Abstractions;

namespace Dentalis.Infrastructure.Persistence;

/// <summary>
/// File-system blob store outside the web root: {root}/{organizationId}/{key[0..2]}/{key}. Keys are server-generated GUIDs,
/// so no client input ever reaches a path. Writes go through a temp file + atomic move. NOT encrypted at the application
/// level: rely on volume encryption (documented gap).
/// </summary>
public sealed class LocalFileStore(string root) : IFileStore
{
    private string PathFor(Guid org, Guid key)
    {
        var k = key.ToString("N");
        return Path.Combine(root, org.ToString("N"), k[..2], k);
    }

    public async Task WriteAsync(Guid organizationId, Guid key, byte[] data, CancellationToken ct)
    {
        var path = PathFor(organizationId, key);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var tmp = path + ".tmp";
        await File.WriteAllBytesAsync(tmp, data, ct);
        File.Move(tmp, path, overwrite: false);
    }

    public async Task<byte[]?> ReadAsync(Guid organizationId, Guid key, CancellationToken ct)
    {
        var path = PathFor(organizationId, key);
        return File.Exists(path) ? await File.ReadAllBytesAsync(path, ct) : null;
    }
}
