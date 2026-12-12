# Installs the pinned versions in a temporary profile, starts the memory engine and loads the
# product extensions with the real loader (`build/smoke-pins.mjs`). It fails if anything does.
# Used by `.github/workflows/pins.yml`; it also runs by hand from the repository root.
$ErrorActionPreference = 'Stop'
$root = Join-Path ([System.IO.Path]::GetTempPath()) ("picode-pin-smoke-" + [guid]::NewGuid().ToString())
$runtime = Join-Path $root 'runtime'
$profile = Join-Path $root 'profile'
New-Item -ItemType Directory -Force $runtime, (Join-Path $profile 'npm') | Out-Null
$engineProcess = $null
try {
  $specs = node build/pin-smoke-specs.mjs | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { throw 'Could not read exact pins' }
  $engine = Get-Content -Raw build/distribution/engram.json | ConvertFrom-Json
  if ($engine.version -notmatch '^\d+\.\d+\.\d+$' -or $engine.asset -notmatch '^engram_\d+\.\d+\.\d+_windows_amd64\.zip$' -or $engine.sha256 -notmatch '^[a-fA-F0-9]{64}$') { throw 'Invalid engine pin' }
  $archive = Join-Path $root $engine.asset
  Invoke-WebRequest -Uri "https://github.com/Gentleman-Programming/engram/releases/download/v$($engine.version)/$($engine.asset)" -OutFile $archive
  if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $engine.sha256) { throw 'Engine checksum mismatch' }
  $engineDir = Join-Path $root 'engine'
  Expand-Archive -LiteralPath $archive -DestinationPath $engineDir
  $engineFile = Get-ChildItem -LiteralPath $engineDir -Filter 'engram.exe' -File -Recurse | Select-Object -First 1
  if ($null -eq $engineFile) { throw 'Engine executable missing' }
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  $port = $listener.LocalEndpoint.Port
  $listener.Stop()
  $env:ENGRAM_BIN = $engineFile.FullName
  $env:ENGRAM_DATA_DIR = Join-Path $root 'memory'
  $env:ENGRAM_PORT = [string]$port
  $engineProcess = Start-Process -FilePath $engineFile.FullName -ArgumentList @('serve', [string]$port) -PassThru -WindowStyle Hidden
  $healthy = $false
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    if ($engineProcess.HasExited) { break }
    try { $health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/health" -TimeoutSec 1; if ($health.service -eq 'engram' -and $health.status -eq 'ok' -and $health.version -eq $engine.version -and $health.instance_id) { $healthy = $true; break } } catch { }
    Start-Sleep -Milliseconds 250
  }
  if (-not $healthy) { throw 'The candidate memory engine did not become healthy' }
  npm install --prefix $runtime --ignore-scripts --no-save --no-audit --no-fund $specs.runtime
  if ($LASTEXITCODE -ne 0) { throw 'Could not install the candidate runtime' }
  npm install --prefix (Join-Path $profile 'npm') --ignore-scripts --no-save --no-audit --no-fund @($specs.packages)
  if ($LASTEXITCODE -ne 0) { throw 'Could not install the candidate product packages' }
  node build/smoke-pins.mjs $runtime $profile $root
  if ($LASTEXITCODE -ne 0) { throw 'The installed packages failed the compatibility smoke' }
} finally {
  if ($null -ne $engineProcess -and -not $engineProcess.HasExited) { Stop-Process -Id $engineProcess.Id -ErrorAction SilentlyContinue }
  $tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())
  $resolvedRoot = [System.IO.Path]::GetFullPath($root)
  if ($resolvedRoot.StartsWith($tempRoot, [System.StringComparison]::OrdinalIgnoreCase) -and (Split-Path -Leaf $resolvedRoot).StartsWith('picode-pin-smoke-')) {
    Remove-Item -LiteralPath $resolvedRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
}
