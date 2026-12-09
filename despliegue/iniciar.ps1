<#
.SYNOPSIS
  Inicia la tienda agropecuaria: MySQL propio (si MYSQL_DATADIR esta definido), API Node y Apache.

.DESCRIPTION
  Lee .env.produccion (no versionado). La API recibe sus variables de entorno solo en su propio
  proceso: no se escriben en un .env del backend ni quedan en la sesion de PowerShell.
  La API se ejecuta con la carpeta de registros como directorio de trabajo, de modo que un
  backend/.env de desarrollo, si existe, no se mezcla con la configuracion de produccion.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\iniciar.ps1
#>
param([string] $Entorno = '')
. "$PSScriptRoot/_comun.ps1"
$cfg = Get-TaConfig $Entorno
$e = $cfg.Entorno
if (-not (Test-Path -LiteralPath $cfg.RutaEntorno)) { throw "Falta $($cfg.RutaEntorno). Copie .env.produccion.example y ejecute preparar_bd.ps1." }
if ((Get-TaValor $e 'JWT_SECRET').Length -lt 32) { throw 'JWT_SECRET vacio o corto: ejecute preparar_bd.ps1 (lo genera).' }
if (-not (Get-TaValor $e 'DB_PASSWORD')) { throw 'DB_PASSWORD vacio: ejecute preparar_bd.ps1 (crea el usuario y su clave).' }
foreach ($f in @("$($cfg.BackendDir)/src/server.js", "$($cfg.FrontendOut)/index.html", "$($cfg.ApacheRaiz)/bin/httpd.exe")) {
    if (-not (Test-Path -LiteralPath $f)) { throw "No existe $f" }
}

# --- 1. MySQL -------------------------------------------------------------------------------
Write-TaPaso 'Base de datos'
if ($cfg.MysqlDatadir) { $null = Start-TaMysqlPropio $cfg }
elseif (Test-TaPuerto $cfg.DbPuerto) { Write-TaOk "MySQL responde en $($cfg.DbHost):$($cfg.DbPuerto) (servicio externo)" }
else { throw "MySQL no responde en $($cfg.DbHost):$($cfg.DbPuerto). Inicie el servicio de MySQL." }

