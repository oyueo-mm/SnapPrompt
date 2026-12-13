# Microsoft Store Submission API (official REST, https://manage.devcenter.microsoft.com) for SnapPrompt Studio.
# CI only. Credentials come from env (GitHub Secrets): PC_TENANT_ID, PC_CLIENT_ID, PC_CLIENT_SECRET.
#   draft  -Msix <file> [-ReleaseNotes <text>] : new/updated draft submission with this package (+ listing-updates.json). Not committed.
#   commit -Version <x.y.z.w>                 : commit the draft for certification (publishes automatically once certified).
#   status                                    : writes status JSON to -Out (default store-status.json).
param(
  [Parameter(Mandatory)][ValidateSet('draft', 'commit', 'status')][string]$Action,
  [string]$Msix,
  [string]$Version,
  [string]$ReleaseNotes,
  [string]$Out = 'store-status.json'
)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot/../.."
$appId = (Get-Content "$root/desktop/msix/store.json" -Raw | ConvertFrom-Json).storeId
$base = "https://manage.devcenter.microsoft.com/v1.0/my/applications/$appId"
foreach ($n in 'PC_TENANT_ID', 'PC_CLIENT_ID', 'PC_CLIENT_SECRET') {
  if (-not [Environment]::GetEnvironmentVariable($n)) { throw "missing env $n (GitHub Secret PARTNER_CENTER_*)" }
}

for ($i = 1; ; $i++) {
  try {
    $tok = Invoke-RestMethod -Method Post -Uri "https://login.microsoftonline.com/$($env:PC_TENANT_ID)/oauth2/token" -Body @{
      grant_type = 'client_credentials'; client_id = $env:PC_CLIENT_ID; client_secret = $env:PC_CLIENT_SECRET
      resource = 'https://manage.devcenter.microsoft.com'
    }
    break
  } catch { if ($i -ge 3) { throw "token request failed (expired client secret?): $($_.ErrorDetails.Message)" }; Start-Sleep -Seconds 15 }
}
$H = @{ Authorization = "Bearer $($tok.access_token)" }
function Api([string]$Method, [string]$Path, $Body) {
  $p = @{ Method = $Method; Uri = "$base$Path"; Headers = $H; ContentType = 'application/json; charset=utf-8' }
  if ($null -ne $Body) { $p.Body = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 30)) }
  for ($i = 1; ; $i++) {
    try { return Invoke-RestMethod @p }
    catch {
      $code = [int]$_.Exception.Response.StatusCode
      if ($i -ge 4 -or ($code -and $code -lt 500 -and $code -ne 429)) { throw "$Method $Path -> $code $($_.ErrorDetails.Message)" }
      Start-Sleep -Seconds (10 * $i)
    }
  }
}
function Pending { $a = Api GET ''; return @{ app = $a; id = $a.pendingApplicationSubmission.id } }

switch ($Action) {
  'draft' {
    if (-not (Test-Path $Msix)) { throw "msix not found: $Msix" }
    $p = Pending
    if ($p.id) {
      $st = (Api GET "/submissions/$($p.id)/status").status
      if ($st -ne 'PendingCommit') { throw "a submission is already in progress ($($p.id): $st). Wait for it (store-status workflow) or cancel it in Partner Center." }
      $sub = Api GET "/submissions/$($p.id)"
    } else {
      $sub = Api POST '/submissions'   # clones the last published submission (listings, pricing, age rating)
    }
    $name = Split-Path $Msix -Leaf
    foreach ($pk in @($sub.applicationPackages)) { if ($pk.fileStatus -ne 'PendingDelete') { $pk.fileStatus = 'PendingDelete' } }
    $sub.applicationPackages = @($sub.applicationPackages) + [pscustomobject]@{
      fileName = $name; fileStatus = 'PendingUpload'; minimumDirectXVersion = 'None'; minimumSystemRam = 'None'
    }
    # Final approval is the GitHub environment gate before "commit"; after certification it goes live without another click.
    $sub.targetPublishMode = 'Immediate'
    $upd = "$root/desktop/store/listing-updates.json"
    $edits = @{}   # keys lower-cased to match the API's locale keys (ko-kr, en-us)
    if (Test-Path $upd) { (Get-Content $upd -Raw | ConvertFrom-Json -AsHashtable).GetEnumerator() | ForEach-Object { $edits[$_.Key.ToLower()] = $_.Value } }
    foreach ($lang in $sub.listings.PSObject.Properties.Name) {
      $bl = $sub.listings.$lang.baseListing
      $e = $edits[$lang.ToLower()]; if (-not $e) { $e = $edits[$lang.Split('-')[0].ToLower()] }
      foreach ($k in 'description', 'shortDescription', 'features', 'keywords', 'title') {
        if ($e -and $e.ContainsKey($k)) { $bl | Add-Member -NotePropertyName $k -NotePropertyValue $e[$k] -Force }
      }
      if ($ReleaseNotes) { $bl | Add-Member -NotePropertyName releaseNotes -NotePropertyValue $ReleaseNotes -Force }
    }
    $sub = Api PUT "/submissions/$($sub.id)" $sub
    $zip = Join-Path ([IO.Path]::GetTempPath()) "store-$($sub.id).zip"
    Compress-Archive -Path $Msix -DestinationPath $zip -Force
    Invoke-RestMethod -Method Put -Uri $sub.fileUploadUrl -InFile $zip -Headers @{ 'x-ms-blob-type' = 'BlockBlob' } | Out-Null
    "draft submission $($sub.id) ready: package $name, publish mode Immediate (after commit)"
    if ($env:GITHUB_OUTPUT) { "submission_id=$($sub.id)" | Add-Content $env:GITHUB_OUTPUT }
  }
  'commit' {
    $p = Pending
    if (-not $p.id) { throw 'no draft submission to commit' }
    $sub = Api GET "/submissions/$($p.id)"
    $want = @($sub.applicationPackages | Where-Object { $_.fileStatus -ne 'PendingDelete' -and $_.fileName -like "*_$($Version)_*" })
    if (-not $want) { throw "draft $($p.id) has no package for version $Version; refusing to commit" }
    if ($sub.status -ne 'PendingCommit') { throw "draft $($p.id) is $($sub.status), not PendingCommit" }
    Api POST "/submissions/$($p.id)/commit" | Out-Null
    "committed $($p.id) for certification"
  }
  'status' {
    $p = Pending
    $r = [ordered]@{ appId = $appId; checkedAt = (Get-Date).ToUniversalTime().ToString('o') }
    $r.lastPublished = $p.app.lastPublishedApplicationSubmission.id
    if ($p.id) {
      $s = Api GET "/submissions/$($p.id)/status"
      $sub = Api GET "/submissions/$($p.id)"
      $r.submissionId = $p.id; $r.status = $s.status
      $r.packages = @($sub.applicationPackages | Where-Object { $_.fileStatus -ne 'PendingDelete' } | ForEach-Object { $_.fileName })
      $r.errors = @($s.statusDetails.errors | Where-Object { $_ }); $r.warnings = @($s.statusDetails.warnings | Where-Object { $_ })
      $r.reports = @($s.statusDetails.certificationReports | Where-Object { $_ })
    } elseif ($r.lastPublished) {
      $r.submissionId = $r.lastPublished; $r.status = 'Published'
      $sub = Api GET "/submissions/$($r.lastPublished)"
      $r.packages = @($sub.applicationPackages | ForEach-Object { $_.fileName })
    } else { $r.status = 'None' }
    $r | ConvertTo-Json -Depth 10 | Set-Content $Out -Encoding utf8
    Get-Content $Out
  }
}
