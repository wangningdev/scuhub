[CmdletBinding()]
param(
  [string]$ProjectRoot
)

$ErrorActionPreference = "Stop"
if ([string]::IsNullOrWhiteSpace($ProjectRoot)) { $ProjectRoot = Split-Path -Parent $PSScriptRoot }
$logDirectory = Join-Path $ProjectRoot "logs"
$logPath = Join-Path $logDirectory "local-crawler.log"
New-Item -ItemType Directory -Force -Path $logDirectory | Out-Null

$envPath = Join-Path $ProjectRoot ".env.local"
if (-not (Test-Path -LiteralPath $envPath)) {
  throw "Missing .env.local. Add NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before enabling the scheduled crawler."
}

Get-Content -LiteralPath $envPath | ForEach-Object {
  if ($_ -match '^\s*([^#=\s]+)\s*=\s*(.*)\s*$') {
    $name = $matches[1]
    $value = $matches[2].Trim('"')
    [Environment]::SetEnvironmentVariable($name, $value, "Process")
  }
}

if ([string]::IsNullOrWhiteSpace($env:NEXT_PUBLIC_SUPABASE_URL) -or [string]::IsNullOrWhiteSpace($env:SUPABASE_SERVICE_ROLE_KEY)) {
  throw ".env.local does not contain the required server-side database configuration."
}

$stamp = (Get-Date).ToString("o")
Add-Content -LiteralPath $logPath -Value "[$stamp] starting crawl" -Encoding utf8
Push-Location $ProjectRoot
try {
  & npm.cmd run crawl 2>&1 | ForEach-Object {
    Add-Content -LiteralPath $logPath -Value $_ -Encoding utf8
    Write-Output $_
  }
  if ($LASTEXITCODE -ne 0) { throw "Crawler exited with code $LASTEXITCODE." }
  Add-Content -LiteralPath $logPath -Value "[$((Get-Date).ToString('o'))] crawl completed" -Encoding utf8
} finally {
  Pop-Location
}
