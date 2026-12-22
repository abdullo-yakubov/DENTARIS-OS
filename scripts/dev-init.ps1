# Creates .env with a random DB password (only if missing) and starts the dev PostgreSQL container.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'
if (-not (Test-Path $envFile)) {
    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $pw = [Convert]::ToBase64String($bytes).Replace('+','a').Replace('/','b').Replace('=','')
    $port = 55442
    @(
        "DENTALIS_DB_PORT=$port",
        "DENTALIS_DB_PASSWORD=$pw",
        "ConnectionStrings__Dentalis=Host=127.0.0.1;Port=$port;Database=dentalis;Username=dentalis;Password=$pw",
        "Database__AutoMigrate=true"
    ) | Set-Content -Path $envFile -Encoding utf8
    Write-Host ".env created"
}
docker compose --env-file $envFile -f (Join-Path $root 'infrastructure/dev/docker-compose.yml') up -d --wait
