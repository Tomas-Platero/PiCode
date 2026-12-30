# Installs the pinned versions in a temporary profile, starts the memory engine and loads the
# product extensions with the real loader (`build/smoke-pins.mjs`). It fails if anything does.
# It also checks what PiCode writes into pi's MCP list with pi's own validator and, when the engine
# moved from the last commit, that a store survives the step in both directions.
# Used by `.github/workflows/pins.yml`; it also runs by hand from the repository root.
$ErrorActionPreference = 'Stop'
$root = Join-Path ([System.IO.Path]::GetTempPath()) ("picode-pin-smoke-" + [guid]::NewGuid().ToString())
$pack = Join-Path $root 'pack'
$runtime = Join-Path $pack 'resources/pi-runtime'
$profile = Join-Path $root 'profile'
New-Item -ItemType Directory -Force $runtime, (Join-Path $profile 'npm') | Out-Null
$engineProcess = $null

# Downloads a pinned engine, checks its sum and returns the path of its program.
function Get-Engine($pin) {
  if ($pin.version -notmatch '^\d+\.\d+\.\d+$' -or $pin.asset -notmatch '^engram_\d+\.\d+\.\d+_windows_amd64\.zip$' -or $pin.sha256 -notmatch '^[a-fA-F0-9]{64}$') { throw 'Invalid engine pin' }
  $archive = Join-Path $root $pin.asset
  Invoke-WebRequest -Uri "https://github.com/Gentleman-Programming/engram/releases/download/v$($pin.version)/$($pin.asset)" -OutFile $archive
  if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $pin.sha256) { throw 'Engine checksum mismatch' }
  $folder = Join-Path $root "engine-$($pin.version)"
  Expand-Archive -LiteralPath $archive -DestinationPath $folder
  $file = Get-ChildItem -LiteralPath $folder -Filter 'engram.exe' -File -Recurse | Select-Object -First 1
  if ($null -eq $file) { throw 'Engine executable missing' }
  return $file.FullName
}

# Saves a memory with one engine, or fails.
function Save-Memory($engine, $title) {
  & $engine save $title 'Kept across engines' --type decision --project picode-smoke | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "The memory engine could not save '$title'" }
}

# Finds a memory by its title with one engine, or fails.
function Assert-Memory($engine, $title) {
  $found = (& $engine search $title --project picode-smoke) -join "`n"
  if ($LASTEXITCODE -ne 0 -or -not $found.Contains($title)) { throw "The memory engine lost '$title'" }
}

try {
  $specs = node build/pin-smoke-specs.mjs | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { throw 'Could not read exact pins' }
  $engine = Get-Content -Raw build/distribution/engram.json | ConvertFrom-Json
  $engineFile = Get-Engine $engine
  $previous = git show HEAD:build/distribution/engram.json | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { throw 'Could not read the previous engine pin' }
  if ($previous.version -ne $engine.version) {
    # The store is shared with other agents on the computer, which may still run the previous engine.
    $env:ENGRAM_DATA_DIR = Join-Path $root 'upgraded-memory'
    $previousFile = Get-Engine $previous
    Save-Memory $previousFile 'Written before the update'
    Assert-Memory $engineFile 'Written before the update'
    Save-Memory $engineFile 'Written after the update'
    Assert-Memory $previousFile 'Written before the update'
    Assert-Memory $previousFile 'Written after the update'
    Write-Output "memory kept between engines $($previous.version) and $($engine.version)"
  }
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  $port = $listener.LocalEndpoint.Port
  $listener.Stop()
  $env:ENGRAM_BIN = $engineFile
  $env:ENGRAM_DATA_DIR = Join-Path $root 'memory'
  $env:ENGRAM_PORT = [string]$port
  $engineProcess = Start-Process -FilePath $engineFile -ArgumentList @('serve', [string]$port) -PassThru -WindowStyle Hidden
  $healthy = $false
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    if ($engineProcess.HasExited) { break }
    try { $health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/health" -TimeoutSec 1; if ($health.service -eq 'engram' -and $health.status -eq 'ok' -and $health.version -eq $engine.version -and $health.instance_id) { $healthy = $true; break } } catch { }
    Start-Sleep -Milliseconds 250
  }
  if (-not $healthy) { throw 'The candidate memory engine did not become healthy' }
  # What the release carries and the app installs: the exact lists, not whatever npm finds today.
  node build/smoke-lists.mjs $runtime (Join-Path $profile 'npm')
  if ($LASTEXITCODE -ne 0) { throw 'Could not write the exact lists' }
  npm ci --prefix $runtime --ignore-scripts --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'Could not install the candidate runtime' }
  node build/checks.mjs check-mcp --pack $pack
  if ($LASTEXITCODE -ne 0) { throw 'The candidate runtime refuses the MCP entries PiCode writes' }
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
