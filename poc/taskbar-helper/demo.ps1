# Opens the demo: .\demo.ps1 brave | msedge | chrome. Close all its windows to finish.
param([ValidateSet("brave", "msedge", "chrome")][string]$Browser = "brave")
$env:OW_BROWSER = $Browser; $env:OW_HEADLESS = "0"; $env:OW_E2E_PORT = "4666"
Push-Location (Join-Path $PSScriptRoot "..\..")
try { npx playwright test taskbar-poc-demo } finally { Pop-Location }
