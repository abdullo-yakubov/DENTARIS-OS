using System.Security.Cryptography;
using System.Text;

namespace Tabassum.Application.Patients;

public enum FileEnvelopeError { KeyUnavailable, Tampered }

/// <summary>Carries no key material and no file content.</summary>
public sealed class FileEnvelopeException(FileEnvelopeError error) : Exception(
    error == FileEnvelopeError.KeyUnavailable ? "The encryption key of this file is not configured." : "The stored file failed authentication.")
{
    public FileEnvelopeError Error { get; } = error;
}

/// <summary>
/// Encryption keys by id. Only the active key encrypts; every listed key decrypts, which is how rotation works: add a new key,
/// make it active, keep the old ones for reading.
/// </summary>
public sealed class FileKeyRing
{
    public const int KeyBytes = 32;
    private const int MaxKeyId = 64;
    private readonly Dictionary<string, byte[]> _keys;

    public string? ActiveKeyId { get; }
    public bool IsEnabled => ActiveKeyId is not null;
    public static FileKeyRing Disabled { get; } = new(null, []);

    private FileKeyRing(string? activeKeyId, Dictionary<string, byte[]> keys)
    {
        ActiveKeyId = activeKeyId;
        _keys = keys;
    }

    /// <summary>Builds a ring from configuration values. Error messages name key ids only, never values.</summary>
    public static FileKeyRing Create(string? activeKeyId, IEnumerable<KeyValuePair<string, string?>> base64Keys)
    {
        var keys = new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);
        foreach (var (id, value) in base64Keys)
        {
            if (string.IsNullOrWhiteSpace(value)) continue;
            if (id.Length is 0 or > MaxKeyId || !id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.'))
                throw new InvalidOperationException("Storage:Encryption key ids may contain only letters, digits, '-', '_' and '.' (up to 64).");
            var bytes = new byte[KeyBytes + 1];
            if (!Convert.TryFromBase64String(value.Trim(), bytes, out var length) || length != KeyBytes)
                throw new InvalidOperationException($"Storage:Encryption:Keys:{id} must be {KeyBytes} bytes in base64.");
            keys[id] = bytes[..KeyBytes];
        }
        var active = string.IsNullOrWhiteSpace(activeKeyId) ? null : activeKeyId.Trim();
        if (active is null && keys.Count > 0)
            throw new InvalidOperationException("Storage:Encryption:ActiveKeyId is required when encryption keys are configured.");
        if (active is not null && !keys.ContainsKey(active))
            throw new InvalidOperationException($"Storage:Encryption:ActiveKeyId '{active}' has no key in Storage:Encryption:Keys.");
        return new FileKeyRing(active, keys);
    }

    internal byte[]? Find(string keyId) => _keys.GetValueOrDefault(keyId);
}

/// <summary>
/// AES-256-GCM envelope: magic(8) | version(1) | key id length(1) | key id | nonce(12) | tag(16) | ciphertext.
/// Additional authenticated data binds the bytes to the organization and storage key, so a blob copied to another
/// tenant or record does not decrypt. Data without the magic header is legacy plaintext and is returned unchanged
/// (its SHA-256 is still verified by the caller).
/// </summary>
public static class FileEnvelope
{
    private const byte Version = 1;
    private const int NonceBytes = 12;
    private const int TagBytes = 16;
    private static ReadOnlySpan<byte> Magic => "\0DNTLENC"u8;

    public static bool IsEncrypted(ReadOnlySpan<byte> data) => data.StartsWith(Magic);

    /// <summary>Encrypts with the active key; returns the input unchanged when encryption is not configured.</summary>
    public static byte[] Seal(FileKeyRing ring, byte[] plaintext, Guid organizationId, Guid storageKey)
    {
        if (ring.ActiveKeyId is not { } keyId) return plaintext;
        var key = ring.Find(keyId) ?? throw new FileEnvelopeException(FileEnvelopeError.KeyUnavailable);
        var id = Encoding.ASCII.GetBytes(keyId);
        var header = Magic.Length + 2 + id.Length;
        var result = new byte[header + NonceBytes + TagBytes + plaintext.Length];
        Magic.CopyTo(result);
        result[Magic.Length] = Version;
        result[Magic.Length + 1] = (byte)id.Length;
        id.CopyTo(result, Magic.Length + 2);
        var nonce = result.AsSpan(header, NonceBytes);
        RandomNumberGenerator.Fill(nonce);
        using var aes = new AesGcm(key, TagBytes);
        aes.Encrypt(nonce, plaintext, result.AsSpan(header + NonceBytes + TagBytes), result.AsSpan(header + NonceBytes, TagBytes),
            Aad(organizationId, storageKey));
        return result;
    }

    public static byte[] Open(FileKeyRing ring, byte[] stored, Guid organizationId, Guid storageKey)
    {
        if (!IsEncrypted(stored)) return stored;
        if (stored.Length < Magic.Length + 2 || stored[Magic.Length] != Version) throw new FileEnvelopeException(FileEnvelopeError.Tampered);
        int idLength = stored[Magic.Length + 1];
        var header = Magic.Length + 2 + idLength;
        if (stored.Length < header + NonceBytes + TagBytes) throw new FileEnvelopeException(FileEnvelopeError.Tampered);
        var keyId = Encoding.ASCII.GetString(stored, Magic.Length + 2, idLength);
        var key = ring.Find(keyId) ?? throw new FileEnvelopeException(FileEnvelopeError.KeyUnavailable);
        var plaintext = new byte[stored.Length - header - NonceBytes - TagBytes];
        using var aes = new AesGcm(key, TagBytes);
        try
        {
            aes.Decrypt(stored.AsSpan(header, NonceBytes), stored.AsSpan(header + NonceBytes + TagBytes), stored.AsSpan(header + NonceBytes, TagBytes),
                plaintext, Aad(organizationId, storageKey));
        }
        catch (AuthenticationTagMismatchException) { throw new FileEnvelopeException(FileEnvelopeError.Tampered); }
        return plaintext;
    }

    private static byte[] Aad(Guid organizationId, Guid storageKey)
    {
        var aad = new byte[32];
        organizationId.TryWriteBytes(aad.AsSpan(0, 16));
        storageKey.TryWriteBytes(aad.AsSpan(16, 16));
        return aad;
    }
}
