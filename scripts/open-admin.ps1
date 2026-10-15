param(
  [string]$IdentityFile = (Join-Path $env:USERPROFILE '.ssh/ALIYUN.pem'),
  [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$knownHosts = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../ops/aliyun/known_hosts'))
if (!(Test-Path -LiteralPath $IdentityFile -PathType Leaf)) { throw "SSH key not found: $IdentityFile" }
if (Get-NetTCPConnection -State Listen -LocalPort 33025 -ErrorAction SilentlyContinue) {
  throw 'Port 33025 is already in use. Close the existing admin tunnel before opening another.'
}
$log = Join-Path ([IO.Path]::GetTempPath()) ('scu24h-admin-' + [Guid]::NewGuid().ToString('N') + '.log')
$sshArgs = @('-N', '-i', ('"' + $IdentityFile + '"'), '-o', 'BatchMode=yes',
  '-o', 'ExitOnForwardFailure=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=30',
  '-o', 'ServerAliveCountMax=3', '-o', 'StrictHostKeyChecking=yes',
  '-o', ('"UserKnownHostsFile=' + $knownHosts + '"'),
  '-L', '127.0.0.1:33025:127.0.0.1:32024', 'root@@SERVER_PUBLIC_IP@')
$tunnel = Start-Process -FilePath 'ssh.exe' -ArgumentList $sshArgs -WindowStyle Hidden -RedirectStandardError $log -PassThru
try {
  $ready = $false
  for ($attempt = 0; $attempt -lt 40; $attempt++) {
    $tunnel.Refresh()
    if ($tunnel.HasExited) { throw (Get-Content -LiteralPath $log -Raw) }
    if (Get-NetTCPConnection -State Listen -LocalPort 33025 -OwningProcess $tunnel.Id -ErrorAction SilentlyContinue) { $ready = $true; break }
    Start-Sleep -Milliseconds 250
  }
  if (!$ready) { throw 'SSH tunnel did not become ready.' }
  if (!$NoBrowser) { Start-Process 'http://localhost:33025/admin' }
  Write-Host "Admin: http://localhost:33025/admin"
  Write-Host "Close the encrypted tunnel when finished: Stop-Process -Id $($tunnel.Id)"
} catch {
  if (!$tunnel.HasExited) { Stop-Process -Id $tunnel.Id }
  throw
}
