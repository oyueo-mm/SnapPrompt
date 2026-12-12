# CI-only smoke test on a disposable runner: trust the throwaway cert, install the MSIX, launch it,
# then check the process stays up from the package location and owns the global hotkey.
param([Parameter(Mandatory)][string]$Msix)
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

# Ctrl+Shift+2 should already be registered by the app: registering it again must fail with 1409.
Add-Type -Namespace W -Name Hk -MemberDefinition @'
[DllImport("user32.dll", SetLastError = true)] public static extern bool RegisterHotKey(System.IntPtr h, int id, uint mods, uint vk);
[DllImport("user32.dll")] public static extern bool UnregisterHotKey(System.IntPtr h, int id);
'@
$ok = [W.Hk]::RegisterHotKey([IntPtr]::Zero, 0x5350, 0x0002 -bor 0x0004 -bor 0x4000, 0x32)  # CTRL|SHIFT|NOREPEAT, '2'
$err = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
if ($ok) { [W.Hk]::UnregisterHotKey([IntPtr]::Zero, 0x5350) | Out-Null; throw 'global hotkey not held by the packaged app' }
if ($err -ne 1409) { throw "unexpected RegisterHotKey error $err" }
Write-Output 'global hotkey Ctrl+Shift+2 held by packaged app'

Stop-Process -Id $proc.Id
Remove-AppxPackage -Package $pkg.PackageFullName