# --- 2. API Node ----------------------------------------------------------------------------
Write-TaPaso 'API Node'
$apiPid = Join-Path $cfg.Registros 'api.pid'
$idPrevio = Get-TaPid $apiPid
if ((Test-TaProceso $idPrevio) -and (Test-TaPuerto $cfg.ApiPuerto)) {
    Write-TaOk "La API ya estaba en marcha (PID $idPrevio)"
} else {
    if (Test-TaPuerto $cfg.ApiPuerto) { throw "El puerto $($cfg.ApiPuerto) esta ocupado por otro programa. Cambie PORT en $($cfg.RutaEntorno)." }
    $origen = Get-TaValor $e 'FRONTEND_ORIGIN' "http://$($cfg.ApacheNombre):$($cfg.ApachePuerto)"
    # HOST: la API solo escucha en el bucle local; Apache le llega por 127.0.0.1 (TA_API).
    if ($cfg.ApiHost -ne '127.0.0.1') {
        Write-TaAviso "HOST=$($cfg.ApiHost): la API quedara accesible desde la red sin pasar por Apache. Use HOST=127.0.0.1."
    }
    $variables = [ordered]@{
        NODE_ENV = 'production'; PORT = "$($cfg.ApiPuerto)"; HOST = $cfg.ApiHost; FRONTEND_ORIGIN = $origen
        DB_HOST = $cfg.DbHost; DB_PORT = "$($cfg.DbPuerto)"; DB_USER = $cfg.DbUsuario
        DB_PASSWORD = (Get-TaValor $e 'DB_PASSWORD'); DB_NAME = $cfg.DbNombre
        JWT_SECRET = (Get-TaValor $e 'JWT_SECRET'); JWT_EXPIRES_IN = (Get-TaValor $e 'JWT_EXPIRES_IN' '8h')
    }
    # Opcionales: solo se pasan si estan definidos en .env.produccion
    foreach ($k in @('APIPERU_TOKEN', 'APIPERU_BASE_URL', 'APIPERU_TIMEOUT_MS', 'APIPERU_CACHE_MINUTOS',
                     'LIMITE_CONSULTAS_ANONIMAS', 'LIMITE_CONSULTAS_PERSONAL', 'LIMITE_LOGIN',
                     'DIAS_VIGENCIA_VERIFICACION', 'DIAS_MINIMOS_VENCIMIENTO', 'CATALOGO_POR_PAGINA', 'MAX_LINEAS_PEDIDO')) {
        $v = Get-TaValor $e $k
        if ($v) { $variables[$k] = $v }
    }
    $anteriores = @{}
    foreach ($k in $variables.Keys) {
        $anteriores[$k] = [Environment]::GetEnvironmentVariable($k, 'Process')
        [Environment]::SetEnvironmentVariable($k, $variables[$k], 'Process')
    }
    try {
        # La salida de Node se redirige con cmd.exe y no con -RedirectStandardOutput: con esa
        # opcion Start-Process hereda a Node las tuberias de quien ejecuta el guion, y un programa
        # que lea la salida de iniciar.ps1 (otra consola, un programador de tareas, un IDE) se
        # quedaria esperando hasta que la API se detenga. El PID guardado es el de cmd.exe;
        # detener.ps1 cierra el arbol completo (taskkill /T).
        $lineaCmd = "/d /s /c `"`"$($cfg.NodeExe)`" `"$($cfg.BackendDir)/src/server.js`" 1> `"$($cfg.Registros)/api.log`" 2> `"$($cfg.Registros)/api-error.log`"`""
        $p = Start-Process -FilePath $env:ComSpec -ArgumentList $lineaCmd `
            -WorkingDirectory $cfg.Registros -WindowStyle Hidden -PassThru
    } finally {
        # Las claves no quedan en la sesion de PowerShell de quien ejecuto el guion
        foreach ($k in $anteriores.Keys) { [Environment]::SetEnvironmentVariable($k, $anteriores[$k], 'Process') }
    }
    Write-TaPid $apiPid $p.Id
    if (-not (Wait-TaPuerto $cfg.ApiPuerto 30 '127.0.0.1' $p)) {
        throw "La API no abrio el puerto $($cfg.ApiPuerto). Revise $($cfg.Registros)/api-error.log"
    }
    Write-TaOk "API en http://127.0.0.1:$($cfg.ApiPuerto)/api (PID $($p.Id))"
}

# --- 3. Apache ------------------------------------------------------------------------------
Write-TaPaso 'Apache'
$httpd = "$($cfg.ApacheRaiz)/bin/httpd.exe"
$conf = "$($cfg.Kit)/apache/tienda-agro.conf"
$params = "$($cfg.Registros)/apache-parametros.conf"
$lineas = @(
    '# Generado por iniciar.ps1. No editar: se reescribe en cada arranque.',
    "Define TA_APACHE_RAIZ `"$($cfg.ApacheRaiz)`"",
    "Define TA_IP `"$($cfg.ApacheIp)`"",
    "Define TA_PUERTO `"$($cfg.ApachePuerto)`"",
    "Define TA_NOMBRE `"$($cfg.ApacheNombre)`"",
    "Define TA_DOCROOT `"$($cfg.FrontendOut)`"",
    "Define TA_API `"http://127.0.0.1:$($cfg.ApiPuerto)`"",
    "Define TA_REGISTROS `"$($cfg.Registros)`"",
    "Define TA_MIME `"$($cfg.Kit)/apache/mime.types`""
)
$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllLines($params, [string[]] $lineas, $utf8)
$argumentos = "-f `"$conf`" -C `"Include \`"$params\`"`""

$httpdPid = Join-Path $cfg.Registros 'httpd.pid'
$idPrevio = Get-TaPid $httpdPid
if ((Test-TaProceso $idPrevio) -and (Test-TaPuerto $cfg.ApachePuerto)) {
    Write-TaOk "Apache ya estaba en marcha (PID $idPrevio)"
} else {
    if (Test-TaPuerto $cfg.ApachePuerto) { throw "El puerto $($cfg.ApachePuerto) esta ocupado por otro programa. Cambie APACHE_PUERTO." }
    Remove-Item -LiteralPath $httpdPid -Force -ErrorAction SilentlyContinue
    $prueba = Start-Process -FilePath $httpd -ArgumentList "$argumentos -t" -WindowStyle Hidden -Wait -PassThru `
        -RedirectStandardOutput "$($cfg.Registros)/apache-sintaxis.log" -RedirectStandardError "$($cfg.Registros)/apache-sintaxis-error.log"
    if ($prueba.ExitCode -ne 0) { throw "La configuracion de Apache tiene errores. Revise $($cfg.Registros)/apache-sintaxis-error.log" }
    Write-TaOk 'Sintaxis de tienda-agro.conf correcta (httpd -t)'
    $p = Start-Process -FilePath $httpd -ArgumentList $argumentos -WindowStyle Hidden -PassThru
    $ip = $cfg.ApacheIp; if ($ip -eq '0.0.0.0') { $ip = '127.0.0.1' }
    if (-not (Wait-TaPuerto $cfg.ApachePuerto 30 $ip $p)) {
        throw "Apache no abrio el puerto $($cfg.ApachePuerto). Revise $($cfg.Registros)/apache-error.log"
    }
    if (-not (Test-Path -LiteralPath $httpdPid)) { Write-TaPid $httpdPid $p.Id }
    Write-TaOk "Apache en http://$($cfg.ApacheNombre):$($cfg.ApachePuerto)/ (PID $(Get-TaPid $httpdPid))"
}
Write-TaPaso "Listo. Compruebe con verificar.ps1 y abra http://$($cfg.ApacheNombre):$($cfg.ApachePuerto)/"
