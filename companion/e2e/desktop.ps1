# Test tool for what web automation cannot reach: dialogs of the browser and of the app.
#   -Press <name>       presses a button, or a menu item, whose name starts with <name>
#   -Picture <file>     saves the window (or, with -Screen, the whole screen) as PNG
#   -IconMenu           opens the menu of the app's icon
#   -HiddenIcons        opens the area with the icons that Windows hides
param(
  [int]$ProcessId,
  [string]$Press,
  [string]$Picture,
  [switch]$Screen,
  [switch]$IconMenu,
  [switch]$HiddenIcons,
  [int]$Seconds = 20
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Native {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string type, string title);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr hwnd, uint message, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);
  delegate bool Each(IntPtr hwnd, IntPtr param);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Each callback, IntPtr param);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr hwnd, StringBuilder text, int max);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr hwnd, StringBuilder text, int max);
  /// Classic buttons inside a window (UI Automation does not list those of the task dialog).
  public static Dictionary<IntPtr, string> Buttons(IntPtr window) {
    var found = new Dictionary<IntPtr, string>();
    EnumChildWindows(window, (h, _) => {
      var type = new StringBuilder(64); var text = new StringBuilder(256);
      GetClassNameW(h, type, 64); GetWindowTextW(h, text, 256);
      if (type.ToString() == "Button" && IsWindowVisible(h)) found[h] = text.ToString().Replace("&", "");
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
'@
$ui = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
$types = [System.Windows.Automation.ControlType]

if ($IconMenu) {
  $window = [Native]::FindWindowW('OpenWorkspaces.Companion.Tray', [NullString]::Value)
  if ($window -eq [IntPtr]::Zero) { 'no icon window'; exit 1 }
  # What Windows sends for a right click on the icon (position, then WM_CONTEXTMENU).
  [void][Native]::PostMessageW($window, 0x8001, [IntPtr]((400 -shl 16) -bor 400), [IntPtr]0x7B)
  Start-Sleep -Milliseconds 700
}

if ($HiddenIcons) {
  $taskbar = $ui::RootElement.FindFirst($scope::Children,
    [System.Windows.Automation.PropertyCondition]::new($ui::ClassNameProperty, 'Shell_TrayWnd'))
  $arrow = $taskbar.FindAll($scope::Descendants, [System.Windows.Automation.Condition]::TrueCondition) |
    Where-Object { $_.Current.Name -match 'Hidden Icons' } | Select-Object -First 1
  if (-not $arrow) { 'no arrow next to the clock'; exit 1 }
  $arrow.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  Start-Sleep -Milliseconds 900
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
    # In front of the browser for the picture: topmost and back, without moving, resizing or activating.
    $handle = [IntPtr]$window.Current.NativeWindowHandle
    foreach ($place in -1, -2) { [void][Native]::SetWindowPos($handle, [IntPtr]$place, 0, 0, 0, 0, 0x13) }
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
    foreach ($button in [Native]::Buttons([IntPtr]$window.Current.NativeWindowHandle).GetEnumerator()) {
      $seen[$button.Value] = $true
      if (-not $button.Value.StartsWith($Press)) { continue }
      [void][Native]::PostMessageW($button.Key, 0xF5, [IntPtr]::Zero, [IntPtr]::Zero)
      Start-Sleep -Milliseconds 500
      "pressed $($button.Value)"
      exit 0
    }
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
