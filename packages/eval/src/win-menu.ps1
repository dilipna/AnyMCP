# Finds (and optionally invokes) an item in a Chrome menu that is open on screen, through Windows UI Automation: the
# accessibility interface screen readers use. Used by instant-menu.ts to choose AnyMCP's item in the page's real
# right-click menu. Prints one JSON object.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File win-menu.ps1 -ProcessId <browser pid> -Name "<exact item text>" [-Invoke] [-TimeoutMs 5000]
#   powershell ... -File win-menu.ps1 -ProcessId <browser pid> -List   (names of the menu items that Chrome shows)
param([Parameter(Mandatory = $true)][int]$ProcessId, [string]$Name = "", [switch]$Invoke, [switch]$List, [int]$TimeoutMs = 5000)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
$menuItem = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuItem)

function Get-ChromeMenuItems {
  # only the windows of the one Chrome under test (-ProcessId: its browser process): the person's own Chrome and other
  # apps built on Chromium (VS Code, Electron apps) use the same window class
  $found = @()
  foreach ($w in $AE::RootElement.FindAll($scope::Children, [System.Windows.Automation.Condition]::TrueCondition)) {
    try { $cls = $w.Current.ClassName; $procId = $w.Current.ProcessId } catch { continue }
    if ($cls -notlike "Chrome_WidgetWin_*" -or $procId -ne $ProcessId) { continue }
    foreach ($i in $w.FindAll($scope::Descendants, $menuItem)) { $found += $i }
  }
  return $found
}

$deadline = (Get-Date).AddMilliseconds($TimeoutMs)
do {
  $items = @(Get-ChromeMenuItems)
  $names = @($items | ForEach-Object { $_.Current.Name })
  $target = $items | Where-Object { $_.Current.Name -eq $Name } | Select-Object -First 1
  if ($List -and $items.Count -gt 0) { break }
  if ($target) { break }
  Start-Sleep -Milliseconds 200
} while ((Get-Date) -lt $deadline)

$result = [ordered]@{ found = [bool]$target; names = $names; invoked = $false; via = $null; patterns = @() }
if ($target) {
  $result.patterns = @($target.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName })
  if ($Invoke) {
    $p = $null
    if ($target.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) {
      $p.Invoke(); $result.invoked = $true; $result.via = "InvokePattern"
    }
  }
}
$result | ConvertTo-Json -Compress
