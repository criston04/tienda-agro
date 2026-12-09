<#
.SYNOPSIS
  Respalda la base con mysqldump en respaldos/tienda_agro_AAAAMMDD-HHMMSS.sql.

.DESCRIPTION
  Usa la cuenta de la aplicacion (solo lectura necesaria: SELECT) con --single-transaction
  (copia coherente sin bloquear la tienda) y --no-tablespaces (no exige el privilegio PROCESS).
  El archivo de respaldo contiene datos personales: guardelo fuera del repositorio.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\respaldar_bd.ps1
#>
param([string] $Entorno = '', [string] $Destino = '')
. "$PSScriptRoot/_comun.ps1"
$cfg = Get-TaConfig $Entorno
if (-not $Destino) { $Destino = Join-Path $cfg.Kit 'respaldos' }
if (-not (Test-Path -LiteralPath $Destino)) { $null = New-Item -ItemType Directory -Path $Destino }
$archivo = Join-Path $Destino ("$($cfg.DbNombre)_" + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.sql')
$cnf = New-TaArchivoCliente $cfg $cfg.DbUsuario (Get-TaValor $cfg.Entorno 'DB_PASSWORD')
try {
    Write-TaPaso "Respaldando $($cfg.DbNombre)"
    $ErrorActionPreference = 'Continue'
    $err = Join-Path $cfg.Registros 'respaldo-error.log'
    & "$($cfg.MysqlBin)/mysqldump.exe" "--defaults-extra-file=$cnf" --single-transaction --no-tablespaces `
        --default-character-set=utf8mb4 --skip-triggers --databases $cfg.DbNombre "--result-file=$archivo" 2> $err
    $codigo = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($codigo -ne 0) { throw "mysqldump fallo (codigo $codigo). Revise $err" }
} finally { Remove-Item -LiteralPath $cnf -Force -ErrorAction SilentlyContinue }
Protect-TaArchivo $archivo
Write-TaOk "Respaldo: $archivo ($([math]::Round((Get-Item $archivo).Length / 1KB, 1)) KB)"
Write-Host '    Restaurar (con un usuario administrador):  mysql -u root -p < ARCHIVO.sql'
