<#
.SYNOPSIS
  Prepara la base de datos de produccion de la tienda agropecuaria.

.DESCRIPTION
  1. (Opcional) Si MYSQL_DATADIR esta definido y la carpeta esta vacia, inicializa un MySQL propio
     con mysqld --initialize-insecure (root sin clave, solo escucha en 127.0.0.1) y lo inicia.
  2. Crea la base cargando backend/database/schema.sql y, con -DatosEjemplo, datos_ejemplo.sql.
  3. Crea el usuario de aplicacion (DB_USER) con permisos minimos tabla por tabla y una clave
     generada al azar que se guarda SOLO en el archivo de entorno (.env.produccion).
  4. Si JWT_SECRET esta vacio, genera uno al azar en el mismo archivo.
  La clave del administrador de MySQL se toma de la variable MYSQL_ADMIN_PASSWORD o se pide por
  teclado (no se guarda). Ningun secreto se escribe en pantalla ni en la linea de ordenes.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\preparar_bd.ps1 -DatosEjemplo
#>
param(
    [string] $Entorno = '',
    [switch] $DatosEjemplo,
    [string] $AdminUsuario = 'root',
    [string] $HostCuenta = 'localhost',
    # Solo para un MySQL propio inicializado por este guion (root sin clave, limitado a 127.0.0.1)
    [switch] $AdminSinClave
)
. "$PSScriptRoot/_comun.ps1"
$cfg = Get-TaConfig $Entorno
$mysql = "$($cfg.MysqlBin)/mysql.exe"
$schema = "$($cfg.BackendDir)/database/schema.sql"
$datos = "$($cfg.BackendDir)/database/datos_ejemplo.sql"
foreach ($f in @($mysql, $schema)) { if (-not (Test-Path -LiteralPath $f)) { throw "No existe $f" } }
if ($DatosEjemplo -and -not (Test-Path -LiteralPath $datos)) { throw "No existe $datos" }
if ($cfg.DbNombre -notmatch '^[A-Za-z0-9_]+$' -or $cfg.DbUsuario -notmatch '^[A-Za-z0-9_]+$') {
    throw 'DB_NAME y DB_USER solo admiten letras, digitos y guion bajo.'
}
if (-not (Test-Path -LiteralPath $cfg.RutaEntorno)) {
    Copy-Item -LiteralPath (Join-Path $cfg.Kit '.env.produccion.example') -Destination $cfg.RutaEntorno
    Write-TaAviso "Se creo $($cfg.RutaEntorno) a partir del ejemplo."
}
Protect-TaArchivo $cfg.RutaEntorno

