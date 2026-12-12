# Removes only the keys created by register.ps1. Other programs' hosts are left in place.
$name = 'io.openworkspaces.taskbar_poc'
foreach ($browser in 'Google\Chrome', 'Microsoft\Edge', 'BraveSoftware\Brave-Browser', 'Chromium') {
  $key = "HKCU:\Software\$browser\NativeMessagingHosts\$name"
  if (Test-Path $key) { Remove-Item $key -Confirm:$false; "removed $key" }
}
