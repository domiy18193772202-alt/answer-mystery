param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('migrate', 'check', 'integration', 'gate6', 'seed', 'client', 'invitee', 'studio')]
  [string] $Action
)
$ErrorActionPreference = 'Stop'
if ((git rev-parse --show-toplevel) -ne 'D:/Projects2/answer-mystery') { throw 'Wrong repository' }
$gate6Container = 'answer-mystery-gate6-postgres'
$gate6Inspection = docker inspect $gate6Container | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $gate6Inspection[0].Config.Labels.'answer-mystery.scope' -ne 'gate6-local-test') { throw 'Dedicated local test container required' }
$gate6Binding = $gate6Inspection[0].NetworkSettings.Ports.'5432/tcp'[0]
if ($gate6Binding.HostIp -ne '127.0.0.1' -or $gate6Binding.HostPort -ne '55436') { throw 'Unexpected database network boundary' }
$gate6PasswordEntry = $gate6Inspection[0].Config.Env | Where-Object { $_.StartsWith('POSTGRES_PASSWORD=') }
$gate6Password = $gate6PasswordEntry.Substring('POSTGRES_PASSWORD='.Length)
$gate6Base = 'postgres://answer_mystery:' + [Uri]::EscapeDataString($gate6Password) + '@127.0.0.1:55436/'
$env:TEST_DATABASE_URL = $gate6Base + 'answer_mystery_gate6_test_root'
$gate6ReviewUrl = $gate6Base + 'answer_mystery_gate6_test_review'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
if ($Action -in @('migrate', 'seed', 'client', 'invitee', 'studio')) {
  $gate6ReviewExists = docker exec $gate6Container psql -U answer_mystery -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='answer_mystery_gate6_test_review'"
  if ($gate6ReviewExists -ne '1') {
    docker exec $gate6Container createdb -U answer_mystery answer_mystery_gate6_test_review
    if ($LASTEXITCODE -ne 0) { throw 'Local review database creation failed' }
  }
}
switch ($Action) {
  'migrate' {
    pnpm db:migrate
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    $env:DATABASE_URL = $gate6ReviewUrl
    $env:TEST_DATABASE_URL = $gate6ReviewUrl
    pnpm db:migrate
  }
  'check' { pnpm db:check }
  'integration' { pnpm test:integration }
  'gate6' { pnpm exec vitest run --config scripts/vitest.integration.config.ts tests/integration/gate-6-growth-commerce-postgres.integration.test.ts tests/integration/gate-6-http-security.integration.test.ts }
  'seed' {
    $env:GATE6_REVIEW_DATABASE_URL = $gate6ReviewUrl
    pnpm exec vitest run --config scripts/vitest.integration.config.ts tests/integration/gate-6-review-bootstrap.integration.test.ts
  }
  { $_ -in @('client', 'invitee', 'studio') } {
    $env:DATABASE_URL = $gate6ReviewUrl
    $env:ANSWER_MYSTERY_PERSISTENCE_PROVIDER = 'postgres'
    $env:ANSWER_MYSTERY_APP_ORIGIN = 'http://localhost:3106'
    $env:NEXT_PUBLIC_CLIENT_ORIGIN = 'http://localhost:3106'
    $env:ANSWER_MYSTERY_STUDIO_ORIGIN = 'http://localhost:3107'
    $env:AUTH_PROVIDER = 'mock'
    $env:ANSWER_MYSTERY_STUDIO_MOCK_ADMIN = 'true'
    $gate6SecretBytes = [Text.Encoding]::UTF8.GetBytes('gate6-local-runtime:' + $gate6Password)
    $gate6RuntimeSecret = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($gate6SecretBytes))
    $env:GUEST_SESSION_HMAC_KEYS = 'gate6-local:' + $gate6RuntimeSecret
    $env:GUEST_SESSION_HMAC_CURRENT_VERSION = 'gate6-local'
    $env:MOCK_AUTH_SESSION_SECRET = $gate6RuntimeSecret
    if ($Action -eq 'invitee') {
      $env:ANSWER_MYSTERY_REVIEW_SESSION = 'invitee'
      $env:ANSWER_MYSTERY_APP_ORIGIN = 'http://127.0.0.1:3108'
      $env:NEXT_PUBLIC_CLIENT_ORIGIN = 'http://127.0.0.1:3108'
      pnpm --dir apps/client exec next dev --webpack --hostname 127.0.0.1 --port 3108
    }
    elseif ($Action -eq 'client') { pnpm --dir apps/client exec next dev --webpack --hostname 127.0.0.1 --port 3106 }
    else { pnpm --dir apps/studio exec next dev --webpack --hostname 127.0.0.1 --port 3107 }
  }
}
exit $LASTEXITCODE
