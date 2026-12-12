# Registers the POC helper for the current user (no administrator rights).
# -Browsers limits the registry keys, to find out which key each browser reads.
param([string[]]$Browsers = @('Google\Chrome', 'Microsoft\Edge', 'BraveSoftware\Brave-Browser', 'Chromium'))
$ErrorActionPreference = 'Stop'
$name = 'io.openworkspaces.taskbar_poc'
$folder = Join-Path $PSScriptRoot 'publish\helper'
$exe = Join-Path $folder 'ow-taskbar-poc.exe'
if (-not (Test-Path $exe)) { throw "Publish the helper first: $exe" }
$id = (Get-Content (Join-Path $PSScriptRoot '..\..\extension-key.json') -Raw | ConvertFrom-Json).extensionId
$manifest = Join-Path $folder "$name.json"
[ordered]@{
  name = $name; description = 'OpenWorkspaces taskbar POC'; path = $exe; type = 'stdio'
  allowed_origins = @("chrome-extension://$id/")
} | ConvertTo-Json | Set-Content $manifest -Encoding utf8NoBOM
foreach ($browser in $Browsers) {
  $key = "HKCU:\Software\$browser\NativeMessagingHosts\$name"
  New-Item $key -Force -Value $manifest | Out-Null
  "registered $key"
}
