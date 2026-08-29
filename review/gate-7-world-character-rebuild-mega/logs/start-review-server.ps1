param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('client', 'studio')]
  [string]$ReviewApp
)

# Local synthetic review only. This script does not create, reset, or publish content.
$gate7Root = 'D:\Projects2\answer-mystery'
$gate7Port = if ($ReviewApp -eq 'client') { 3100 } else { 3101 }
if (Get-NetTCPConnection -LocalPort $gate7Port -State Listen -ErrorAction SilentlyContinue) {
  throw "Port $gate7Port already has a listener; inspect it before continuing."
}
if ((git -C $gate7Root rev-parse HEAD) -ne 'd3a8b660c7e989b79c301930af4303af4d1448a6') {
  throw 'Formal baseline changed; inspect before launching the review runtime.'
}
$env:DATABASE_URL = 'postgres://answer_mystery:local_gate7_only@127.0.0.1:55435/answer_mystery_gate7_test'
$env:ANSWER_MYSTERY_PERSISTENCE_PROVIDER = 'postgres'
$env:ANSWER_MYSTERY_APP_ORIGIN = 'http://localhost:3100'
$env:ANSWER_MYSTERY_STUDIO_ORIGIN = 'http://localhost:3101'
if ($ReviewApp -eq 'client') {
  $env:AUTH_PROVIDER = 'mock'
  $env:GUEST_SESSION_HMAC_KEYS = 'gate7-local:local-gate7-browser-only-hmac-key-20260828'
  $env:GUEST_SESSION_HMAC_CURRENT_VERSION = 'gate7-local'
  $env:MOCK_AUTH_SESSION_SECRET = 'local-gate7-browser-only-auth-key-20260828'
  $env:ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY = 'local-gate7-browser-only-rate-key-20260828'
} else {
  $env:STUDIO_MOCK_ADMIN = 'true'
}
Push-Location (Join-Path $gate7Root "apps\$ReviewApp")
try {
  pnpm exec next dev --webpack --hostname 127.0.0.1 --port $gate7Port
} finally {
  Pop-Location
}
