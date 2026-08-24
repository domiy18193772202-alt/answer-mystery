[CmdletBinding()]
param(
  [string]$RepositoryRoot = '',
  [string]$Baseline = '5a92c24d32e2a6397f7a7d1ad938eca11eb9de0d'
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($RepositoryRoot)) {
  $scriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
  $RepositoryRoot = Split-Path -Parent $scriptDirectory
}

function Assert-ChildPath {
  param(
    [Parameter(Mandatory = $true)][string]$Parent,
    [Parameter(Mandatory = $true)][string]$Candidate
  )

  $parentFull = [System.IO.Path]::GetFullPath($Parent).TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar
  $candidateFull = [System.IO.Path]::GetFullPath($Candidate)
  if (-not $candidateFull.StartsWith($parentFull, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Unsafe path outside expected parent: $candidateFull"
  }
  return $candidateFull
}

$repo = [System.IO.Path]::GetFullPath($RepositoryRoot).TrimEnd('\', '/')
if (-not (Test-Path -LiteralPath (Join-Path $repo '.git') -PathType Container)) {
  throw "Repository root is not a Git worktree: $repo"
}

& git -C $repo cat-file -e "$Baseline`^{commit}"
if ($LASTEXITCODE -ne 0) {
  throw "Baseline commit is unavailable: $Baseline"
}

$tracked = @(& git -C $repo diff --name-only $Baseline --)
if ($LASTEXITCODE -ne 0) {
  throw 'Unable to enumerate tracked changes.'
}
$untracked = @(& git -C $repo ls-files --others --exclude-standard)
if ($LASTEXITCODE -ne 0) {
  throw 'Unable to enumerate untracked files.'
}

$relativeFiles = @($tracked + $untracked | Where-Object { $_ } | Sort-Object -Unique)
$relativeFiles = @(
  $relativeFiles | Where-Object {
    $normalized = $_.Replace('\', '/')
    $isEnvironmentFile = $normalized -eq '.env' -or (
      $normalized -match '(^|/)\.env\.' -and $normalized -notmatch '(^|/)\.env\.example$'
    )
    -not $isEnvironmentFile -and
    $normalized -notmatch '(^|/)(\.git|node_modules|\.next|coverage|dist)(/|$)'
  }
)

if ($relativeFiles.Count -eq 0) {
  throw 'No review files were found.'
}

$temporaryParent = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd('\', '/')
$stagingCandidate = Join-Path $temporaryParent ("answer-mystery-gate3c-mega-f1-" + [guid]::NewGuid().ToString('N'))
$staging = Assert-ChildPath -Parent $temporaryParent -Candidate $stagingCandidate
New-Item -ItemType Directory -Path $staging | Out-Null

try {
  foreach ($relative in $relativeFiles) {
    $source = Assert-ChildPath -Parent $repo -Candidate (Join-Path $repo $relative)
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
      throw "Review source is not a file: $relative"
    }
    $destination = Assert-ChildPath -Parent $staging -Candidate (Join-Path $staging $relative)
    $destinationDirectory = Split-Path -Parent $destination
    New-Item -ItemType Directory -Force -Path $destinationDirectory | Out-Null
    Copy-Item -LiteralPath $source -Destination $destination
  }

  $branch = (& git -C $repo branch --show-current).Trim()
  $currentHead = (& git -C $repo rev-parse HEAD).Trim()
  $manifestLines = @(
    'ANSWER_MYSTERY_GATE_3C_MEGA_F1_REVIEW',
    "CREATED_AT=$([DateTimeOffset]::Now.ToString('o'))",
    "PROJECT_ROOT=$repo",
    "BRANCH=$branch",
    "BASELINE_HEAD=$Baseline",
    "CURRENT_HEAD=$currentHead",
    "SOURCE_FILE_COUNT=$($relativeFiles.Count)",
    '',
    'FILES='
  ) + $relativeFiles
  Set-Content -LiteralPath (Join-Path $staging 'REVIEW_MANIFEST.txt') -Value $manifestLines -Encoding utf8

  $desktop = [Environment]::GetFolderPath('Desktop')
  if (-not $desktop) {
    throw 'Windows Desktop path is unavailable.'
  }
  $timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
  $zipPath = Join-Path $desktop "ANSWER_MYSTERY_GATE_3C_MEGA_F1_REVIEW_$timestamp.zip"
  if (Test-Path -LiteralPath $zipPath) {
    throw "Review ZIP already exists: $zipPath"
  }

  Compress-Archive -Path (Join-Path $staging '*') -DestinationPath $zipPath -CompressionLevel Optimal
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $archive = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
  try {
    $actualEntries = @(
      $archive.Entries |
        Where-Object { $_.Name } |
        ForEach-Object { $_.FullName.Replace('\', '/') } |
        Sort-Object -Unique
    )
  }
  finally {
    $archive.Dispose()
  }

  $expectedEntries = @(
    $relativeFiles | ForEach-Object { $_.Replace('\', '/') }
  ) + 'REVIEW_MANIFEST.txt' | Sort-Object -Unique
  $sourceSetDifference = @(Compare-Object -ReferenceObject $expectedEntries -DifferenceObject $actualEntries)
  if ($sourceSetDifference.Count -ne 0) {
    $details = $sourceSetDifference | ForEach-Object { "$($_.SideIndicator) $($_.InputObject)" }
    throw "ZIP source-set mismatch:`n$($details -join [Environment]::NewLine)"
  }

  $excludedEntries = @(
    $actualEntries | Where-Object {
      $normalized = $_
      $isEnvironmentFile = $normalized -eq '.env' -or (
        $normalized -match '(^|/)\.env\.' -and $normalized -notmatch '(^|/)\.env\.example$'
      )
      $isEnvironmentFile -or
      $normalized -match '(^|/)(\.git|node_modules|\.next|coverage|dist)(/|$)'
    }
  )
  if ($excludedEntries.Count -ne 0) {
    throw "ZIP contains excluded paths:`n$($excludedEntries -join [Environment]::NewLine)"
  }

  $zipEntryCount = $actualEntries.Count
  $zipSha256 = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()

  Write-Output 'REVIEW_PACKAGE=PASS'
  Write-Output "REVIEW_ZIP_PATH=$zipPath"
  Write-Output "REVIEW_SOURCE_FILE_COUNT=$($relativeFiles.Count)"
  Write-Output "REVIEW_ZIP_FILE_COUNT=$zipEntryCount"
  Write-Output 'REVIEW_SOURCE_SET_DIFF=PASS'
  Write-Output 'REVIEW_EXCLUDED_PATHS=PASS'
  Write-Output "REVIEW_ZIP_SHA256=$zipSha256"
}
finally {
  $verifiedStaging = Assert-ChildPath -Parent $temporaryParent -Candidate $staging
  if (Test-Path -LiteralPath $verifiedStaging) {
    Remove-Item -LiteralPath $verifiedStaging -Recurse -Force
  }
}
