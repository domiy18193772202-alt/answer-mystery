[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$ArchivePath
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Normalize-ReviewPath {
  param([string]$Path)
  return $Path.Replace([char]92, [char]47).TrimStart([char[]]@('.', '/'))
}

function Test-ExcludedReviewPath {
  param([string]$Path)
  $value = Normalize-ReviewPath $Path
  return (
    $value -match '(^|/)(\.git|node_modules|\.next|dist|coverage)(/|$)' -or
    $value -match '(^|/)\.env([^/]*)(/|$)' -or
    $value -match '(^|/)(database[-_ ]?volumes?|db[-_ ]?volumes?|browser[-_ ]?profiles?)(/|$)' -or
    $value -match '(^|/)(credentials?|secrets?)(/|$)' -or
    $value -match '\.(pem|key|p12|pfx|zip)$'
  )
}

function Invoke-GitPathList {
  param([string[]]$Arguments)
  $result = @(& git -C $script:RepoRoot -c core.quotepath=false @Arguments)
  if ($LASTEXITCODE -ne 0) {
    throw "Git path query failed: git $($Arguments -join ' ')"
  }
  return @($result | Where-Object { $_ } | ForEach-Object { Normalize-ReviewPath $_ })
}

$scriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$script:RepoRoot = (Resolve-Path -LiteralPath (Join-Path $scriptDirectory '..\..')).Path
$gitRoot = (& git -C $script:RepoRoot rev-parse --show-toplevel).Trim()
if ($LASTEXITCODE -ne 0) {
  throw 'Unable to resolve the Git root.'
}
if (-not [IO.Path]::GetFullPath($gitRoot).Equals(
    [IO.Path]::GetFullPath($script:RepoRoot),
    [StringComparison]::OrdinalIgnoreCase
  )) {
  throw "Unexpected Git root: $gitRoot"
}

$archiveFullPath = [IO.Path]::GetFullPath($ArchivePath)
$archiveParent = Split-Path -Parent $archiveFullPath
if (-not (Test-Path -LiteralPath $archiveParent -PathType Container)) {
  throw "Archive parent does not exist: $archiveParent"
}
if (Test-Path -LiteralPath $archiveFullPath) {
  throw "Refusing to overwrite an existing archive: $archiveFullPath"
}

$deletionsManifest = Join-Path $script:RepoRoot 'review\gate-4-studio-mega-f1\tracked-deletions-manifest.txt'
$sourceManifest = Join-Path $script:RepoRoot 'review\gate-4-studio-mega-f1\source-payload-manifest.txt'
$utf8WithoutBom = New-Object System.Text.UTF8Encoding($false)

$deletedPaths = @(
  Invoke-GitPathList @('diff', '--name-only', '--diff-filter=D', 'HEAD', '--') |
    Sort-Object -Unique
)
[IO.File]::WriteAllLines($deletionsManifest, [string[]]$deletedPaths, $utf8WithoutBom)

$trackedExisting = Invoke-GitPathList @(
  'diff',
  '--name-only',
  '--diff-filter=ACMRT',
  'HEAD',
  '--'
)
$untracked = Invoke-GitPathList @('ls-files', '--others', '--exclude-standard')
$sourcePaths = @(
  @($trackedExisting + $untracked) |
    Where-Object { $_ -and -not (Test-ExcludedReviewPath $_) } |
    Where-Object {
      $source = Join-Path $script:RepoRoot ($_.Replace('/', [IO.Path]::DirectorySeparatorChar))
      Test-Path -LiteralPath $source -PathType Leaf
    } |
    Sort-Object -Unique
)
[IO.File]::WriteAllLines($sourceManifest, [string[]]$sourcePaths, $utf8WithoutBom)

$requiredPaths = @(
  'apps/studio/app/_server/content-type.ts',
  'packages/database/drizzle/0004_stiff_vapor.sql',
  'packages/database/drizzle/meta/0004_snapshot.json',
  'packages/domain/src/studio-authoring/audit-sanitization.ts',
  'tests/gate-4-studio-boundaries.test.ts',
  'tests/integration/gate-4-studio-postgres.integration.test.ts',
  'review/gate-4-studio-mega-f1/architecture-closure.md',
  'review/gate-4-studio-mega-f1/verification-evidence.md',
  'review/gate-4-studio-mega-f1/browser-evidence.md',
  'review/gate-4-studio-mega-f1/security-evidence.md',
  'review/gate-4-studio-mega-f1/review-manifest.md',
  'review/gate-4-studio-mega-f1/source-payload-manifest.txt',
  'review/gate-4-studio-mega-f1/tracked-deletions-manifest.txt',
  'review/gate-4-studio-mega-f1/package-review.ps1',
  'review/gate-4-studio-mega-f1/browser/studio-1440-overview.png',
  'review/gate-4-studio-mega-f1/browser/studio-1280-tests.png',
  'review/gate-4-studio-mega-f1/browser/studio-1024-shanhai-validation.png',
  'review/gate-4-studio-mega-f1/browser/studio-edit-conflict-retained-input.png',
  'review/gate-4-studio-mega-f1/browser/studio-publication-confirmation.png',
  'review/gate-4-studio-mega-f1/browser/studio-publication-history.png',
  'review/gate-4-studio-mega-f1/browser/client-375-regression.png',
  'review/gate-4-studio-mega-f1/browser/client-1440-regression.png'
)
$missingRequired = @($requiredPaths | Where-Object { $_ -notin $sourcePaths })
if ($missingRequired.Count -ne 0) {
  throw "Required package entries are missing: $($missingRequired -join ', ')"
}

$temporaryRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$stagePath = [IO.Path]::GetFullPath(
  (Join-Path $temporaryRoot ("answer-mystery-gate4-f1-{0}" -f [Guid]::NewGuid().ToString('N')))
)
if (
  $stagePath.Equals($temporaryRoot, [StringComparison]::OrdinalIgnoreCase) -or
  -not $stagePath.StartsWith($temporaryRoot, [StringComparison]::OrdinalIgnoreCase)
) {
  throw "Unsafe temporary stage path: $stagePath"
}

try {
  $null = New-Item -ItemType Directory -Path $stagePath
  foreach ($relativePath in $sourcePaths) {
    $platformPath = $relativePath.Replace('/', [IO.Path]::DirectorySeparatorChar)
    $sourcePath = Join-Path $script:RepoRoot $platformPath
    $destinationPath = Join-Path $stagePath $platformPath
    $destinationDirectory = Split-Path -Parent $destinationPath
    if (-not (Test-Path -LiteralPath $destinationDirectory -PathType Container)) {
      $null = New-Item -ItemType Directory -Path $destinationDirectory -Force
    }
    Copy-Item -LiteralPath $sourcePath -Destination $destinationPath
  }

  Compress-Archive -Path (Join-Path $stagePath '*') -DestinationPath $archiveFullPath -CompressionLevel Optimal

  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead($archiveFullPath)
  try {
    $zipPaths = @(
      $zip.Entries |
        Where-Object { $_.Name } |
        ForEach-Object { Normalize-ReviewPath $_.FullName } |
        Sort-Object -Unique
    )
  }
  finally {
    $zip.Dispose()
  }

  $payloadDiff = @(
    Compare-Object -ReferenceObject ([string[]]$sourcePaths) -DifferenceObject ([string[]]$zipPaths)
  )
  if ($payloadDiff.Count -ne 0) {
    $description = $payloadDiff | ForEach-Object { "$($_.SideIndicator) $($_.InputObject)" }
    throw "ZIP payload differs from source payload: $($description -join '; ')"
  }

  $excludedEntries = @($zipPaths | Where-Object { Test-ExcludedReviewPath $_ })
  if ($excludedEntries.Count -ne 0) {
    throw "ZIP contains excluded entries: $($excludedEntries -join ', ')"
  }

  $missingZipRequired = @($requiredPaths | Where-Object { $_ -notin $zipPaths })
  if ($missingZipRequired.Count -ne 0) {
    throw "ZIP is missing required entries: $($missingZipRequired -join ', ')"
  }

  $hash = (Get-FileHash -LiteralPath $archiveFullPath -Algorithm SHA256).Hash.ToLowerInvariant()
  [pscustomobject]@{
    archivePath = $archiveFullPath
    sourceCount = $sourcePaths.Count
    zipCount = $zipPaths.Count
    sourceSetDiff = $payloadDiff.Count
    excludedCount = $excludedEntries.Count
    requiredCount = $requiredPaths.Count
    deletionCount = $deletedPaths.Count
    sha256 = $hash
  } | ConvertTo-Json -Compress
}
finally {
  if (Test-Path -LiteralPath $stagePath) {
    $verifiedStagePath = [IO.Path]::GetFullPath($stagePath)
    if (
      $verifiedStagePath.Equals($temporaryRoot, [StringComparison]::OrdinalIgnoreCase) -or
      -not $verifiedStagePath.StartsWith($temporaryRoot, [StringComparison]::OrdinalIgnoreCase)
    ) {
      throw "Refusing to remove unsafe stage path: $verifiedStagePath"
    }
    Remove-Item -LiteralPath $verifiedStagePath -Recurse -Force
  }
}
