param(
  [string]$Target = "ashink",
  [string]$RemoteDir = "/var/www/ashink"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$Items = @("index.html", "style.css", "app.js", "favicon.svg", "assets", "share")

foreach ($item in $Items) {
  if (!(Test-Path (Join-Path $RepoRoot $item))) {
    throw "Missing site artifact: $item"
  }
}

$Archive = Join-Path $env:TEMP ("ashink-site-" + [guid]::NewGuid().ToString("N") + ".tar.gz")
$RemoteArchive = "/tmp/ashink-site.tar.gz"

Write-Host "Packing & syncing Elaistar static site to ${Target}:${RemoteDir} ..."
Push-Location $RepoRoot
try {
  & tar -czf $Archive @Items
  if ($LASTEXITCODE -ne 0) { throw "tar failed with exit code $LASTEXITCODE" }
  & scp $Archive "${Target}:${RemoteArchive}"
  if ($LASTEXITCODE -ne 0) { throw "scp failed with exit code $LASTEXITCODE" }
  & ssh -o BatchMode=yes $Target "mkdir -p '$RemoteDir' && rm -rf '${RemoteDir:?}/share' '${RemoteDir:?}/assets' && tar -xzf '$RemoteArchive' -C '$RemoteDir' && rm -f '$RemoteArchive' && chmod -R u=rwX,go=rX '$RemoteDir'"
  if ($LASTEXITCODE -ne 0) { throw "remote extract failed with exit code $LASTEXITCODE" }
} finally {
  Pop-Location
  if (Test-Path $Archive) { Remove-Item $Archive -Force }
}
Write-Host "Done."
