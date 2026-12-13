param(
  [string]$EnvFile = "",
  [string]$OutputDir = "",
  [string]$MysqlBinDir = "C:\Program Files\MySQL\MySQL Server 8.0\bin"
)

$ErrorActionPreference = "Stop"

$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Resolve-Path (Join-Path $scriptRoot "..\..")

if (-not $EnvFile) {
  $candidate = Join-Path $projectRoot "backend\.env"
  if (Test-Path $candidate) { $EnvFile = $candidate }
}

function Read-DotEnvMap([string]$path) {
  $map = @{}
  if (-not $path -or -not (Test-Path $path)) { return $map }
  foreach ($line in Get-Content $path) {
    $trim = $line.Trim()
    if (-not $trim -or $trim.StartsWith("#")) { continue }
    $idx = $trim.IndexOf("=")
    if ($idx -lt 1) { continue }
    $k = $trim.Substring(0, $idx).Trim()
    $v = $trim.Substring($idx + 1).Trim().Trim('"').Trim("'")
    $map[$k] = $v
  }
  return $map
}

$envMap = Read-DotEnvMap $EnvFile
$dbHost = if ($env:MYSQL_HOST) { $env:MYSQL_HOST } elseif ($envMap["MYSQL_HOST"]) { $envMap["MYSQL_HOST"] } else { "127.0.0.1" }
$dbPort = if ($env:MYSQL_PORT) { $env:MYSQL_PORT } elseif ($envMap["MYSQL_PORT"]) { $envMap["MYSQL_PORT"] } else { "3306" }
$dbUser = if ($env:MYSQL_USER) { $env:MYSQL_USER } elseif ($envMap["MYSQL_USER"]) { $envMap["MYSQL_USER"] } else { "root" }
$dbPass = if ($env:MYSQL_PASSWORD) { $env:MYSQL_PASSWORD } elseif ($envMap["MYSQL_PASSWORD"]) { $envMap["MYSQL_PASSWORD"] } else { "" }
$dbName = if ($env:MYSQL_DATABASE) { $env:MYSQL_DATABASE } elseif ($envMap["MYSQL_DATABASE"]) { $envMap["MYSQL_DATABASE"] } else { "altaf_food_court_exe" }

if (-not $OutputDir) {
  $OutputDir = Join-Path $projectRoot "database\backups"
}
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$mysqldump = Join-Path $MysqlBinDir "mysqldump.exe"
if (-not (Test-Path $mysqldump)) {
  throw "mysqldump.exe not found at $mysqldump. Pass -MysqlBinDir to locate MySQL Server bin directory."
}

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$outFile = Join-Path $OutputDir "altaf_mysql_backup_$stamp.sql"

$argsList = @(
  "--host=$dbHost",
  "--port=$dbPort",
  "--user=$dbUser",
  "--single-transaction",
  "--routines",
  "--triggers",
  "--events",
  "--databases",
  $dbName,
  "--result-file=$outFile"
)

$prevPwd = $env:MYSQL_PWD
try {
  if ($dbPass) {
    $env:MYSQL_PWD = $dbPass
  }
  & $mysqldump @argsList
  if ($LASTEXITCODE -ne 0) {
    throw "mysqldump failed with exit code $LASTEXITCODE"
  }
} finally {
  $env:MYSQL_PWD = $prevPwd
}

Write-Output "Backup created: $outFile"
