# Runs the API with settings from .env (API on http://localhost:5080).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Get-Content (Join-Path $root '.env') | Where-Object { $_ -match '^\s*[^#].*=' } | ForEach-Object {
    $k, $v = $_ -split '=', 2
    [Environment]::SetEnvironmentVariable($k.Trim(), $v.Trim())
}
$port = if ($env:DENTALIS_API_PORT) { $env:DENTALIS_API_PORT } else { '5080' }
$env:ASPNETCORE_URLS = "http://localhost:$port"
$env:ASPNETCORE_ENVIRONMENT = "Development"   # dev only: allows non-HTTPS cookies on localhost
dotnet run --project (Join-Path $root 'src/Dentalis.Api')
