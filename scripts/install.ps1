# First-run installer: creates infrastructure/prod/.env with generated secrets (once), builds and starts the stack,
# waits until the API reports ready. The organization/owner account is then created in the browser (setup wizard).
# Prerequisite: Docker Desktop / Docker Engine with the compose plugin. Re-running keeps existing secrets and data.
param(
    [string]$HostName = 'localhost',
    [int]$HttpsPort = 443,
    [int]$HttpPort = 80,
    [string]$ProjectName = 'dentalis-prod'
)
$ErrorActionPreference = 'Stop'
$dir = Join-Path (Split-Path -Parent $PSScriptRoot) 'infrastructure/prod'
$envFile = Join-Path $dir '.env'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker is not installed or not on PATH.' }
docker info *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker is not running.' }

if (-not (Test-Path $envFile)) {
    $bytes = New-Object byte[] 24
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $pw = [Convert]::ToBase64String($bytes).Replace('+', 'A').Replace('/', 'B').Replace('=', 'C')
    @("DENTALIS_DB_PASSWORD=$pw", "DENTALIS_HOST=$HostName", "DENTALIS_HTTPS_PORT=$HttpsPort", "DENTALIS_HTTP_PORT=$HttpPort") |
        Set-Content $envFile -Encoding ascii
    Write-Host "Created $envFile (secrets generated; not shown, not committed)."
} else { Write-Host "Keeping existing $envFile" }

docker compose -p $ProjectName --env-file $envFile -f (Join-Path $dir 'docker-compose.yml') up -d --build
if ($LASTEXITCODE -ne 0) { throw 'docker compose up failed' }

$port = ((Get-Content $envFile | Where-Object { $_ -like 'DENTALIS_HTTPS_PORT=*' }) -split '=')[1]
$hostName = ((Get-Content $envFile | Where-Object { $_ -like 'DENTALIS_HOST=*' }) -split '=')[1]
$url = if ($port -eq '443') { "https://$hostName" } else { "https://${hostName}:$port" }
$ready = $false
foreach ($i in 1..60) {
    # Probe from inside the stack (plain HTTP to the API): no dependency on the local certificate or PowerShell version.
    $out = docker compose -p $ProjectName --env-file $envFile -f (Join-Path $dir 'docker-compose.yml') exec -T caddy wget -qO- http://api:8080/health/ready 2>$null
    if ($LASTEXITCODE -eq 0 -and $out -match 'Healthy') { $ready = $true; break }
    Start-Sleep 3
}
if (-not $ready) { Write-Warning "Not ready after 3 min. Check: docker compose -p $ProjectName logs api"; exit 1 }
Write-Host "DENTALIS OS is ready: $url  (open it to create the organization and owner account)"
Write-Host 'HTTPS uses a local certificate authority for localhost/IP hosts; use a public DNS name for a trusted certificate.'
Write-Host 'Next: set DENTALIS_BACKUP_KEY (node scripts/backup-crypt.mjs keygen) and register scripts/register-backup-task.ps1.'
