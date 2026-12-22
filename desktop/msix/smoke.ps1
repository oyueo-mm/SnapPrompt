# CI-only smoke test on a disposable runner: trust the throwaway cert, install the MSIX, launch it,
# then check the process stays up from the package location and owns the global hotkey.
param([Parameter(Mandatory)][string]$Msix, [string]$ShotDir = (Join-Path (Split-Path $Msix) 'shots'))
$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'smoke.ps1 changes machine trust; run it only on a disposable CI runner' }

$dir = Split-Path $Msix
Import-Certificate -FilePath (Join-Path $dir 'ci-throwaway.cer') -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
Add-AppxPackage -Path $Msix
$pkg = Get-AppxPackage | Where-Object { $_.InstallLocation -and (Test-Path (Join-Path $_.InstallLocation 'AppxManifest.xml')) -and
  ((Get-Content (Join-Path $_.InstallLocation 'AppxManifest.xml') -Raw) -match 'Application Id="SnapPrompt"') } | Select-Object -First 1
if (-not $pkg) { throw 'package not installed' }
Write-Output "installed: $($pkg.PackageFullName)"

Start-Process "shell:AppsFolder\$($pkg.PackageFamilyName)!SnapPrompt"
Start-Sleep -Seconds 12
$proc = Get-Process -Name 'snapprompt-desktop' -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $proc) { throw 'app process not running 12s after launch' }
if (-not $proc.Path.StartsWith($pkg.InstallLocation, [StringComparison]::OrdinalIgnoreCase)) { throw "unexpected path $($proc.Path)" }
Write-Output "running from package: $($proc.Path)"

# The default shortcuts should already be registered by the app: registering again must fail with 1409.
Add-Type -Namespace W -Name Hk -MemberDefinition @'
[DllImport("user32.dll", SetLastError = true)] public static extern bool RegisterHotKey(System.IntPtr h, int id, uint mods, uint vk);
[DllImport("user32.dll")] public static extern bool UnregisterHotKey(System.IntPtr h, int id);
'@
foreach ($vk in 0x31, 0x32, 0x33) {   # Ctrl+Shift+1 open editor, +2 area capture, +3 full screen
  $ok = [W.Hk]::RegisterHotKey([IntPtr]::Zero, 0x5350, 0x0002 -bor 0x0004 -bor 0x4000, $vk)  # CTRL|SHIFT|NOREPEAT
  $err = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
  if ($ok) { [W.Hk]::UnregisterHotKey([IntPtr]::Zero, 0x5350) | Out-Null; throw "global hotkey Ctrl+Shift+$([char]$vk) not held by the packaged app" }
  if ($err -ne 1409) { throw "unexpected RegisterHotKey error $err" }
  Write-Output "global hotkey Ctrl+Shift+$([char]$vk) held by packaged app"
}

# Visual + functional checks. Screenshots go to $ShotDir for a human/Claude to look at.
New-Item -ItemType Directory -Force -Path $ShotDir | Out-Null
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
function Shot([string]$name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $bmp.Save((Join-Path $ShotDir "$name.png"))
  $th = New-Object System.Drawing.Bitmap $bmp, 800, ([int]($b.Height * 800 / $b.Width))
  $ms = New-Object IO.MemoryStream; $th.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  Write-Output "SHOT-B64 $name $([Convert]::ToBase64String($ms.ToArray()))"
  $th.Dispose(); $g.Dispose(); $bmp.Dispose()
}
Add-Type -Namespace W -Name Kb -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);'
function Chord([byte[]]$keys) {
  foreach ($k in $keys) { [W.Kb]::keybd_event($k, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40 }
  [array]::Reverse($keys); foreach ($k in $keys) { [W.Kb]::keybd_event($k, 0, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40 }
}
Shot '1-launched'
# Ctrl+Shift+1 must bring the editor to the front while another app has focus.
Add-Type -Namespace W -Name Fg -MemberDefinition @'
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint pid);
'@
function FgPid { $p = 0; [W.Fg]::GetWindowThreadProcessId([W.Fg]::GetForegroundWindow(), [ref]$p) | Out-Null; $p }
$np = Start-Process notepad.exe -PassThru
Start-Sleep -Seconds 3
$before = FgPid
Chord @(0x11, 0x10, 0x31)           # Ctrl+Shift+1 → open editor
Start-Sleep -Seconds 2
$after = FgPid
Shot '1b-after-open-hotkey'
Get-Process -Id $np.Id -ErrorAction SilentlyContinue | Stop-Process -Force
if ($before -eq $proc.Id) { Write-Output "::warning::app already in front before Ctrl+Shift+1 (notepad did not take focus)" }
if ($after -ne $proc.Id) { throw "Ctrl+Shift+1 did not bring SnapPrompt to the front (foreground pid $after, app $($proc.Id), before $before)" }
Write-Output "Ctrl+Shift+1 brought SnapPrompt to the front (from pid $before)"
Chord @(0x11, 0x10, 0x32)           # Ctrl+Shift+2 → capture → editor with crop tool
Start-Sleep -Seconds 4
Shot '2-after-hotkey'
Chord @(0x0D)                       # Enter → apply crop
Start-Sleep -Seconds 1
Set-Clipboard -Value 'before'
Chord @(0x11, 0x0D)                 # Ctrl+Enter → copy all
Start-Sleep -Seconds 3
Shot '3-after-copy'
# Windows PowerShell (STA) can read image formats; pwsh's Get-Clipboard is text-only.
$clip = powershell.exe -NoProfile -STA -Command 'Add-Type -AssemblyName System.Windows.Forms; $i=[Windows.Forms.Clipboard]::GetImage(); $t=[Windows.Forms.Clipboard]::GetText(); if ($i) { "image $($i.Width)x$($i.Height)" }; if ($t) { "text " + $t.Substring(0,[math]::Min(60,$t.Length)).Replace("`n"," ") }'
if ($clip -and -not ($clip -join ' ').Contains('text before')) { $clip | ForEach-Object { Write-Output "clipboard: $_" } }
else { Write-Output "::warning::clipboard unchanged after Ctrl+Enter: $clip (see screenshots)" }

# Tray: the notification area is UI Automation-visible; look for our tooltip text.
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
function Find-Tray { [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond) |
  Where-Object { $_.Current.Name -like '*Ctrl+Shift+2*' } | Select-Object -First 1 }   # tray tooltip, not the taskbar button
$tray = Find-Tray
if (-not $tray) {   # Windows 11 may hide new icons in the overflow flyout: open it and look again
  $chev = [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond) |
    Where-Object { $_.Current.AutomationId -eq 'SystemTrayIcon' -or $_.Current.Name -match 'hidden icons|숨겨진 아이콘' } | Select-Object -First 1
  if ($chev) { ($chev.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)).Invoke(); Start-Sleep -Seconds 2; Shot '4-tray-overflow'; $tray = Find-Tray; Chord @(0x1B) }
}
if ($tray) { Write-Output "tray icon found: $($tray.Current.Name)" } else { Write-Output '::warning::tray icon not found via UI Automation (may be in overflow; see screenshots)' }

Stop-Process -Id $proc.Id
Remove-AppxPackage -Package $pkg.PackageFullName
