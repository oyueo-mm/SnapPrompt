# Runs the Windows App Certification Kit (the same checks the Store runs first) on an installed-trust
# signed MSIX. CI only. Writes report.xml next to the package and fails if the overall result is FAIL.
param([Parameter(Mandatory)][string]$Msix)
$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'CI only' }
$appcert = "${env:ProgramFiles(x86)}\Windows Kits\10\App Certification Kit\appcert.exe"
if (-not (Test-Path $appcert)) { throw 'App Certification Kit not found on this runner' }
$Msix = (Resolve-Path $Msix).Path   # appcert needs absolute paths
$report = Join-Path (Split-Path $Msix) 'wack-report.xml'
& $appcert reset | Out-Null
& $appcert test -appxpackagepath $Msix -reportoutputpath $report
[xml]$x = Get-Content $report
$overall = $x.REPORT.OVERALL_RESULT
Write-Output "WACK overall: $overall"
$x.REPORT.REQUIREMENTS.REQUIREMENT | ForEach-Object {
  foreach ($t in $_.TEST) {
    $r = $t.SelectSingleNode('RESULT').InnerText
    if ($r -and $r -ne 'PASS') {
      $msgs = ($t.SelectNodes('.//MESSAGE') | ForEach-Object { $_.GetAttribute('TEXT') + $_.InnerText }) -join ' | '
      Write-Output "  [$r] $($t.NAME): $msgs"
    }
  }
}
if ($overall -eq 'FAIL') { throw 'WACK failed' }
