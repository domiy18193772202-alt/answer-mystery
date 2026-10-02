[CmdletBinding()]
param(
  [switch] $SkipFullIntegration,
  [switch] $InteractiveBrowserDebug,
  [switch] $HumanReview
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$expectedRoot = 'D:/Projects2/answer-mystery-worktrees/gate13-web-first-real-channel'
$actualRoot = (git rev-parse --show-toplevel).Trim().Replace('\', '/')
if ($actualRoot -ne $expectedRoot) { throw "Wrong worktree: $actualRoot" }

$containerName = 'answer-mystery-gate13-f3'
$databasePort = 55436
$applicationPort = 3100
$httpsPort = 3443
$databaseName = 'answer_mystery_gate13_f3'
$integrationDatabaseName = 'answer_mystery_gate13_f3_test_root'
$databaseUser = 'answer_mystery'
$artifactRoot = Join-Path $actualRoot 'apps/client/.next/gate13-local/web-production-candidate'
$runtimeRoot = Join-Path ([IO.Path]::GetTempPath()) "answer-mystery-gate13-f3-$PID"
$serverProcess = $null
$proxyProcess = $null
$humanBrowserProcess = $null
$humanBrowserProfile = $null
$createdContainer = $false

function New-RandomHex([int] $bytes = 32) {
  return [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes($bytes)).ToLowerInvariant()
}

function Invoke-Checked([scriptblock] $command, [string] $label) {
  & $command
  if ($LASTEXITCODE -ne 0) { throw "$label failed with exit code $LASTEXITCODE" }
}

function Wait-Postgres {
  $deadline = [DateTimeOffset]::UtcNow.AddSeconds(60)
  $consecutiveReadyChecks = 0
  while ([DateTimeOffset]::UtcNow -lt $deadline) {
    & docker exec $containerName pg_isready -U $databaseUser -d $databaseName *> $null
    if ($LASTEXITCODE -eq 0) {
      $consecutiveReadyChecks += 1
      if ($consecutiveReadyChecks -ge 10) { return }
    }
    else {
      $consecutiveReadyChecks = 0
    }
    Start-Sleep -Milliseconds 500
  }
  throw 'Dedicated Gate 13 F3 PostgreSQL did not become ready'
}

function Wait-Web {
  $deadline = [DateTimeOffset]::UtcNow.AddSeconds(60)
  while ([DateTimeOffset]::UtcNow -lt $deadline) {
    & curl.exe --silent --show-error --fail --insecure --noproxy '*' --resolve "gate13.local:${httpsPort}:127.0.0.1" "https://gate13.local:${httpsPort}/api/health/ready" *> $null
    if ($LASTEXITCODE -eq 0) { return }
    Start-Sleep -Milliseconds 500
  }
  throw 'Gate 13 F3 HTTPS runtime did not become ready'
}

try {
  & docker container inspect $containerName *> $null
  if ($LASTEXITCODE -eq 0) {
    throw "Refusing to reuse existing container $containerName"
  }
  foreach ($port in @($databasePort, $applicationPort, $httpsPort, 9441, 9442, 9443, 9444, 9445)) {
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
      throw "Required loopback port is already in use: $port"
    }
  }
  if (-not (Test-Path -LiteralPath (Join-Path $artifactRoot 'apps/client/server.js'))) {
    throw 'Production candidate is missing; run pnpm gate13:web-free-launch-package first'
  }

  New-Item -ItemType Directory -Path $runtimeRoot | Out-Null
  $databasePassword = New-RandomHex
  $databaseUrl = 'postgres://' + $databaseUser + ':' + [Uri]::EscapeDataString($databasePassword) + '@127.0.0.1:' + $databasePort + '/' + $databaseName

  & docker run --detach --name $containerName --label 'answer-mystery.scope=gate13-f3-ephemeral' --publish "127.0.0.1:${databasePort}:5432" --env "POSTGRES_USER=$databaseUser" --env "POSTGRES_PASSWORD=$databasePassword" --env "POSTGRES_DB=$databaseName" postgres:16-alpine *> $null
  if ($LASTEXITCODE -ne 0) { throw 'Could not create dedicated Gate 13 F3 PostgreSQL container' }
  $createdContainer = $true
  Wait-Postgres

  $createDatabaseOutput = & docker exec $containerName createdb -U $databaseUser $integrationDatabaseName 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "Could not create dedicated integration control database: $createDatabaseOutput"
  }

  $env:DATABASE_URL = $databaseUrl
  $env:GATE13_F3_DATABASE_URL = $databaseUrl
  Remove-Item Env:TEST_DATABASE_URL -ErrorAction SilentlyContinue
  Invoke-Checked { pnpm db:migrate } 'Gate 13 F3 migration'
  $env:TEST_DATABASE_URL = 'postgres://' + $databaseUser + ':' + [Uri]::EscapeDataString($databasePassword) + '@127.0.0.1:' + $databasePort + '/' + $integrationDatabaseName
  # Keep the integration runners isolated from the production-candidate
  # environment configured below. In particular, ANSWER_MYSTERY_ENV is an
  # explicit release-mode selector and must not leak into localhost route tests.
  $env:NODE_ENV = 'test'
  $env:ANSWER_MYSTERY_ENV = 'TEST'
  Invoke-Checked {
    pnpm exec vitest run --config scripts/vitest.integration.config.ts tests/integration/gate-13-f3-web-bootstrap-postgres.integration.test.ts tests/integration/gate-13-f3-web-funnel-postgres.integration.test.ts
  } 'Gate 13 F3 bootstrap and analytics integration'

  if (-not $SkipFullIntegration) {
    Invoke-Checked { pnpm test:integration } 'Full PostgreSQL integration suite'
  }

  $rsa = [Security.Cryptography.RSA]::Create(2048)
  try {
    $request = [Security.Cryptography.X509Certificates.CertificateRequest]::new(
      'CN=gate13.local',
      $rsa,
      [Security.Cryptography.HashAlgorithmName]::SHA256,
      [Security.Cryptography.RSASignaturePadding]::Pkcs1
    )
    $san = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
    $san.AddDnsName('gate13.local')
    $san.AddIpAddress([Net.IPAddress]::Parse('127.0.0.1'))
    $request.CertificateExtensions.Add($san.Build())
    $certificate = $request.CreateSelfSigned(
      [DateTimeOffset]::UtcNow.AddMinutes(-5),
      [DateTimeOffset]::UtcNow.AddDays(1)
    )
    try {
      $certificatePath = Join-Path $runtimeRoot 'gate13.local.cert.pem'
      $privateKeyPath = Join-Path $runtimeRoot 'gate13.local.key.pem'
      [IO.File]::WriteAllText($certificatePath, $certificate.ExportCertificatePem())
      [IO.File]::WriteAllText($privateKeyPath, $rsa.ExportPkcs8PrivateKeyPem())
    }
    finally {
      $certificate.Dispose()
    }
  }
  finally {
    $rsa.Dispose()
  }

  $env:NODE_ENV = 'production'
  $env:ANSWER_MYSTERY_ENV = 'PRODUCTION_FUTURE'
  $env:HOSTNAME = '127.0.0.1'
  $env:PORT = [string] $applicationPort
  $env:ANSWER_MYSTERY_APP_ORIGIN = "https://gate13.local:$httpsPort"
  $env:ANSWER_MYSTERY_API_ORIGIN = $env:ANSWER_MYSTERY_APP_ORIGIN
  $env:ANSWER_MYSTERY_ASSET_BASE_URL = $env:ANSWER_MYSTERY_APP_ORIGIN
  $env:ANSWER_MYSTERY_PERSISTENCE_PROVIDER = 'postgres'
  $env:GUEST_SESSION_HMAC_KEYS = 'gate13-f3:' + (New-RandomHex)
  $env:GUEST_SESSION_HMAC_CURRENT_VERSION = 'gate13-f3'
  $env:AUTH_SESSION_HMAC_KEYS = 'gate13-f3:' + (New-RandomHex)
  $env:AUTH_SESSION_HMAC_CURRENT_VERSION = 'gate13-f3'
  $env:WEB_CREDENTIAL_AUTH_ENABLED = 'true'
  $env:WEB_CREDENTIAL_PEPPER = New-RandomHex
  $env:AUTH_PROVIDER = 'disabled'
  $env:WECHAT_LOGIN_ENABLED = 'false'
  $env:PAYMENT_PROVIDER = 'disabled'
  $env:ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY = New-RandomHex
  $env:ANSWER_MYSTERY_RATE_LIMIT_STORE = 'postgres'
  $env:ANSWER_MYSTERY_INSTANCE_COUNT = '1'
  $env:ANSWER_MYSTERY_DISTRIBUTED_MODE = '0'
  $env:ANSWER_MYSTERY_TRUST_PROXY = '1'
  $env:ANSWER_MYSTERY_REVIEW_APIS_ENABLED = 'false'
  $env:ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED = 'false'
  $env:LOG_LEVEL = 'info'
  $env:NEXT_TELEMETRY_DISABLED = '1'

  $serverStdout = Join-Path $runtimeRoot 'server.stdout.log'
  $serverStderr = Join-Path $runtimeRoot 'server.stderr.log'
  $serverProcess = Start-Process -FilePath (Get-Command node).Source -ArgumentList @('apps/client/server.js') -WorkingDirectory $artifactRoot -RedirectStandardOutput $serverStdout -RedirectStandardError $serverStderr -WindowStyle Hidden -PassThru

  $env:GATE13_F3_CERTIFICATE_PATH = $certificatePath
  $env:GATE13_F3_PRIVATE_KEY_PATH = $privateKeyPath
  $env:GATE13_F3_UPSTREAM_PORT = [string] $applicationPort
  $env:GATE13_F3_HTTPS_PORT = [string] $httpsPort
  $env:GATE13_F3_CANONICAL_HOST = "gate13.local:$httpsPort"
  $proxyStdout = Join-Path $runtimeRoot 'proxy.stdout.log'
  $proxyStderr = Join-Path $runtimeRoot 'proxy.stderr.log'
  $proxyProcess = Start-Process -FilePath (Get-Command node).Source -ArgumentList @('scripts/gate-13/f3-https-proxy.mjs') -WorkingDirectory $actualRoot -RedirectStandardOutput $proxyStdout -RedirectStandardError $proxyStderr -WindowStyle Hidden -PassThru
  Wait-Web

  $env:GATE13_F3_RUNTIME_ROOT = $runtimeRoot
  $env:GATE13_F3_BASE_URL = "https://gate13.local:$httpsPort"
  $env:GATE13_F3_UPSTREAM_URL = "http://127.0.0.1:$applicationPort"
  while ($true) {
    & pnpm gate13:f3-browser-acceptance
    if ($LASTEXITCODE -eq 0) { break }
    if (-not $InteractiveBrowserDebug) {
      throw "Gate 13 F3 browser acceptance failed with exit code $LASTEXITCODE"
    }
    $debugAction = Read-Host 'Browser acceptance failed. Patch the shared script, then type retry; anything else stops and cleans up'
    if ($debugAction -ne 'retry') {
      throw 'Interactive browser debugging stopped without a passing run'
    }
  }

  if ($HumanReview) {
    $browserPath = @(
      "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
      "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
      "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe",
      "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
    if (-not $browserPath) { throw 'Human review requires Microsoft Edge or Google Chrome' }
    $humanBrowserProfile = Join-Path $runtimeRoot 'human-browser-profile'
    New-Item -ItemType Directory -Path $humanBrowserProfile | Out-Null
    $humanBrowserProcess = Start-Process -FilePath $browserPath -ArgumentList @(
      "--user-data-dir=`"$humanBrowserProfile`"",
      '--no-first-run',
      '--no-default-browser-check',
      '--ignore-certificate-errors',
      '--host-resolver-rules="MAP gate13.local 127.0.0.1,EXCLUDE localhost"',
      '--new-window',
      $env:GATE13_F3_BASE_URL
    ) -PassThru
    Write-Host "Human review browser opened at $($env:GATE13_F3_BASE_URL). This is a local self-signed TLS rehearsal only."
    Read-Host 'Complete the manual flow, then press Enter to close the isolated browser and clean up' | Out-Null
  }

  [ordered]@{
    status = 'PASS'
    environment = 'PRODUCTION_FUTURE_LOCAL_ONLY'
    origin = "https://gate13.local:$httpsPort"
    database = 'DEDICATED_EPHEMERAL_POSTGRESQL'
    fullIntegration = if ($SkipFullIntegration) { 'SKIPPED_BY_EXPLICIT_SWITCH' } else { 'PASS' }
    cleanup = 'AUTOMATIC'
  } | ConvertTo-Json -Compress
}
catch {
  if (Test-Path -LiteralPath $runtimeRoot) {
    foreach ($log in @(
      'server.stdout.log',
      'server.stderr.log',
      'proxy.stdout.log',
      'proxy.stderr.log'
    )) {
      $logPath = Join-Path $runtimeRoot $log
      if (Test-Path -LiteralPath $logPath) {
        Write-Error ("$log`n" + (Get-Content -LiteralPath $logPath -Raw)) -ErrorAction Continue
      }
    }
  }
  throw
}
finally {
  if ($humanBrowserProfile) {
    Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -and $_.CommandLine.Contains($humanBrowserProfile, [StringComparison]::OrdinalIgnoreCase) } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  foreach ($process in @($humanBrowserProcess, $proxyProcess, $serverProcess)) {
    if ($null -ne $process -and -not $process.HasExited) {
      Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
      $process.WaitForExit(5000) | Out-Null
    }
  }
  if ($createdContainer) {
    & docker rm --force $containerName *> $null
  }
  if (Test-Path -LiteralPath $runtimeRoot) {
    $resolvedRuntime = (Resolve-Path -LiteralPath $runtimeRoot).Path
    $expectedPrefix = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
    if (-not $resolvedRuntime.StartsWith($expectedPrefix, [StringComparison]::OrdinalIgnoreCase) -or
        -not ([IO.Path]::GetFileName($resolvedRuntime)).StartsWith('answer-mystery-gate13-f3-', [StringComparison]::Ordinal)) {
      throw "Unsafe runtime cleanup target: $resolvedRuntime"
    }
    Remove-Item -LiteralPath $resolvedRuntime -Recurse -Force
  }
}
