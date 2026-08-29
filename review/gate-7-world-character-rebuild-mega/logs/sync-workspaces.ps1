$ErrorActionPreference = 'Stop'
$gateRoot = 'D:\Projects2\answer-mystery'
foreach ($gatePackage in Get-ChildItem -LiteralPath (Join-Path $gateRoot 'packages') -Directory) {
  $gateTarget = Join-Path $gateRoot ('node_modules/@answer-mystery/' + $gatePackage.Name)
  if (-not (Test-Path -LiteralPath $gateTarget)) { continue }
  if ((Get-Item -LiteralPath $gateTarget).LinkType) { continue }
  Copy-Item -LiteralPath (Join-Path $gatePackage.FullName 'package.json') -Destination (Join-Path $gateTarget 'package.json') -Force
  foreach ($gateSourceName in @('src','fixtures')) {
    $gateSource = Join-Path $gatePackage.FullName $gateSourceName
    if (Test-Path -LiteralPath $gateSource) { Copy-Item -LiteralPath $gateSource -Destination $gateTarget -Recurse -Force }
  }
}
