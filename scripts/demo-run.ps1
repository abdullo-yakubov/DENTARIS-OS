# Starts the API against a SEPARATE demo database (dentalis_demo) in the dev PostgreSQL container, so the working DB is never touched.
# Seed it afterwards with: node scripts/demo-seed.mjs http://localhost:5081   (synthetic data only)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Get-Content (Join-Path $root '.env') | Where-Object { $_ -match '^\s*[^#].*=' } | ForEach-Object {
    $k, $v = $_ -split '=', 2
    [Environment]::SetEnvironmentVariable($k.Trim(), $v.Trim())
}
$exists = docker exec dentalis-os-postgres psql -U dentalis -d postgres -At -c "select 1 from pg_database where datname='dentalis_demo'"
if (-not $exists) { docker exec dentalis-os-postgres psql -U dentalis -d postgres -c "CREATE DATABASE dentalis_demo" | Out-Null }
$env:ConnectionStrings__Dentalis = $env:ConnectionStrings__Dentalis -replace 'Database=dentalis;', 'Database=dentalis_demo;'
$env:Security__ApiPermitPerMinute = '100000'
$env:ASPNETCORE_URLS = 'http://localhost:5081'
$env:ASPNETCORE_ENVIRONMENT = 'Development'
dotnet run --project (Join-Path $root 'src/Dentalis.Api')
