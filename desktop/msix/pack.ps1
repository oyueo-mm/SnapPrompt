# Builds an MSIX from the Tauri release exe using MakeAppx from the Windows SDK (preinstalled on
# GitHub windows runners). Output is UNSIGNED: the Microsoft Store signs it on submission.
# -DevSign adds a throwaway self-signed signature for install tests on a disposable CI runner only.
param(
  [string]$Exe = "$PSScriptRoot\..\src-tauri\target\release\snapprompt-desktop.exe",
  [string]$OutDir = "$PSScriptRoot\..\src-tauri\target\msix",
  [string]$StoreConfig = "$PSScriptRoot\store.json",
  [switch]$DevSign
)
$ErrorActionPreference = 'Stop'

function Find-SdkTool([string]$name) {
  $tool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\$name" -ErrorAction SilentlyContinue |
    Sort-Object { [version]$_.Directory.Parent.Name } -Descending | Select-Object -First 1
  if (-not $tool) { throw "$name not found (Windows 10/11 SDK required)" }
  $tool.FullName
}

if (-not (Test-Path $Exe)) { throw "exe not found: $Exe (run the Tauri build first)" }
$store = Get-Content $StoreConfig -Raw | ConvertFrom-Json
$Publisher = $store.publisher
$conf = Get-Content "$PSScriptRoot\..\src-tauri\tauri.conf.json" -Raw | ConvertFrom-Json
$v = [version]$conf.version
$version = "$($v.Major).$($v.Minor).$([math]::Max($v.Build,0)).0"   # Store requires revision 0

$layout = Join-Path $OutDir 'layout'
Remove-Item $layout -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path "$layout\Assets" | Out-Null
$exeName = Split-Path $Exe -Leaf
Copy-Item "$PSScriptRoot\Assets\*.png" "$layout\Assets\"
(Get-Content "$PSScriptRoot\AppxManifest.xml" -Raw -Encoding UTF8).
  Replace('__DISPLAY_NAME__', [Security.SecurityElement]::Escape($store.displayName)).
  Replace('__IDENTITY_NAME__', $store.identityName).
  Replace('__PUBLISHER__', [Security.SecurityElement]::Escape($Publisher)).
  Replace('__PUBLISHER_DISPLAY_NAME__', [Security.SecurityElement]::Escape($store.publisherDisplayName)).
  Replace('__VERSION__', $version).
  Replace('__EXECUTABLE__', $exeName) | Set-Content "$layout\AppxManifest.xml" -Encoding UTF8

# Index the icon variants (scale-*, targetsize-*, unplated) so Windows picks the right one. Runs before
# the exe is copied so that only the icons are indexed.
$makepri = Find-SdkTool 'makepri.exe'
& $makepri new /o /pr $layout /cf "$PSScriptRoot\priconfig.xml" /mn "$layout\AppxManifest.xml" /of "$layout\resources.pri" | Out-Host
if ($LASTEXITCODE -ne 0) { throw "makepri failed ($LASTEXITCODE)" }
$dump = Join-Path $OutDir 'resources.pri.xml'
& $makepri dump /o /if "$layout\resources.pri" /of $dump | Out-Null
if (-not (Select-String -Path $dump -Pattern 'targetsize-32_altform-unplated' -Quiet)) { throw 'resources.pri has no unplated taskbar icons' }
Copy-Item $Exe "$layout\$exeName"

$msix = Join-Path $OutDir "SnapPromptStudio_${version}_x64.msix"
& (Find-SdkTool 'makeappx.exe') pack /o /h SHA256 /d $layout /p $msix
if ($LASTEXITCODE -ne 0) { throw "makeappx failed ($LASTEXITCODE)" }

if ($DevSign) {
  if (-not $env:CI) { throw '-DevSign is for disposable CI runners only' }
  $pw = [guid]::NewGuid().ToString()
  $cert = New-SelfSignedCertificate -Type Custom -Subject $Publisher -KeyUsage DigitalSignature `
    -CertStoreLocation Cert:\CurrentUser\My -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
  $pfx = Join-Path $OutDir 'ci-throwaway.pfx'
  Export-PfxCertificate -Cert $cert -FilePath $pfx -Password (ConvertTo-SecureString $pw -AsPlainText -Force) | Out-Null
  Export-Certificate -Cert $cert -FilePath (Join-Path $OutDir 'ci-throwaway.cer') | Out-Null
  & (Find-SdkTool 'signtool.exe') sign /fd SHA256 /f $pfx /p $pw $msix
  if ($LASTEXITCODE -ne 0) { throw "signtool failed ($LASTEXITCODE)" }
  Remove-Item $pfx
}

$hash = (Get-FileHash $msix -Algorithm SHA256).Hash.ToLower()
"$hash  $(Split-Path $msix -Leaf)" | Set-Content "$msix.sha256" -Encoding ascii
Write-Output $msix
