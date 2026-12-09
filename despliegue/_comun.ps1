# Funciones comunes de los guiones de despliegue (PowerShell 5.1 o superior).
# Este archivo no contiene secretos: los valores se leen de .env.produccion (no versionado).
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

function Read-TaEntorno {
    param([Parameter(Mandatory)] [string] $Ruta)
    $valores = [ordered]@{}
    if (-not (Test-Path -LiteralPath $Ruta)) { return $valores }
    foreach ($linea in Get-Content -LiteralPath $Ruta -Encoding UTF8) {
        $t = $linea.Trim()
        if ($t -eq '' -or $t.StartsWith('#')) { continue }
        $i = $t.IndexOf('=')
        if ($i -lt 1) { continue }
        $clave = $t.Substring(0, $i).Trim()
        $valor = $t.Substring($i + 1).Trim()
        if ($valor.Length -ge 2 -and (($valor.StartsWith('"') -and $valor.EndsWith('"')) -or ($valor.StartsWith("'") -and $valor.EndsWith("'")))) {
            $valor = $valor.Substring(1, $valor.Length - 2)
        }
        $valores[$clave] = $valor
    }
    return $valores
}

function Set-TaValorEntorno {
    # Escribe o reemplaza CLAVE=valor en el archivo de entorno sin mostrar el valor.
    param([string] $Ruta, [string] $Clave, [string] $Valor)
    $lineas = @()
    if (Test-Path -LiteralPath $Ruta) { $lineas = @(Get-Content -LiteralPath $Ruta -Encoding UTF8) }
    $hecho = $false
    for ($i = 0; $i -lt $lineas.Count; $i++) {
        if ($lineas[$i] -match ('^\s*' + [regex]::Escape($Clave) + '\s*=')) { $lineas[$i] = "$Clave=$Valor"; $hecho = $true }
    }
    if (-not $hecho) { $lineas += "$Clave=$Valor" }
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllLines($Ruta, [string[]] $lineas, $utf8)
}

function Protect-TaArchivo {
    # Deja el archivo legible solo por el usuario actual (contiene claves).
    param([string] $Ruta)
    $null = & icacls $Ruta /inheritance:r /grant:r "$($env:USERNAME):(F)" 2>&1
}

