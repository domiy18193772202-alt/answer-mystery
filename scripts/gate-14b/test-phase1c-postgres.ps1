param()
$ErrorActionPreference='Stop'
$taskRoot=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
Push-Location $taskRoot
try {
  & node scripts/gate-14b/ensure-review-database.mjs
  if($LASTEXITCODE -ne 0){throw 'Disposable database unavailable.'}
  $taskLocal=Get-Content -LiteralPath '.env.gate14b.local' -Raw | ConvertFrom-Json
  $env:TEST_DATABASE_URL=$taskLocal.databaseUrl
  $env:GATE14B_PHASE1C_DISPOSABLE_TEST='YES'
  & pnpm.cmd exec vitest run --config scripts/vitest.integration.config.ts tests/integration/gate14b-operations-v2.integration.test.ts --reporter=default --reporter=json --outputFile=review/GATE14B_PHASE1C/POSTGRES_TESTS.json
  if($LASTEXITCODE -ne 0){throw 'Phase1C PostgreSQL verification failed.'}
} finally { Remove-Item Env:TEST_DATABASE_URL,Env:GATE14B_PHASE1C_DISPOSABLE_TEST -ErrorAction SilentlyContinue;Pop-Location }