# --- 1. MySQL propio (opcional) ---------------------------------------------------------
$adminClave = $null
if ($cfg.MysqlDatadir) {
    $nuevo = -not (Test-Path -LiteralPath "$($cfg.MysqlDatadir)/mysql")
    if ($nuevo) {
        Write-TaPaso "Inicializando MySQL propio en $($cfg.MysqlDatadir)"
        if (-not (Test-Path -LiteralPath $cfg.MysqlDatadir)) { $null = New-Item -ItemType Directory -Path $cfg.MysqlDatadir }
        if ((Get-ChildItem -LiteralPath $cfg.MysqlDatadir -Force | Measure-Object).Count -gt 0) {
            throw "La carpeta $($cfg.MysqlDatadir) no esta vacia y no contiene una base MySQL."
        }
        $basedir = Split-Path -Parent $cfg.MysqlBin
        & "$($cfg.MysqlBin)/mysqld.exe" --no-defaults "--basedir=$basedir" "--datadir=$($cfg.MysqlDatadir)" --initialize-insecure `
            "--log-error=$($cfg.Registros)/mysql-inicializacion.log"
        if ($LASTEXITCODE -ne 0) { throw "mysqld --initialize-insecure fallo. Revise $($cfg.Registros)/mysql-inicializacion.log" }
        Write-TaOk 'Directorio de datos creado (root sin clave, solo 127.0.0.1)'
        $adminClave = ''
    }
    Write-TaPaso 'Iniciando MySQL propio'
    $null = Start-TaMysqlPropio $cfg
}
if (-not (Test-TaPuerto $cfg.DbPuerto)) { throw "MySQL no responde en $($cfg.DbHost):$($cfg.DbPuerto). Inicielo antes." }

if ($null -eq $adminClave) {
    if ($AdminSinClave) { $adminClave = '' }
    elseif ($null -ne $env:MYSQL_ADMIN_PASSWORD) { $adminClave = $env:MYSQL_ADMIN_PASSWORD }
    else {
        $seg = Read-Host "Clave de '$AdminUsuario' en MySQL (no se guarda)" -AsSecureString
        $adminClave = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($seg))
    }
}

$cnfAdmin = New-TaArchivoCliente $cfg $AdminUsuario $adminClave
$sqlTemporal = Join-Path $cfg.Registros ("usuario-" + [guid]::NewGuid().ToString('N') + '.sql')
try {
    function Invoke-TaMysql {
        param([string] $Cnf, [string] $Sql)
        $ErrorActionPreference = 'Continue'   # en PowerShell 5.1, stderr de un .exe no debe cortar aqui
        $salida = & $mysql "--defaults-extra-file=$Cnf" --default-character-set=utf8mb4 --batch --skip-column-names -e $Sql 2>&1
        if ($LASTEXITCODE -ne 0) { throw "mysql fallo: $($salida | Out-String)" }
        return $salida
    }
    function Invoke-TaMysqlArchivo {
        # Ejecuta un archivo .sql entregandolo por la entrada estandar (como "mysql < archivo").
        # Se evita "source" dentro de -e: con datos_ejemplo.sql devuelve codigo 1 sin mensaje.
        param([string] $Cnf, [string] $Archivo, [string] $Base = '')
        $err = Join-Path $cfg.Registros 'mysql-carga-error.log'
        $arg = "`"--defaults-extra-file=$Cnf`" --default-character-set=utf8mb4 --batch $Base"
        $p = Start-Process -FilePath $mysql -ArgumentList $arg -RedirectStandardInput $Archivo `
            -RedirectStandardOutput (Join-Path $cfg.Registros 'mysql-carga.log') -RedirectStandardError $err `
            -WindowStyle Hidden -Wait -PassThru
        if ($p.ExitCode -ne 0) { throw "mysql fallo al cargar $Archivo (codigo $($p.ExitCode)): $(Get-Content -LiteralPath $err -Raw)" }
    }

    # --- 2. Esquema y datos ---------------------------------------------------------------
    Write-TaPaso "Creando la base $($cfg.DbNombre)"
    $existe = Invoke-TaMysql $cnfAdmin "SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='$($cfg.DbNombre)'"
    if ("$existe".Trim() -ne '0') {
        Write-TaAviso "La base $($cfg.DbNombre) ya existe: no se vuelve a cargar el esquema (para empezar de cero, respalde y eliminela a mano)."
    } else {
        if ($cfg.DbNombre -ne 'tienda_agro') { throw 'schema.sql crea la base tienda_agro: use DB_NAME=tienda_agro.' }
        Invoke-TaMysqlArchivo $cnfAdmin $schema
        Write-TaOk 'schema.sql cargado'
        if ($DatosEjemplo) {
            Invoke-TaMysqlArchivo $cnfAdmin $datos $cfg.DbNombre
            Write-TaOk 'datos_ejemplo.sql cargado'
        }
    }

    # --- 3. Usuario de aplicacion con permisos minimos ------------------------------------
    Write-TaPaso "Usuario de aplicacion '$($cfg.DbUsuario)'@'$HostCuenta' con permisos minimos"
    $claveApp = Get-TaValor $cfg.Entorno 'DB_PASSWORD'
    if (-not $claveApp -or $claveApp -like 'coloque*') {
        $claveApp = New-TaSecreto 24
        Set-TaValorEntorno $cfg.RutaEntorno 'DB_PASSWORD' $claveApp
        Write-TaOk "Clave nueva generada y guardada en $($cfg.RutaEntorno)"
    }
    $db = $cfg.DbNombre; $cu = "'$($cfg.DbUsuario)'@'$HostCuenta'"
    # Permisos tomados de backend/database/schema.sql (seccion PERMISOS DEL USUARIO DE LA APLICACION):
    # las bitacoras (consulta_api, historial_pedido, movimiento_inventario) son de solo insercion.
    $permisos = [ordered]@{
        'usuario' = 'SELECT, INSERT, UPDATE'; 'cliente' = 'SELECT, INSERT, UPDATE'
        'consulta_api' = 'SELECT, INSERT'; 'categoria' = 'SELECT, INSERT, UPDATE'
        'producto' = 'SELECT, INSERT, UPDATE'; 'ficha_tecnica' = 'SELECT, INSERT, UPDATE, DELETE'
        'lote_animal' = 'SELECT, INSERT, UPDATE'; 'pedido' = 'SELECT, INSERT, UPDATE'
        'detalle_pedido' = 'SELECT, INSERT, UPDATE, DELETE'; 'historial_pedido' = 'SELECT, INSERT'
        'existencia' = 'SELECT, INSERT, UPDATE'; 'movimiento_inventario' = 'SELECT, INSERT'
    }
    $tablas = @(Invoke-TaMysql $cnfAdmin "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA='$db'") | ForEach-Object { "$_".Trim() }
    $claveSql = $claveApp.Replace("'", "''")
    $lineas = @(
        "CREATE USER IF NOT EXISTS $cu IDENTIFIED BY '$claveSql';",
        "ALTER USER $cu IDENTIFIED BY '$claveSql';",
        "REVOKE ALL PRIVILEGES, GRANT OPTION FROM $cu;"
    )
    foreach ($t in $permisos.Keys) {
        if ($tablas -contains $t) { $lineas += "GRANT $($permisos[$t]) ON ``$db``.``$t`` TO $cu;" }
        else { Write-TaAviso "La tabla $t no existe en $db; se omite su permiso." }
    }
    foreach ($t in $tablas) { if (-not $permisos.Contains($t)) { Write-TaAviso "Tabla $t sin permiso definido en el kit: revise si la API la necesita." } }
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($sqlTemporal, '', $utf8)
    Protect-TaArchivo $sqlTemporal
    [System.IO.File]::WriteAllLines($sqlTemporal, [string[]] $lineas, $utf8)
    Invoke-TaMysqlArchivo $cnfAdmin $sqlTemporal
    Write-TaOk 'Usuario creado o actualizado; permisos asignados'

    # Comprobacion con la propia cuenta de la aplicacion
    $cnfApp = New-TaArchivoCliente $cfg $cfg.DbUsuario $claveApp
    try {
        $n = Invoke-TaMysql $cnfApp "SELECT COUNT(*) FROM $db.categoria"
        Write-TaOk "La cuenta de aplicacion se conecta (categorias: $("$n".Trim()))"
    } finally { Remove-Item -LiteralPath $cnfApp -Force -ErrorAction SilentlyContinue }

    # --- 4. JWT_SECRET ---------------------------------------------------------------------
    $jwt = Get-TaValor $cfg.Entorno 'JWT_SECRET'
    if ($jwt.Length -lt 32) {
        Set-TaValorEntorno $cfg.RutaEntorno 'JWT_SECRET' (New-TaSecreto 48)
        Write-TaOk 'JWT_SECRET generado al azar'
    }
    Protect-TaArchivo $cfg.RutaEntorno
    Write-TaPaso 'Base de datos lista. Siguiente paso: iniciar.ps1 y crear_admin.ps1'
} finally {
    Remove-Item -LiteralPath $cnfAdmin -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $sqlTemporal -Force -ErrorAction SilentlyContinue
}
