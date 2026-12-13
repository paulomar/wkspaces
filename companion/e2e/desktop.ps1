# Test tool for what web automation cannot reach: dialogs of the browser and of the app.
#   -Press <name>       presses a button, or a menu item, whose name starts with <name>
#   -Picture <file>     saves the window (or, with -Screen, the whole screen) as PNG
#   -IconMenu           opens the menu of the app's icon
param(
  [int]$ProcessId,
  [string]$Press,
  [string]$Picture,
  [switch]$Screen,
  [switch]$IconMenu,
  [int]$Seconds = 20
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Native {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string type, string title);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr hwnd, uint message, IntPtr w, IntPtr l);
}
'@
$ui = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
$types = [System.Windows.Automation.ControlType]

if ($IconMenu) {
  $window = [Native]::FindWindowW('OpenWorkspaces.Companion.Tray', $null)
  if ($window -eq [IntPtr]::Zero) { 'no icon window'; exit 1 }
  # What Windows sends for a right click on the icon (position, then WM_CONTEXTMENU).
  [void][Native]::PostMessageW($window, 0x8001, [IntPtr]((400 -shl 16) -bor 400), [IntPtr]0x7B)
  Start-Sleep -Milliseconds 700
}

function Get-Windows {
  if ($ProcessId) {
    $own = [System.Windows.Automation.PropertyCondition]::new($ui::ProcessIdProperty, $ProcessId)
    return $ui::RootElement.FindAll($scope::Children, $own)
  }
  return $ui::RootElement.FindAll($scope::Children, [System.Windows.Automation.Condition]::TrueCondition) |
    Where-Object { $_.Current.Name -eq 'OpenWorkspaces Companion' -or $_.Current.ClassName -eq '#32768' }
}

$until = (Get-Date).AddSeconds($Seconds)
if ($Picture) {
  $area = [System.Windows.Forms.SystemInformation]::VirtualScreen
  if (-not $Screen) {
    do {
      $window = Get-Windows | Where-Object { -not $_.Current.BoundingRectangle.IsEmpty } | Select-Object -First 1
      if ($window) { break }
      Start-Sleep -Milliseconds 250
    } while ((Get-Date) -lt $until)
    if (-not $window) { 'no window'; exit 1 }
    Start-Sleep -Milliseconds 400
    $r = $window.Current.BoundingRectangle
    $area = [System.Drawing.Rectangle]::new([int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height)
  }
  $image = [System.Drawing.Bitmap]::new($area.Width, $area.Height)
  [System.Drawing.Graphics]::FromImage($image).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
  [void](New-Item -ItemType Directory -Force (Split-Path $Picture))
  $image.Save($Picture)
}

if (-not $Press) { exit 0 }
$seen = @{}
while ((Get-Date) -lt $until) {
  foreach ($window in Get-Windows) {
    foreach ($e in $window.FindAll($scope::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) {
      if ($e.Current.ControlType -notin $types::Button, $types::MenuItem) { continue }
      $seen[$e.Current.Name] = $true
      if (-not $e.Current.Name.StartsWith($Press)) { continue }
      # Browsers ignore clicks right after a dialog opens.
      Start-Sleep -Milliseconds 1500
      try {
        $pattern = $null
        if ($e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) { $pattern.Invoke() }
        else { $e.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand() }
        "pressed $($e.Current.Name)"
        exit 0
      } catch { "retrying: $($_.Exception.InnerException.Message)" }
    }
  }
  Start-Sleep -Milliseconds 250
}
"'$Press' not found; seen: $($seen.Keys -join ' | ')"
exit 1
