$ErrorActionPreference = 'Stop'
cd D:\Projects2\answer-mystery

$Baseline = 'd3a8b660c7e989b79c301930af4303af4d1448a6'
$Head = (git rev-parse HEAD).Trim()
if ($Head -ne $Baseline) { throw "HEAD changed: $Head" }
if ((git diff --cached --name-only | Measure-Object).Count -ne 0) { throw 'Staged files exist; stop before review.' }

$Review = 'D:\Projects2\answer-mystery\review\gate-7-world-character-rebuild-mega'
$StartScript = Join-Path $Review 'logs\start-review-server.ps1'
if (-not (Test-Path $StartScript)) { throw "Missing $StartScript" }

# The persistent synthetic DB was intentionally preserved by Codex. Never recreate/reset it here.
if (-not (Test-NetConnection -ComputerName 127.0.0.1 -Port 55435 -InformationLevel Quiet)) {
    $Docker = Get-Command docker -ErrorAction SilentlyContinue
    if ($Docker) {
        $Match = $null
        foreach ($Id in @(docker ps -aq)) {
            try {
                $Inspect = docker inspect $Id | ConvertFrom-Json
                $Bindings = $Inspect[0].HostConfig.PortBindings
                foreach ($Prop in $Bindings.PSObject.Properties) {
                    foreach ($Binding in @($Prop.Value)) {
                        if ($Binding.HostPort -eq '55435') { $Match = $Id; break }
                    }
                    if ($Match) { break }
                }
            } catch {}
            if ($Match) { break }
        }
        if ($Match) {
            Write-Host "Starting preserved Gate 7 review DB container $Match" -ForegroundColor Yellow
            docker start $Match | Out-Null
            Start-Sleep -Seconds 3
        }
    }
}
if (-not (Test-NetConnection -ComputerName 127.0.0.1 -Port 55435 -InformationLevel Quiet)) {
    throw 'Gate 7 preserved PostgreSQL on 127.0.0.1:55435 is unavailable. This script will not recreate or reset it.'
}

$ClientProc = $null
$StudioProc = $null
$ClientOut = Join-Path $Review 'logs\chatgpt-client-server.stdout.log'
$ClientErr = Join-Path $Review 'logs\chatgpt-client-server.stderr.log'
$StudioOut = Join-Path $Review 'logs\chatgpt-studio-server.stdout.log'
$StudioErr = Join-Path $Review 'logs\chatgpt-studio-server.stderr.log'
foreach ($Log in @($ClientOut,$ClientErr,$StudioOut,$StudioErr)) { if (Test-Path $Log) { Remove-Item -LiteralPath $Log -Force } }
try {
    if (-not (Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue)) {
        $ClientProc = Start-Process powershell.exe -PassThru -WindowStyle Hidden -ArgumentList @(
            '-NoProfile','-ExecutionPolicy','Bypass','-File', $StartScript, '-ReviewApp','client'
        ) -RedirectStandardOutput $ClientOut -RedirectStandardError $ClientErr
    }
    if (-not (Get-NetTCPConnection -LocalPort 3101 -State Listen -ErrorAction SilentlyContinue)) {
        $StudioProc = Start-Process powershell.exe -PassThru -WindowStyle Hidden -ArgumentList @(
            '-NoProfile','-ExecutionPolicy','Bypass','-File', $StartScript, '-ReviewApp','studio'
        ) -RedirectStandardOutput $StudioOut -RedirectStandardError $StudioErr
    }

    $Deadline = (Get-Date).AddMinutes(2)
    do {
        Start-Sleep -Seconds 1
        $ClientReady = Test-NetConnection -ComputerName 127.0.0.1 -Port 3100 -InformationLevel Quiet
        $StudioReady = Test-NetConnection -ComputerName 127.0.0.1 -Port 3101 -InformationLevel Quiet
        if ((Get-Date) -gt $Deadline) { throw 'Client/Studio review servers did not become ready within 2 minutes.' }
    } until ($ClientReady -and $StudioReady)

    try {
        $StudioProbe = Invoke-WebRequest -Uri 'http://localhost:3101/experience-preview' -UseBasicParsing -TimeoutSec 30
        Write-Host "Studio probe HTTP=$($StudioProbe.StatusCode) bytes=$($StudioProbe.RawContentLength)" -ForegroundColor DarkGray
    } catch {
        Write-Host "Studio probe failed: $($_.Exception.Message)" -ForegroundColor Red
    }
    node .\scripts\gate-7\final-browser-capture.mjs
    if ($LASTEXITCODE -ne 0) { throw "Browser capture returned $LASTEXITCODE" }
}
finally {
    if ($ClientProc -and -not $ClientProc.HasExited) { Stop-Process -Id $ClientProc.Id -Force -ErrorAction SilentlyContinue }
    if ($StudioProc -and -not $StudioProc.HasExited) { Stop-Process -Id $StudioProc.Id -Force -ErrorAction SilentlyContinue }
}

# Package only the refreshed Gate 7 evidence plus fresh Git status for ChatGPT review.
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$ReturnStage = Join-Path $env:TEMP "ANSWER_MYSTERY_GATE7_CHATGPT_BROWSER_RETURN_$Stamp"
$ReturnZip = Join-Path $env:USERPROFILE "Desktop\ANSWER_MYSTERY_GATE7_CHATGPT_BROWSER_RETURN_$Stamp.zip"
New-Item -ItemType Directory -Force -Path $ReturnStage | Out-Null
Copy-Item -LiteralPath $Review -Destination (Join-Path $ReturnStage 'gate-7-world-character-rebuild-mega') -Recurse -Force
@"
BRANCH=$(git branch --show-current)
HEAD=$(git rev-parse HEAD)
COMMIT_COUNT=$(git rev-list --count HEAD)
STAGED_COUNT=$((git diff --cached --name-only | Measure-Object).Count)
STATUS_SHORT=
$(git status --short)
"@ | Set-Content -LiteralPath (Join-Path $ReturnStage 'git-state.txt') -Encoding UTF8
Compress-Archive -Path "$ReturnStage\*" -DestinationPath $ReturnZip -CompressionLevel Optimal -Force
$Hash = Get-FileHash -LiteralPath $ReturnZip -Algorithm SHA256
Write-Host "`nANSWER_MYSTERY_GATE7_BROWSER_RETURN=$ReturnZip" -ForegroundColor Green
Write-Host "SHA256=$($Hash.Hash)" -ForegroundColor Green
