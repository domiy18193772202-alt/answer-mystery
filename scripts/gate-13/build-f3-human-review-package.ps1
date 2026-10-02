[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$expectedRoot = 'D:/Projects2/answer-mystery-worktrees/gate13-web-first-real-channel'
$actualRoot = (git rev-parse --show-toplevel).Trim().Replace('\', '/')
if ($actualRoot -ne $expectedRoot) { throw "Wrong worktree: $actualRoot" }

$reviewRoot = Join-Path $actualRoot 'review/GATE13_F3_WEB_FREE_LAUNCH'
$evidenceRoot = Join-Path $reviewRoot 'evidence'
$screenshotRoot = Join-Path $reviewRoot 'screenshots'
$zipPath = Join-Path $actualRoot 'review/GATE13_F3_HUMAN_REREVIEW.zip'

foreach ($document in @(
  'GATE13_WEB_EXTERNAL_ACTIVATION_CHECKLIST.md',
  'GATE13_COMMERCIAL_ASSET_MATRIX.md'
)) {
  $source = Join-Path $actualRoot $document
  if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
    throw "Required review document is missing: $document"
  }
  Copy-Item -LiteralPath $source -Destination (Join-Path $reviewRoot $document) -Force
}

$screenshotsIndexSource = Join-Path $evidenceRoot 'screenshots-index.json'
$screenshotsIndexReview = Join-Path $reviewRoot 'screenshots-index.json'
if (-not (Test-Path -LiteralPath $screenshotsIndexSource -PathType Leaf)) {
  throw 'Required screenshot index is missing'
}
Copy-Item -LiteralPath $screenshotsIndexSource -Destination $screenshotsIndexReview -Force

$packageFiles = @(
  @{ Source = Join-Path $reviewRoot '00_START_HERE.md'; Entry = '00_START_HERE.md' },
  @{ Source = Join-Path $reviewRoot 'FINAL_EXECUTION_RECEIPT.md'; Entry = 'FINAL_EXECUTION_RECEIPT.md' },
  @{ Source = Join-Path $reviewRoot 'ANALYTICS_DICTIONARY.md'; Entry = 'ANALYTICS_DICTIONARY.md' },
  @{ Source = Join-Path $reviewRoot 'GATE13_WEB_EXTERNAL_ACTIVATION_CHECKLIST.md'; Entry = 'GATE13_WEB_EXTERNAL_ACTIVATION_CHECKLIST.md' },
  @{ Source = Join-Path $reviewRoot 'GATE13_COMMERCIAL_ASSET_MATRIX.md'; Entry = 'GATE13_COMMERCIAL_ASSET_MATRIX.md' },
  @{ Source = $screenshotsIndexReview; Entry = 'screenshots-index.json' },
  @{ Source = Join-Path $evidenceRoot 'browser-journey.json'; Entry = 'evidence/browser-journey.json' },
  @{ Source = Join-Path $evidenceRoot 'mobile-widths.json'; Entry = 'evidence/mobile-widths.json' },
  @{ Source = Join-Path $evidenceRoot 'negative-cases.json'; Entry = 'evidence/negative-cases.json' },
  @{ Source = Join-Path $evidenceRoot 'accessibility-basics.json'; Entry = 'evidence/accessibility-basics.json' },
  @{ Source = Join-Path $evidenceRoot 'analytics-funnel.json'; Entry = 'evidence/analytics-funnel.json' },
  @{ Source = Join-Path $evidenceRoot 'production-package-receipt.json'; Entry = 'evidence/production-package-receipt.json' },
  @{ Source = Join-Path $evidenceRoot 'production-package-manifest.json'; Entry = 'evidence/production-package-manifest.json' }
)

$screenshots = Get-ChildItem -LiteralPath $screenshotRoot -File -Filter '*.png' | Sort-Object Name
if ($screenshots.Count -lt 2) { throw 'Human review screenshots are missing' }
$packageFiles += $screenshots | ForEach-Object {
  @{ Source = $_.FullName; Entry = 'screenshots/' + $_.Name }
}

$missing = @($packageFiles | Where-Object { -not (Test-Path -LiteralPath $_.Source -PathType Leaf) })
if ($missing.Count -gt 0) {
  throw ('Required review package files are missing: ' + (($missing | ForEach-Object { $_.Entry }) -join ', '))
}

$duplicateEntries = @(
  $packageFiles |
    Group-Object Entry |
    Where-Object Count -gt 1 |
    ForEach-Object Name
)
if ($duplicateEntries.Count -gt 0) {
  throw ('Duplicate review package entries: ' + ($duplicateEntries -join ', '))
}

$resolvedReviewRoot = (Resolve-Path -LiteralPath $reviewRoot).Path.Replace('\', '/')
$resolvedZipParent = (Resolve-Path -LiteralPath (Split-Path -Parent $zipPath)).Path.Replace('\', '/')
if (-not $resolvedReviewRoot.StartsWith($actualRoot, [StringComparison]::OrdinalIgnoreCase) -or
    -not $resolvedZipParent.StartsWith($actualRoot, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Unsafe review package paths'
}

if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::Open($zipPath, [IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($file in $packageFiles) {
    $entry = $archive.CreateEntry($file.Entry, [IO.Compression.CompressionLevel]::Optimal)
    $entry.LastWriteTime = [DateTimeOffset]::new(2026, 9, 22, 0, 0, 0, [TimeSpan]::Zero)
    $sourceStream = [IO.File]::OpenRead($file.Source)
    try {
      $entryStream = $entry.Open()
      try { $sourceStream.CopyTo($entryStream) }
      finally { $entryStream.Dispose() }
    }
    finally { $sourceStream.Dispose() }
  }
}
finally { $archive.Dispose() }

$inspection = [IO.Compression.ZipFile]::OpenRead($zipPath)
try {
  $entryNames = @($inspection.Entries | ForEach-Object FullName)
}
finally { $inspection.Dispose() }

$forbiddenHits = @(
  $entryNames | Where-Object {
    $_ -match '(^|/)generated/web-production-candidate(/|$)' -or
    $_ -match '(^|/)(node_modules|\.next)(/|$)' -or
    $_ -match '\.(dump|backup)$'
  }
)
if ($forbiddenHits.Count -gt 0) {
  throw ('Forbidden review package content: ' + ($forbiddenHits -join ', '))
}

$requiredEntries = @(
  '00_START_HERE.md',
  'FINAL_EXECUTION_RECEIPT.md',
  'screenshots-index.json',
  'ANALYTICS_DICTIONARY.md',
  'evidence/browser-journey.json',
  'evidence/mobile-widths.json',
  'evidence/negative-cases.json',
  'evidence/accessibility-basics.json',
  'evidence/production-package-receipt.json',
  'evidence/production-package-manifest.json',
  'GATE13_WEB_EXTERNAL_ACTIVATION_CHECKLIST.md',
  'GATE13_COMMERCIAL_ASSET_MATRIX.md'
)
$missingEntries = @($requiredEntries | Where-Object { $_ -notin $entryNames })
if ($missingEntries.Count -gt 0) {
  throw ('Review package is incomplete: ' + ($missingEntries -join ', '))
}

$zip = Get-Item -LiteralPath $zipPath
[ordered]@{
  status = 'PASS'
  package = $zip.FullName
  fileCount = $entryNames.Count
  bytes = $zip.Length
  sha256 = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
  generatedCandidateIncluded = $false
  forbiddenContentHits = $forbiddenHits.Count
} | ConvertTo-Json -Compress
