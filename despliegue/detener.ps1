<#
.SYNOPSIS
  Detiene Apache, la API Node y (si este kit lo inicio) el MySQL propio, por PID, y confirma
  que los puertos quedaron libres. No toca procesos que el kit no inicio.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\detener.ps1
#>
param([string] $Entorno = '')
. "$PSScriptRoot/_comun.ps1"
$cfg = Get-TaConfig $Entorno

function Stop-TaArbol {
    param([string] $Nombre, [string] $ArchivoPid)
    $id = Get-TaPid $ArchivoPid
    if (Test-TaProceso $id) {
        $null = & taskkill /PID $id /T /F 2>&1
        Start-Sleep -Milliseconds 500
        if (Test-TaProceso $id) { Write-TaAviso "$Nombre (PID $id) sigue activo" } else { Write-TaOk "$Nombre detenido (PID $id)" }
    } else {
        Write-TaOk "$Nombre no estaba en marcha"
    }
    Remove-Item -LiteralPath $ArchivoPid -Force -ErrorAction SilentlyContinue
}

Write-TaPaso 'Apache'
Stop-TaArbol 'Apache' (Join-Path $cfg.Registros 'httpd.pid')
Write-TaPaso 'API Node'
Stop-TaArbol 'API' (Join-Path $cfg.Registros 'api.pid')

Write-TaPaso 'MySQL'
$mysqlPid = Join-Path $cfg.Registros 'mysql.pid'
$id = Get-TaPid $mysqlPid
if ($cfg.MysqlDatadir -and (Test-TaProceso $id)) {
    # Parada ordenada con mysqladmin shutdown (root). Clave: MYSQL_ADMIN_PASSWORD o vacia
    # (instancia propia inicializada con --initialize-insecure y limitada a 127.0.0.1).
    $clave = ''
    if ($null -ne $env:MYSQL_ADMIN_PASSWORD) { $clave = $env:MYSQL_ADMIN_PASSWORD }
    $cnf = New-TaArchivoCliente $cfg 'root' $clave
    try {
        $ErrorActionPreference = 'Continue'
        $null = & "$($cfg.MysqlBin)/mysqladmin.exe" "--defaults-extra-file=$cnf" shutdown 2>&1
        $ErrorActionPreference = 'Stop'
    } finally { Remove-Item -LiteralPath $cnf -Force -ErrorAction SilentlyContinue }
    $limite = (Get-Date).AddSeconds(30)
    while ((Test-TaProceso $id) -and (Get-Date) -lt $limite) { Start-Sleep -Milliseconds 500 }
    if (Test-TaProceso $id) {
        Write-TaAviso 'mysqladmin shutdown no termino; se fuerza la parada (InnoDB se recupera al iniciar).'
        $null = & taskkill /PID $id /T /F 2>&1
    }
    Write-TaOk "MySQL propio detenido (PID $id)"
    Remove-Item -LiteralPath $mysqlPid -Force -ErrorAction SilentlyContinue
} elseif ($cfg.MysqlDatadir) {
    Write-TaOk 'MySQL propio no estaba en marcha'
    Remove-Item -LiteralPath $mysqlPid -Force -ErrorAction SilentlyContinue
} else {
    Write-TaOk 'MySQL externo (servicio): no se detiene'
}

Write-TaPaso 'Puertos'
$puertos = @($cfg.ApachePuerto, $cfg.ApiPuerto)
if ($cfg.MysqlDatadir) { $puertos += $cfg.DbPuerto }
$libres = $true
foreach ($pt in $puertos) {
    if (Test-TaPuerto $pt) { Write-TaAviso "El puerto $pt sigue ocupado"; $libres = $false } else { Write-TaOk "Puerto $pt libre" }
}
if (-not $libres) { exit 1 }
