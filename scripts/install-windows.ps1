$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
  node scripts/setup.mjs --skills --desktop
  if ($LASTEXITCODE -ne 0) { throw 'Local setup failed' }
  node scripts/open.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Dashboard did not start' }
} finally {
  Pop-Location
}
