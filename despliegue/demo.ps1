<#
.SYNOPSIS
  Deja la tienda lista para la EXPOSICION con un solo comando, en esta maquina y sin internet.

.DESCRIPTION
  1. Crea (la primera vez) .env.demo: entorno propio de la demostracion, separado de .env.produccion.
  2. Compila el frontend con la API en /api si out/ no esta compilado asi (o con -Compilar).
  3. MySQL PROPIO de la demo (carpeta mysql-demo, puerto 3317, solo 127.0.0.1) con schema.sql y
     datos_ejemplo.sql, y la cuenta tienda_agro_app con permisos minimos (preparar_bd.ps1).
  4. json.pe SIMULADO en 127.0.0.1:8787 (backend/test/mock/mock-json-pe.js): no depende de internet
     ni gasta consultas. La API lo usa via APIPERU_BASE_URL.
  5. API y Apache (puerto 8080) con iniciar.ps1, igual que en produccion.
  6. Cuentas del personal admin@demo.pe y vendedor@demo.pe con claves NUEVAS al azar en cada
     arranque (backend/scripts/cuentas-demo.js). Las claves SOLO se muestran en esta consola.
  7. verificar.ps1 (todas las comprobaciones a traves de Apache).
  Para detener todo: demo_detener.ps1. Los datos de la demo se conservan entre arranques; con
  -Reiniciar se borra la base de la demo (solo la carpeta mysql-demo) y se crea de nuevo.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\demo.ps1
  powershell -ExecutionPolicy Bypass -File .\demo.ps1 -Reiniciar      # base de ejemplo nueva (dia de la exposicion)
