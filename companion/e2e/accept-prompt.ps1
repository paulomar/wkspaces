# Test tool: presses "Allow" in the browser's own permission dialog, which web automation cannot reach.
param([Parameter(Mandatory)][int]$BrowserPid, [int]$Seconds = 20)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$ui = [System.Windows.Automation.AutomationElement]
$all = [System.Windows.Automation.TreeScope]
$ofBrowser = [System.Windows.Automation.PropertyCondition]::new($ui::ProcessIdProperty, $BrowserPid)
$button = [System.Windows.Automation.PropertyCondition]::new($ui::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
$seen = @{}
$until = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $until) {
  foreach ($window in $ui::RootElement.FindAll($all::Children, $ofBrowser)) {
    foreach ($b in $window.FindAll($all::Descendants, $button)) {
      $name = $b.Current.Name
      $seen[$name] = $true
      if ($name -eq 'Allow') {
        $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
        'accepted'
        exit 0
      }
    }
  }
  Start-Sleep -Milliseconds 250
}
"no dialog found; buttons: $($seen.Keys -join ' | ')"
exit 1
