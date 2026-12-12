# Builds an MSIX from the Tauri release exe using MakeAppx from the Windows SDK (preinstalled on
# GitHub windows runners). Output is UNSIGNED: the Microsoft Store signs it on submission.
# -DevSign adds a throwaway self-signed signature for install tests on a disposable CI runner only.
param(
  [string]$Exe = "$PSScriptRoot\..\src-tauri\target\release\snapprompt-desktop.exe",
  [string]$OutDir = "$PSScriptRoot\..\src-tauri\target\msix",
  [string]$IdentityName = $(if ($env:MSIX_IDENTITY_NAME) { $env:MSIX_IDENTITY_NAME } else { 'SnapPrompt.Dev' }),
  [string]$Publisher = $(if ($env:MSIX_PUBLISHER) { $env:MSIX_PUBLISHER } else { 'CN=SnapPrompt Dev' }),
  [string]$PublisherDisplayName = $(if ($env:MSIX_PUBLISHER_DISPLAY_NAME) { $env:MSIX_PUBLISHER_DISPLAY_NAME } else { 'oyueo-mm' }),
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
$conf = Get-Content "$PSScriptRoot\..\src-tauri\tauri.conf.json" -Raw | ConvertFrom-Json
$v = [version]$conf.version
$version = "$($v.Major).$($v.Minor).$([math]::Max($v.Build,0)).0"   # Store requires revision 0

$layout = Join-Path $OutDir 'layout'
Remove-Item $layout -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path "$layout\Assets" | Out-Null
$exeName = Split-Path $Exe -Leaf
Copy-Item $Exe "$layout\$exeName"
Copy-Item "$PSScriptRoot\Assets\*.png" "$layout\Assets\"
(Get-Content "$PSScriptRoot\AppxManifest.xml" -Raw -Encoding UTF8).
  Replace('__IDENTITY_NAME__', $IdentityName).
  Replace('__PUBLISHER__', [Security.SecurityElement]::Escape($Publisher)).
  Replace('__PUBLISHER_DISPLAY_NAME__', [Security.SecurityElement]::Escape($PublisherDisplayName)).
  Replace('__VERSION__', $version).
  Replace('__EXECUTABLE__', $exeName) | Set-Content "$layout\AppxManifest.xml" -Encoding UTF8

$msix = Join-Path $OutDir "SnapPrompt_${version}_x64.msix"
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
