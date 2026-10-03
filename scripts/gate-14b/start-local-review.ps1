param([int]$Port = 3201, [switch]$ServeOnly, [switch]$Foreground, [switch]$InteractivePreview)
$ErrorActionPreference = 'Stop'
$taskRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
if ($Port -lt 1024 -or $Port -gt 65535) { throw 'Invalid local review port.' }
$taskProbe = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Parse('127.0.0.1'), $Port)
try { $taskProbe.Start() } catch { throw "REVIEW_PORT_IN_USE: 127.0.0.1:$Port. Existing service was not stopped. Choose an unused -Port explicitly." } finally { $taskProbe.Stop() }
function Set-ReviewEnvironment {
  $taskConfig = Get-Content -LiteralPath (Join-Path $taskRoot '.env.gate14b.local') -Raw | ConvertFrom-Json
  $taskDatabase = [Uri]$taskConfig.databaseUrl
  if ($taskConfig.environment -ne 'DISPOSABLE_LOCAL_TEST_ONLY' -or $taskDatabase.Host -ne '127.0.0.1' -or $taskDatabase.AbsolutePath -ne '/answer_mystery_gate14b_test') { throw 'Only the dedicated loopback disposable review database is admitted.' }
  $env:NODE_ENV = 'development'
  $env:DATABASE_URL = $taskConfig.databaseUrl
  $env:ANSWER_MYSTERY_ENV = 'LOCAL_REVIEW'
  $env:ANSWER_MYSTERY_STUDIO_ORIGIN = "http://127.0.0.1:$Port"
  $env:ANSWER_MYSTERY_APP_ORIGIN = 'http://127.0.0.1:3200'
  $env:ANSWER_MYSTERY_STUDIO_MOCK_ADMIN = 'true'
  $env:ANSWER_MYSTERY_STUDIO_IDENTITY_PROVIDER = 'disabled'
  $env:NEXT_TELEMETRY_DISABLED = '1'
  Remove-Item Env:STUDIO_PREVIEW_STATE_PATH,Env:ANSWER_MYSTERY_STUDIO_INTERACTIVE_PREVIEW -ErrorAction SilentlyContinue
}
Push-Location $taskRoot
try {
  if ($ServeOnly) {
    Set-ReviewEnvironment
    & pnpm.cmd --filter @answer-mystery/studio exec next dev --hostname 127.0.0.1 --port $Port
    if ($LASTEXITCODE -ne 0) { throw 'Review Studio exited with an error.' }
    return
  }
  $taskDockerReady = $false
  try { $taskDockerVersion = & docker version --format '{{.Server.Version}}' 2>$null; $taskDockerReady = $LASTEXITCODE -eq 0 } catch { $taskDockerReady = $false }
  if (-not $taskDockerReady) {
    $taskDockerDesktop = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    if (-not (Test-Path -LiteralPath $taskDockerDesktop)) { throw 'Docker Desktop is required for the disposable PostgreSQL16 review environment.' }
    Start-Process -FilePath $taskDockerDesktop -WindowStyle Hidden
    Write-Output 'Waiting for Docker Desktop...'
    for ($taskAttempt = 0; $taskAttempt -lt 60; $taskAttempt++) {
      Start-Sleep -Seconds 1
      try { $taskDockerVersion = & docker version --format '{{.Server.Version}}' 2>$null; if ($LASTEXITCODE -eq 0) { $taskDockerReady = $true; break } } catch {}
    }
    if (-not $taskDockerReady) { throw 'Docker Desktop did not become ready; no Studio service was started.' }
  }
  & node scripts/gate-14b/ensure-review-database.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Review database boundary/readiness check failed.' }
  & node scripts/gate-14b/prepare-formal-review.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Formal review schema/fixture preparation failed.' }
  if ($Foreground) {
    Set-ReviewEnvironment
    Write-Output "STUDIO_URL=http://127.0.0.1:$Port/"
    Write-Output "SUPPORT_WORKSPACE_URL=http://127.0.0.1:$Port/support"
    & pnpm.cmd --filter @answer-mystery/studio exec next dev --hostname 127.0.0.1 --port $Port
    return
  }
  $taskRuntimeDir = Join-Path $env:LOCALAPPDATA 'AnswerMysteryGate14BReview'
  New-Item -ItemType Directory -Path $taskRuntimeDir -Force | Out-Null
  $taskOut = Join-Path $taskRuntimeDir "studio-$Port.stdout.log"
  $taskErr = Join-Path $taskRuntimeDir "studio-$Port.stderr.log"
  $taskRunner = (Get-Command powershell.exe).Source
  $taskProcess = Start-Process -FilePath $taskRunner -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',('"' + $PSCommandPath + '"'),'-ServeOnly','-Port',$Port) -WorkingDirectory $taskRoot -WindowStyle Hidden -RedirectStandardOutput $taskOut -RedirectStandardError $taskErr -PassThru
  $taskHealth = "http://127.0.0.1:$Port/api/studio/health"
  $taskReady = $false
  Write-Output 'Waiting for Studio and Support Workspace...'
  for ($taskAttempt = 0; $taskAttempt -lt 90; $taskAttempt++) {
    if ($taskProcess.HasExited) { throw "Review server exited. Read logs in $taskRuntimeDir" }
    try { $taskHealthResult = Invoke-RestMethod -Uri $taskHealth -TimeoutSec 3; if ($taskHealthResult.ok -and $taskHealthResult.studioReady -and $taskHealthResult.supportWorkspaceReady) { $taskReady = $true; break } } catch {}
    Start-Sleep -Milliseconds 500
  }
  if (-not $taskReady) { throw "Review server readiness failed. Read logs in $taskRuntimeDir" }
  & node scripts/gate-14b/initialize-formal-review.mjs $Port
  if ($LASTEXITCODE -ne 0) { throw 'Review initialization failed; see the operation error above.' }
  @{ processId = $taskProcess.Id; port = $Port; bindAddress = '127.0.0.1'; worktree = $taskRoot; healthUrl = $taskHealth; startedAt = (Get-Date).ToUniversalTime().ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $taskRuntimeDir "server-$Port.json") -Encoding UTF8
  Write-Output 'STUDIO_V2_LOCAL_REVIEW=READY'
  Write-Output "STUDIO_URL=http://127.0.0.1:$Port/"
  Write-Output "SUPPORT_WORKSPACE_URL=http://127.0.0.1:$Port/support"
  Write-Output "HEALTH_URL=$taskHealth"
  Write-Output "BIND_ADDRESS=127.0.0.1 PORT=$Port PROCESS_ID=$($taskProcess.Id)"
} finally { Pop-Location }
