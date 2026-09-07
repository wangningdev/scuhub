[CmdletBinding()]
param(
  [ValidateSet(15, 30)]
  [int]$Minutes = 30,
  [string]$ProjectRoot
)

$ErrorActionPreference = "Stop"
if ([string]::IsNullOrWhiteSpace($ProjectRoot)) { $ProjectRoot = Split-Path -Parent $PSScriptRoot }
$runner = Join-Path $ProjectRoot "scripts\run-local-crawler.ps1"
if (-not (Test-Path -LiteralPath $runner)) { throw "Crawler runner was not found: $runner" }
if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot ".env.local"))) { throw "Create .env.local before installing the scheduled crawler." }

$taskName = "SCU24H Public Notice Crawler"
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$runner`" -ProjectRoot `"$ProjectRoot`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2)
$trigger.RepetitionInterval = New-TimeSpan -Minutes $Minutes
$trigger.RepetitionDuration = [TimeSpan]::MaxValue
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Description "Fetches public SCU notices and writes deduplicated records to SCU24H Supabase." -Force | Out-Null
Write-Output "Installed $taskName. It runs every $Minutes minutes while this Windows account can run scheduled tasks."