#>
param(
    [switch] $Reiniciar,
    [switch] $Compilar,
    [int] $ApachePuerto = 8080
)
. "$PSScriptRoot/_comun.ps1"
$kit = ($PSScriptRoot).Replace('\', '/')
$entornoDemo = "$kit/.env.demo"
$mockPuerto = 8787
$inicio = Get-Date

# --- 1. Entorno de la demostracion ---------------------------------------------------------
Write-TaPaso 'Entorno de la demostracion (.env.demo)'
if (-not (Test-Path -LiteralPath $entornoDemo)) {
    $lineas = @(
        '# Generado por demo.ps1. NO se versiona: preparar_bd.ps1 escribe aqui claves al azar.',
        '# Entorno SOLO para la exposicion: base propia, json.pe simulado y registros aparte.',
        'REGISTROS_DIR=registros-demo',
        'MYSQL_DATADIR=mysql-demo',
        'DB_HOST=127.0.0.1',
        'DB_PORT=3317',
        'DB_NAME=tienda_agro',
        'DB_USER=tienda_agro_app',
        'DB_PASSWORD=',
        'PORT=4000',
        'HOST=127.0.0.1',
        'APACHE_IP=127.0.0.1',
        "APACHE_PUERTO=$ApachePuerto",
        'APACHE_NOMBRE=localhost',
        "FRONTEND_ORIGIN=http://localhost:$ApachePuerto",
        'JWT_SECRET=',
        'JWT_EXPIRES_IN=8h',
        "APIPERU_BASE_URL=http://127.0.0.1:$mockPuerto/api",
        'APIPERU_TOKEN=token-demo-simulado',
        'APIPERU_TIMEOUT_MS=2500'
    )
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllLines($entornoDemo, [string[]] $lineas, $utf8)
    Protect-TaArchivo $entornoDemo
    Write-TaOk 'Creado .env.demo'
} else {
    Set-TaValorEntorno $entornoDemo 'APACHE_PUERTO' "$ApachePuerto"
    Set-TaValorEntorno $entornoDemo 'FRONTEND_ORIGIN' "http://localhost:$ApachePuerto"
    Write-TaOk '.env.demo existente (se conservan sus claves)'
}
$cfg = Get-TaConfig $entornoDemo

foreach ($f in @("$($cfg.BackendDir)/node_modules/express", "$($cfg.ApacheRaiz)/bin/httpd.exe", "$($cfg.MysqlBin)/mysqld.exe")) {
    if (-not (Test-Path -LiteralPath $f)) { throw "No existe $f (ver DESPLIEGUE.md, seccion 3: requisitos y npm ci en backend/)." }
}
if (-not (Get-Command $cfg.NodeExe -ErrorAction SilentlyContinue)) { throw "No se encuentra Node.js ($($cfg.NodeExe)) en el PATH." }

if ($Reiniciar) {
    Write-TaPaso 'Reinicio de la base de la demostracion'
    & "$kit/demo_detener.ps1"
    if ($cfg.MysqlDatadir -notmatch '/mysql-demo$') { throw "MYSQL_DATADIR inesperado ($($cfg.MysqlDatadir)): no se borra." }
    if (Test-Path -LiteralPath $cfg.MysqlDatadir) {
        Remove-Item -LiteralPath $cfg.MysqlDatadir -Recurse -Force
        Write-TaOk "Base anterior de la demo eliminada ($($cfg.MysqlDatadir))"
    }
    Remove-Item -LiteralPath "$($cfg.Registros)/base-creada.txt" -Force -ErrorAction SilentlyContinue
}

# --- 2. Frontend compilado para el mismo origen (/api) ------------------------------------
Write-TaPaso 'Frontend (exportacion estatica con la API en /api)'
$out = $cfg.FrontendOut
$listo = $false
if ((-not $Compilar) -and (Test-Path -LiteralPath "$out/index.html") -and (Test-Path -LiteralPath "$out/404.html")) {
    $js = Get-ChildItem -LiteralPath "$out/_next/static" -Recurse -Filter '*.js'
    $viejo = @($js | Select-String -SimpleMatch 'localhost:4000' -List).Count
    $conApi = @($js | Select-String -SimpleMatch '"/api"' -List).Count
    $con404 = (Get-Content -LiteralPath "$out/404.html" -Raw -Encoding UTF8) -match 'No encontramos esta p'
    $listo = ($viejo -eq 0 -and $conApi -gt 0 -and $con404)
}
if ($listo) { Write-TaOk 'frontend/out sirve para Apache: la interfaz llama a /api (mismo origen)' }
else {
    Write-TaAviso 'frontend/out no esta compilado para Apache (o se pidio -Compilar): se compila ahora (1 a 2 minutos).'
    & "$kit/compilar_frontend.ps1"
}

# --- 3. Base de datos propia con los datos de ejemplo --------------------------------------
Write-TaPaso 'MySQL de la demostracion'
$marca = "$($cfg.Registros)/base-creada.txt"
if (-not (Test-Path -LiteralPath "$($cfg.MysqlDatadir)/mysql")) {
    & "$kit/preparar_bd.ps1" -Entorno $entornoDemo -DatosEjemplo
    [System.IO.File]::WriteAllText($marca, (Get-Date -Format 'yyyy-MM-dd'))
    $cfg = Get-TaConfig $entornoDemo
} else {
    $null = Start-TaMysqlPropio $cfg
    $creada = if (Test-Path -LiteralPath $marca) { (Get-Content -LiteralPath $marca -Raw).Trim() } else { '?' }
    if ($creada -ne (Get-Date -Format 'yyyy-MM-dd')) {
        Write-TaAviso "La base de la demo se creo el $creada. Los lotes y vencimientos de ejemplo dependen de la fecha: para la exposicion use -Reiniciar."
    } else { Write-TaOk "Base de la demo creada hoy ($creada); se conservan los datos" }
}

# --- 4. json.pe simulado -------------------------------------------------------------------
Write-TaPaso "json.pe simulado (127.0.0.1:$mockPuerto)"
$mockPid = "$($cfg.Registros)/mock.pid"
$idMock = Get-TaPid $mockPid
if ((Test-TaProceso $idMock) -and (Test-TaPuerto $mockPuerto)) {
    Write-TaOk "Ya estaba en marcha (PID $idMock)"
} else {
    if (Test-TaPuerto $mockPuerto) { throw "El puerto $mockPuerto esta ocupado por otro programa (quizas 'npm run mock'). Detengalo." }
    $anterior = $env:MOCK_PORT
    $env:MOCK_PORT = "$mockPuerto"
    try {
        $lineaCmd = "/d /s /c `"`"$($cfg.NodeExe)`" `"$($cfg.BackendDir)/test/mock/mock-json-pe.js`" 1> `"$($cfg.Registros)/mock.log`" 2> `"$($cfg.Registros)/mock-error.log`"`""
        $p = Start-Process -FilePath $env:ComSpec -ArgumentList $lineaCmd -WorkingDirectory $cfg.Registros -WindowStyle Hidden -PassThru
    } finally { $env:MOCK_PORT = $anterior }
    Write-TaPid $mockPid $p.Id
    if (-not (Wait-TaPuerto $mockPuerto 20 '127.0.0.1' $p)) { throw "El simulador no abrio el puerto $mockPuerto. Revise $($cfg.Registros)/mock-error.log" }
    Write-TaOk "json.pe simulado en http://127.0.0.1:$mockPuerto/api (PID $($p.Id))"
}

# --- 5. API y Apache -----------------------------------------------------------------------
& "$kit/iniciar.ps1" -Entorno $entornoDemo

# --- 6. Cuentas del personal (claves nuevas, solo en esta consola) -------------------------
Write-TaPaso 'Cuentas de demostracion del personal'
$e = $cfg.Entorno
$variables = @{
    DB_HOST = $cfg.DbHost; DB_PORT = "$($cfg.DbPuerto)"; DB_USER = $cfg.DbUsuario
    DB_PASSWORD = (Get-TaValor $e 'DB_PASSWORD'); DB_NAME = $cfg.DbNombre
}
$anteriores = @{}
foreach ($k in $variables.Keys) {
    $anteriores[$k] = [Environment]::GetEnvironmentVariable($k, 'Process')
    [Environment]::SetEnvironmentVariable($k, $variables[$k], 'Process')
}
Push-Location $cfg.Registros   # sin backend/.env de desarrollo
try {
    $ErrorActionPreference = 'Continue'
    & $cfg.NodeExe "$($cfg.BackendDir)/scripts/cuentas-demo.js" --demo
    $codigoCuentas = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
} finally {
    Pop-Location
    foreach ($k in $anteriores.Keys) { [Environment]::SetEnvironmentVariable($k, $anteriores[$k], 'Process') }
}
if ($codigoCuentas -ne 0) { throw 'No se pudieron preparar las cuentas de demostracion.' }

# --- 7. Verificacion -----------------------------------------------------------------------
Write-TaPaso 'Verificacion a traves de Apache'
$global:LASTEXITCODE = 0
& "$kit/verificar.ps1" -Entorno $entornoDemo
$codigoVerificar = $LASTEXITCODE

$segundos = [int]((Get-Date) - $inicio).TotalSeconds
Write-Host ''
Write-Host '=================================================================================' -ForegroundColor Green
Write-Host " Tienda lista para la exposicion ($segundos s): http://localhost:$($cfg.ApachePuerto)/" -ForegroundColor Green
Write-Host '=================================================================================' -ForegroundColor Green
Write-Host ' Personal: admin@demo.pe (ADMIN) y vendedor@demo.pe (VENDEDOR), claves de arriba ([demo]).'
Write-Host ' Clientes: se registran en vivo desde "Crear mi cuenta" o en el panel (mostrador).'
Write-Host ' json.pe SIMULADO (sin internet): DNI 12345678 (encontrado), 87654321 (no existe);'
Write-Host '   RUC 20552103816 (SUSPENSION TEMPORAL: RN09 impide confirmar), 20000000028 (servicio caido -> registro manual).'
Write-Host " Registros: $($cfg.Registros)   Detener: .\demo_detener.ps1"
if ($codigoVerificar -ne 0) { Write-TaAviso 'Alguna comprobacion fallo: revise la tabla de verificar.ps1.'; exit 1 }
