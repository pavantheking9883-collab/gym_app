$ErrorActionPreference = "Stop"

$envPath = Join-Path (Get-Location) ".env"
if (Test-Path $envPath) {
  Write-Host ".env already exists. Skipping generation to avoid overwriting local credentials."
  exit 0
}

function New-SecretHex([int]$bytes = 24) {
  $buf = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buf)
  return ([System.BitConverter]::ToString($buf) -replace '-', '').ToLower()
}

$pgSuper = New-SecretHex 16
$pgMigrator = New-SecretHex 16
$pgApp = New-SecretHex 16
$redisPass = New-SecretHex 16
$s3Access = "gymdev" + (New-SecretHex 6)
$s3Secret = New-SecretHex 20

$content = @"
NODE_ENV=development
APP_ENV=local

POSTGRES_DB=gym_platform
POSTGRES_PORT=5432
POSTGRES_SUPERUSER=postgres
POSTGRES_SUPERUSER_PASSWORD=$pgSuper
GYM_MIGRATOR_PASSWORD=$pgMigrator
GYM_APP_PASSWORD=$pgApp

DATABASE_URL=postgresql://gym_app:$pgApp@127.0.0.1:5432/gym_platform?schema=public
DIRECT_MIGRATION_URL=postgresql://gym_migrator:$pgMigrator@127.0.0.1:5432/gym_platform?schema=public

REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=$redisPass

S3_ENDPOINT=http://127.0.0.1:9000
S3_PORT=9000
S3_CONSOLE_PORT=9001
S3_REGION=ap-south-1
S3_BUCKET=gym-private-assets
S3_ACCESS_KEY=$s3Access
S3_SECRET_KEY=$s3Secret
S3_FORCE_PATH_STYLE=true

API_PORT=4000
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://localhost:3001,http://localhost:3002
WS_ALLOWED_ORIGINS=http://localhost:3000,http://localhost:3001,http://localhost:3002
LOG_LEVEL=info
RATE_LIMIT_TTL_SEC=60
RATE_LIMIT_MAX=100

NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
"@

Set-Content -Path $envPath -Value $content -Encoding UTF8
Write-Host "Generated .env with cryptographically random local credentials."
