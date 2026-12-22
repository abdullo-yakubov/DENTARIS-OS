# Creates a consistent backup: PostgreSQL custom-format dump + patient file store + manifest with SHA-256 per artifact.
# Dev/compose default: pg_dump runs inside the dentalis-os-postgres container, so no DB password is read or logged here.
# Output (gitignored): backups/<utc-stamp>/{db.dump,files.zip,manifest.json}
param(
    [string]$Container = 'dentalis-os-postgres',
    [string]$Database = 'dentalis',
    [string]$DbUser = 'dentalis',
    [string]$StorageRoot,
    [string]$OutRoot,
    [int]$KeepLast = 14,
    [switch]$AllowUnencrypted
)
$ErrorActionPreference = 'Stop'
$encrypt = [bool]$env:DENTALIS_BACKUP_KEY
if (-not $encrypt -and -not $AllowUnencrypted) { throw 'DENTALIS_BACKUP_KEY is not set. Backups contain patient data and must be encrypted (node scripts/backup-crypt.mjs keygen). Use -AllowUnencrypted only for throwaway dev data.' }
$root = Split-Path -Parent $PSScriptRoot
if (-not $StorageRoot) { $StorageRoot = Join-Path $root 'src/Dentalis.Api/storage/files' }
if (-not $OutRoot) { $OutRoot = Join-Path $root 'backups' }
$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$dir = Join-Path $OutRoot $stamp
New-Item -ItemType Directory -Force $dir | Out-Null
$sw = [Diagnostics.Stopwatch]::StartNew()

# File store first, then DB: every file referenced by the DB snapshot already exists in the archive (files are never deleted).
$filesZip = Join-Path $dir 'files.zip'
if (Test-Path $StorageRoot) { Compress-Archive -Path (Join-Path $StorageRoot '*') -DestinationPath $filesZip -CompressionLevel Optimal -ErrorAction SilentlyContinue }
if (-not (Test-Path $filesZip)) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::Open($filesZip, 'Create').Dispose()   # empty store -> empty archive
}

$dump = Join-Path $dir 'db.dump'
docker exec $Container pg_dump -U $DbUser -d $Database -Fc --no-owner -f /tmp/backup.dump   # file inside container: no binary through the PS pipe
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed ($LASTEXITCODE)" }
docker cp "${Container}:/tmp/backup.dump" $dump
if ($LASTEXITCODE -ne 0) { throw 'docker cp failed' }
docker exec $Container rm -f /tmp/backup.dump
if ($encrypt) {
    foreach ($n in 'db.dump', 'files.zip') {
        $p = Join-Path $dir $n
        node (Join-Path $PSScriptRoot 'backup-crypt.mjs') encrypt $p "$p.enc"
        if ($LASTEXITCODE -ne 0) { throw "encryption failed for $n" }
        Remove-Item $p -Force   # never leave the plaintext next to the ciphertext
    }
}
$sw.Stop()

$manifest = [ordered]@{
    createdUtc = (Get-Date).ToUniversalTime().ToString('o')
    database = $Database
    encrypted = $encrypt
    durationSeconds = [math]::Round($sw.Elapsed.TotalSeconds, 2)
    artifacts = @(Get-ChildItem $dir -File | Where-Object Name -ne 'manifest.json' | ForEach-Object {
        [ordered]@{ name = $_.Name; bytes = $_.Length; sha256 = (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant() }
    })
}
$manifest | ConvertTo-Json -Depth 4 | Set-Content (Join-Path $dir 'manifest.json') -Encoding utf8
# Retention: keep the newest $KeepLast timestamped backup folders; only folders matching the stamp pattern are ever removed.
Get-ChildItem $OutRoot -Directory | Where-Object { $_.Name -match '^[0-9]{8}T[0-9]{6}Z$' } | Sort-Object Name -Descending | Select-Object -Skip $KeepLast | Remove-Item -Recurse -Force
Write-Host "Backup OK: $dir ($($manifest.durationSeconds)s)"
$dir