function New-TaSecreto {
    param([int] $Bytes = 48)
    $b = New-Object byte[] $Bytes
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($b); $rng.Dispose()
    return [Convert]::ToBase64String($b).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Resolve-TaRuta {
    param([string] $Valor, [string] $PorOmision, [string] $Base)
    $r = $Valor
    if ([string]::IsNullOrWhiteSpace($r)) { $r = $PorOmision }
    if (-not [System.IO.Path]::IsPathRooted($r)) { $r = Join-Path $Base $r }
    return ([System.IO.Path]::GetFullPath($r)).Replace('\', '/').TrimEnd('/')
}

function Get-TaValor {
    param($Entorno, [string] $Clave, [string] $PorOmision = '')
    if ($Entorno.Contains($Clave) -and -not [string]::IsNullOrWhiteSpace($Entorno[$Clave])) { return $Entorno[$Clave] }
    return $PorOmision
}

function Get-TaConfig {
    # Configuracion efectiva: valores del archivo de entorno + valores por omision.
    param([string] $RutaEntorno)
    $kit = ($PSScriptRoot).Replace('\', '/')
    if ([string]::IsNullOrWhiteSpace($RutaEntorno)) { $RutaEntorno = Join-Path $kit '.env.produccion' }
    $RutaEntorno = [System.IO.Path]::GetFullPath($RutaEntorno)
    $e = Read-TaEntorno $RutaEntorno
    $baseEnt = Split-Path -Parent $RutaEntorno
    $proyecto = Resolve-TaRuta (Get-TaValor $e 'PROYECTO_DIR') '..' $kit
    $c = [ordered]@{
        Entorno       = $e
        RutaEntorno   = $RutaEntorno
        Kit           = $kit
        Proyecto      = $proyecto
        BackendDir    = Resolve-TaRuta (Get-TaValor $e 'BACKEND_DIR') "$proyecto/backend" $baseEnt
        FrontendOut   = Resolve-TaRuta (Get-TaValor $e 'FRONTEND_OUT') "$proyecto/frontend/out" $baseEnt
        Registros     = Resolve-TaRuta (Get-TaValor $e 'REGISTROS_DIR') "$kit/registros" $baseEnt
        ApacheRaiz    = (Get-TaValor $e 'APACHE_RAIZ' 'C:/xampp/apache').Replace('\', '/').TrimEnd('/')
        ApacheIp      = Get-TaValor $e 'APACHE_IP' '127.0.0.1'
        ApachePuerto  = [int](Get-TaValor $e 'APACHE_PUERTO' '8080')
        ApacheNombre  = Get-TaValor $e 'APACHE_NOMBRE' 'localhost'
        ApiPuerto     = [int](Get-TaValor $e 'PORT' '4000')
        ApiHost       = Get-TaValor $e 'HOST' '127.0.0.1'
        NodeExe       = Get-TaValor $e 'NODE_EXE' 'node'
        MysqlBin      = (Get-TaValor $e 'MYSQL_BIN' 'C:/laragon/bin/mysql/mysql-8.4.3-winx64/bin').Replace('\', '/').TrimEnd('/')
        MysqlDatadir  = ''
        DbHost        = Get-TaValor $e 'DB_HOST' '127.0.0.1'
        DbPuerto      = [int](Get-TaValor $e 'DB_PORT' '3306')
        DbNombre      = Get-TaValor $e 'DB_NAME' 'tienda_agro'
        DbUsuario     = Get-TaValor $e 'DB_USER' 'tienda_agro_app'
    }
    $dd = Get-TaValor $e 'MYSQL_DATADIR'
    if ($dd) { $c.MysqlDatadir = Resolve-TaRuta $dd '' $baseEnt }
    if (-not (Test-Path -LiteralPath $c.Registros)) { $null = New-Item -ItemType Directory -Path $c.Registros }
    return $c
}

function Test-TaPuerto {
    # $true si hay un proceso escuchando en 127.0.0.1:puerto
    param([int] $Puerto, [string] $Ip = '127.0.0.1')
    $cli = New-Object System.Net.Sockets.TcpClient
    try {
        $ar = $cli.BeginConnect($Ip, $Puerto, $null, $null)
        if (-not $ar.AsyncWaitHandle.WaitOne(700)) { return $false }
        $cli.EndConnect($ar); return $true
    } catch { return $false } finally { $cli.Close() }
}

function Wait-TaPuerto {
    param([int] $Puerto, [int] $Segundos = 30, [string] $Ip = '127.0.0.1', [System.Diagnostics.Process] $Proceso = $null)
    $limite = (Get-Date).AddSeconds($Segundos)
    while ((Get-Date) -lt $limite) {
        if (Test-TaPuerto $Puerto $Ip) { return $true }
        if ($Proceso -and $Proceso.HasExited) { return $false }
        Start-Sleep -Milliseconds 300
    }
    return $false
}

function Get-TaPid {
    param([string] $Archivo)
    if (-not (Test-Path -LiteralPath $Archivo)) { return $null }
    $t = (Get-Content -LiteralPath $Archivo -Raw).Trim()
    if ($t -match '^\d+$') { return [int]$t }
    return $null
}

function Test-TaProceso {
    param($Id)
    if (-not $Id) { return $false }
    return [bool](Get-Process -Id $Id -ErrorAction SilentlyContinue)
}

function Write-TaPid {
    param([string] $Archivo, [int] $Id)
    [System.IO.File]::WriteAllText($Archivo, "$Id")
}

function Write-TaPaso { param([string] $Texto) Write-Host "==> $Texto" -ForegroundColor Cyan }
function Write-TaOk   { param([string] $Texto) Write-Host "    [OK] $Texto" -ForegroundColor Green }
function Write-TaAviso { param([string] $Texto) Write-Host "    [AVISO] $Texto" -ForegroundColor Yellow }

function New-TaArchivoCliente {
    # Archivo temporal de opciones de mysql/mysqldump con usuario y clave: asi la clave no
    # aparece en la linea de ordenes (visible en el Administrador de tareas). Se borra al terminar.
    param($Config, [string] $Usuario, [string] $Clave)
    $ruta = Join-Path $Config.Registros ("cliente-" + [guid]::NewGuid().ToString('N') + '.cnf')
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($ruta, '', $utf8)
    Protect-TaArchivo $ruta
    $clEsc = $Clave.Replace('\', '\\').Replace('"', '\"')
    $texto = "[client]`r`nuser=`"$Usuario`"`r`npassword=`"$clEsc`"`r`nhost=$($Config.DbHost)`r`nport=$($Config.DbPuerto)`r`n"
    [System.IO.File]::WriteAllText($ruta, $texto, $utf8)
    return $ruta
}

function Start-TaMysqlPropio {
    # Inicia el MySQL propio (solo si MYSQL_DATADIR esta definido). Devuelve el PID o $null.
    param($Config)
    if (-not $Config.MysqlDatadir) { return $null }
    $pidArchivo = Join-Path $Config.Registros 'mysql.pid'
    if (Test-TaPuerto $Config.DbPuerto) {
        $id = Get-TaPid $pidArchivo
        if (Test-TaProceso $id) { Write-TaOk "MySQL propio ya estaba en marcha (PID $id)"; return $id }
        throw "El puerto $($Config.DbPuerto) esta ocupado por otro programa. Cambie DB_PORT o detenga ese programa."
    }
    $mysqld = "$($Config.MysqlBin)/mysqld.exe"
    $argumentos = @(
        "--no-defaults", "`"--basedir=$(Split-Path -Parent $Config.MysqlBin)`"",
        "`"--datadir=$($Config.MysqlDatadir)`"", "--port=$($Config.DbPuerto)", "--bind-address=127.0.0.1",
        "--mysqlx=OFF", "--character-set-server=utf8mb4", "--collation-server=utf8mb4_spanish_ci",
        "`"--log-error=$($Config.Registros)/mysql-error.log`""
    )
    $p = Start-Process -FilePath $mysqld -ArgumentList ($argumentos -join ' ') -WindowStyle Hidden -PassThru
    Write-TaPid $pidArchivo $p.Id
    if (-not (Wait-TaPuerto $Config.DbPuerto 60 '127.0.0.1' $p)) {
        throw "MySQL no abrio el puerto $($Config.DbPuerto). Revise $($Config.Registros)/mysql-error.log"
    }
    Write-TaOk "MySQL propio en 127.0.0.1:$($Config.DbPuerto) (PID $($p.Id))"
    return $p.Id
}
