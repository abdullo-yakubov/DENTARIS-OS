# Restore drill: verifies manifest hashes, restores the dump into a SCRATCH database (never the live one),
# compares row counts and file hashes against the source, measures RTO, then drops the scratch DB.
param(
    [Parameter(Mandatory)][string]$BackupDir,
    [string]$Container = 'dentalis-os-postgres',
    [string]$SourceDatabase = 'dentalis',
    [string]$DbUser = 'dentalis',
    [string]$Scratch = 'dentalis_restore_check'
)
$ErrorActionPreference = 'Stop'
if ($Scratch -eq $SourceDatabase) { throw 'Refusing to restore over the source database.' }
$manifest = Get-Content (Join-Path $BackupDir 'manifest.json') -Raw | ConvertFrom-Json
foreach ($a in $manifest.artifacts) {
    $h = (Get-FileHash (Join-Path $BackupDir $a.name) -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($h -ne $a.sha256) { throw "Integrity failure: $($a.name)" }
}
Write-Host 'Manifest hashes: OK'
$sw = [Diagnostics.Stopwatch]::StartNew()   # RTO includes decryption
$work = Join-Path ([IO.Path]::GetTempPath()) ("tabassum-dec-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $work | Out-Null
# Any terminating error: never leave decrypted patient data in %TEMP%.
trap { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue; break }
foreach ($n in 'db.dump', 'files.zip') {
    $src = Join-Path $BackupDir $n
    if (Test-Path "$src.enc") {
        node (Join-Path $PSScriptRoot 'backup-crypt.mjs') decrypt "$src.enc" (Join-Path $work $n)
        if ($LASTEXITCODE -ne 0) { throw "Decryption/authentication failed for $n" }
    } else { Copy-Item $src (Join-Path $work $n) }
}

docker exec $Container psql -U $DbUser -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $Scratch" -c "CREATE DATABASE $Scratch"
if ($LASTEXITCODE -ne 0) { throw 'create scratch failed' }
docker cp (Join-Path $work 'db.dump') "${Container}:/tmp/restore.dump"
docker exec $Container pg_restore -U $DbUser -d $Scratch --no-owner --exit-on-error /tmp/restore.dump
if ($LASTEXITCODE -ne 0) { throw "pg_restore failed ($LASTEXITCODE)" }
docker exec $Container rm -f /tmp/restore.dump
$sw.Stop()

$tables = docker exec $Container psql -U $DbUser -d $SourceDatabase -At -c "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1"
$bad = @()
foreach ($t in $tables) {
    # No double quotes in the SQL: PS 5.1 strips them when calling native exes. format(%I) quotes the identifier server-side.
    $q = "select (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', '$t'), false, true, '')))[1]::text"
    $src = (docker exec $Container psql -U $DbUser -d $SourceDatabase -At -c $q).Trim()
    $dst = (docker exec $Container psql -U $DbUser -d $Scratch -At -c $q).Trim()
    if ($src -ne $dst) { $bad += "$t src=$src restored=$dst" }
}
# Files: extract archive to temp and confirm every stored file hash matches the DB's recorded SHA-256.
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("tabassum-restore-" + [guid]::NewGuid().ToString('N'))
Expand-Archive (Join-Path $work 'files.zip') $tmp -ErrorAction SilentlyContinue
$files = 'select "StorageKey","Sha256" from "PatientFiles"' | docker exec -i $Container psql -U $DbUser -d $Scratch -At -F '|'   # stdin keeps the double quotes intact
$missing = 0; $mismatch = 0; $n = 0
foreach ($row in $files) {
    if (-not $row) { continue }
    $n++
    $key, $sha = $row -split '\|'
    $key = $key.Replace('-', '')   # DB stores the GUID with hyphens; the store names files with the "N" format
    $p = Get-ChildItem $tmp -Recurse -File -ErrorAction SilentlyContinue | Where-Object Name -eq $key | Select-Object -First 1
    if (-not $p) { $missing++ } elseif ((Get-FileHash $p.FullName -Algorithm SHA256).Hash -ne $sha) { $mismatch++ }
}
Remove-Item $tmp, $work -Recurse -Force -ErrorAction SilentlyContinue
docker exec $Container psql -U $DbUser -d postgres -c "DROP DATABASE $Scratch" | Out-Null

$result = [ordered]@{ rtoDbRestoreSeconds = [math]::Round($sw.Elapsed.TotalSeconds, 2); tables = @($tables).Count; rowCountMismatches = $bad; files = $n; filesMissing = $missing; filesHashMismatch = $mismatch }
$result | ConvertTo-Json
if ($bad.Count -or $missing -or $mismatch) { throw 'RESTORE VERIFICATION FAILED' }
Write-Host 'RESTORE VERIFIED'
