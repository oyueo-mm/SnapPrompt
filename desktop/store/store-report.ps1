# Reads store-api.ps1 status JSON, checks the public Store catalog, and keeps one "store-alert" issue up to date.
# CI only (needs GH_TOKEN with issues: write).
param([Parameter(Mandatory)][string]$Status, [switch]$NoIssues)
$ErrorActionPreference = 'Stop'
$s = Get-Content $Status -Raw | ConvertFrom-Json
$version = ($s.packages | ForEach-Object { if ($_ -match '_(\d+\.\d+\.\d+\.\d+)_') { $Matches[1] } } | Select-Object -First 1)
$pc = "https://partner.microsoft.com/dashboard/products/$($s.appId)/submissions/$($s.submissionId)"
$run = "$env:GITHUB_SERVER_URL/$env:GITHUB_REPOSITORY/actions/runs/$env:GITHUB_RUN_ID"

$failed = 'CommitFailed', 'PreProcessingFailed', 'CertificationFailed', 'ReleaseFailed', 'PublishFailed'
$live = $null
if ($s.status -eq 'Published' -and $version) {
  try {
    $c = Invoke-RestMethod "https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=$($s.appId)&market=KR&languages=ko-kr"
    $names = @($c.Products.DisplaySkuAvailabilities.Sku.Properties.Packages.PackageFullName)
    $live = [bool]($names | Where-Object { $_ -like "*_$($version)_*" })
  } catch { $live = $null }
}

$sum = @("### Microsoft Store: $($s.status)", "", "- 제출: [$($s.submissionId)]($pc)", "- 패키지 버전: $version")
if ($null -ne $live) { $sum += "- 스토어 카탈로그 반영: $(if ($live) { '확인' } else { '아직 아님(반영까지 수 시간 걸릴 수 있음)' })" }
foreach ($e in $s.errors) { $sum += "- 오류 ``$($e.code)``: $($e.details)" }
foreach ($w in $s.warnings) { $sum += "- 경고 ``$($w.code)``: $($w.details)" }
foreach ($r in $s.reports) { $sum += "- 인증 보고서($($r.date)): $($r.reportUrl)" }
if ($env:GITHUB_STEP_SUMMARY) { $sum -join "`n" | Add-Content $env:GITHUB_STEP_SUMMARY }
$sum -join "`n"

$need = $null
if ($s.status -in $failed) { $need = "심사/처리 실패. 원인(오류·인증 보고서)을 확인해 수정 후 desktop-v 태그로 재제출." }
elseif ($s.status -eq 'PendingPublication') { $need = "인증 통과, 수동 게시 대기. Partner Center에서 '지금 게시' 필요." }

if ($NoIssues) { "live=$live need=$need"; return }
gh label create store-alert --color B60205 --force 2>$null | Out-Null
$open = gh issue list --label store-alert --state open --json number --jq '.[0].number'
$marker = "<!-- store:$($s.submissionId):$($s.status) -->"
if ($need) {
  $body = (@($marker, "**$need**", "") + $sum + @("", "실행: $run")) -join "`n"
  if ($open) {
    $seen = gh issue view $open --json body,comments --jq '[.body] + [.comments[].body] | join("\n")'
    if ((@($seen) -join "`n") -notlike "*$marker*") { $body | gh issue comment $open --body-file - }
  } else { $body | gh issue create --label store-alert --title "Microsoft Store 알림" --body-file - }
} elseif ($open -and $s.status -eq 'Published' -and $live) {
  gh issue close $open --comment "$version 게시와 스토어 카탈로그 반영을 확인해 닫습니다. $run"
}
