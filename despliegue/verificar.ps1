<#
.SYNOPSIS
  Comprueba el despliegue a traves de Apache: portada, una ruta interna, /api/salud, el 404 de
  la aplicacion, las cabeceras de seguridad y de cache, y el estado de cada proceso.
  Sale con codigo 0 si todo esta bien y 1 si algo fallo.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\verificar.ps1
#>
param([string] $Entorno = '')
. "$PSScriptRoot/_comun.ps1"
$cfg = Get-TaConfig $Entorno
$ip = $cfg.ApacheIp; if ($ip -eq '0.0.0.0') { $ip = '127.0.0.1' }
$base = "http://$($ip):$($cfg.ApachePuerto)"
$resultados = New-Object System.Collections.ArrayList

function Add-TaResultado {
    param([string] $Prueba, [bool] $Bien, [string] $Detalle)
    $null = $resultados.Add([pscustomobject]@{ Prueba = $Prueba; Estado = $(if ($Bien) { 'OK' } else { 'FALLO' }); Detalle = $Detalle })
}

function Get-TaRespuesta {
    # Devuelve estado, cabeceras y cuerpo, tambien para 4xx/5xx (Invoke-WebRequest lanza excepcion).
    param([string] $Url)
    $req = [System.Net.HttpWebRequest]::Create($Url)
    $req.AllowAutoRedirect = $false
    $req.Timeout = 10000
    $req.Headers.Add('Accept-Encoding', 'gzip')
    try { $resp = $req.GetResponse() } catch [System.Net.WebException] {
        if ($_.Exception.Response) { $resp = $_.Exception.Response } else { return [pscustomobject]@{ Estado = 0; Cabeceras = @{}; Cuerpo = $_.Exception.Message; Gzip = $false } }
    }
    # Descompresion manual: asi la cabecera Content-Encoding se conserva y se puede comprobar
    $flujo = $resp.GetResponseStream()
    if ("$($resp.Headers['Content-Encoding'])" -eq 'gzip') {
        $flujo = New-Object System.IO.Compression.GZipStream($flujo, [System.IO.Compression.CompressionMode]::Decompress)
    }
    $lector = New-Object System.IO.StreamReader($flujo, [System.Text.Encoding]::UTF8)
    $cuerpo = $lector.ReadToEnd(); $lector.Close()
    $cab = @{}; foreach ($k in $resp.Headers.AllKeys) { $cab[$k] = $resp.Headers[$k] }
    $r = [pscustomobject]@{ Estado = [int]$resp.StatusCode; Cabeceras = $cab; Cuerpo = $cuerpo; Gzip = ("$($cab['Content-Encoding'])" -eq 'gzip') }
    $resp.Close()
    return $r
}

# --- Procesos ---------------------------------------------------------------------------------
foreach ($par in @(@('Apache', 'httpd.pid', $cfg.ApachePuerto), @('API Node', 'api.pid', $cfg.ApiPuerto))) {
    $id = Get-TaPid (Join-Path $cfg.Registros $par[1])
    $vivo = Test-TaProceso $id
    $abierto = Test-TaPuerto $par[2] $(if ($par[0] -eq 'Apache') { $ip } else { '127.0.0.1' })
    Add-TaResultado "Proceso $($par[0])" ($vivo -and $abierto) "PID $id, puerto $($par[2]) $(if ($abierto) { 'abierto' } else { 'cerrado' })"
}
# HOST: la API debe escuchar solo en el bucle local (no en 0.0.0.0 ni en la IP de la red)
$escucha = @(Get-NetTCPConnection -LocalPort $cfg.ApiPuerto -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $_.LocalAddress } | Sort-Object -Unique)
$soloLocal = $escucha.Count -gt 0 -and @($escucha | Where-Object { $_ -notin @('127.0.0.1', '::1') }).Count -eq 0
Add-TaResultado 'API solo en 127.0.0.1' $soloLocal "escucha en: $(if ($escucha.Count) { $escucha -join ', ' } else { '(nada)' })"
$dbAbierto = Test-TaPuerto $cfg.DbPuerto
if ($cfg.MysqlDatadir) {
    $id = Get-TaPid (Join-Path $cfg.Registros 'mysql.pid')
    Add-TaResultado 'Proceso MySQL propio' ((Test-TaProceso $id) -and $dbAbierto) "PID $id, puerto $($cfg.DbPuerto)"
} else {
    Add-TaResultado 'MySQL (servicio)' $dbAbierto "puerto $($cfg.DbPuerto) $(if ($dbAbierto) { 'abierto' } else { 'cerrado' })"
}

# --- Paginas ----------------------------------------------------------------------------------
$r = Get-TaRespuesta "$base/"
Add-TaResultado 'Portada /' ($r.Estado -eq 200 -and $r.Cuerpo -match '<html') "HTTP $($r.Estado), $($r.Cuerpo.Length) caracteres, gzip=$($r.Gzip)"
Add-TaResultado 'Compresion gzip del HTML' $r.Gzip "Content-Encoding: $($r.Cabeceras['Content-Encoding'])"
Add-TaResultado 'HTML sin cache' ("$($r.Cabeceras['Cache-Control'])" -eq 'no-cache') "Cache-Control: $($r.Cabeceras['Cache-Control'])"
$faltan = @(@('Content-Security-Policy', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy') | Where-Object { -not $r.Cabeceras[$_] })
Add-TaResultado 'Cabeceras de seguridad' ($faltan.Count -eq 0) $(if ($faltan.Count) { "faltan: $($faltan -join ', ')" } else { 'CSP, nosniff, DENY, Referrer-Policy, Permissions-Policy' })
Add-TaResultado 'Sin version de Apache' ("$($r.Cabeceras['Server'])" -eq 'Apache') "Server: $($r.Cabeceras['Server'])"

foreach ($ruta in @('/catalogo/', '/ingresar/')) {
    $r = Get-TaRespuesta "$base$ruta"
    Add-TaResultado "Ruta interna $ruta" ($r.Estado -eq 200 -and $r.Cuerpo -match '<html') "HTTP $($r.Estado)"
}
$r = Get-TaRespuesta "$base/catalogo"
Add-TaResultado 'Sin barra final -> redireccion' ($r.Estado -eq 301 -and "$($r.Cabeceras['Location'])" -match '/catalogo/$') "HTTP $($r.Estado) Location: $($r.Cabeceras['Location'])"

$m = [regex]::Match((Get-TaRespuesta "$base/").Cuerpo, '/_next/static/[^"'' ]+\.js')
if ($m.Success) {
    $r = Get-TaRespuesta "$base$($m.Value)"
    Add-TaResultado 'Recurso /_next/static' ($r.Estado -eq 200 -and "$($r.Cabeceras['Cache-Control'])" -match 'immutable') "HTTP $($r.Estado) Cache-Control: $($r.Cabeceras['Cache-Control'])"
}
$r = Get-TaRespuesta "$base/catalogo/__next.catalogo.__PAGE__.txt"
Add-TaResultado 'Carga RSC de Next (.txt)' ($r.Estado -eq 200) "HTTP $($r.Estado)"

$r = Get-TaRespuesta "$base/no-existe-esta-ruta/"
Add-TaResultado '404 de la aplicacion' ($r.Estado -eq 404 -and $r.Cuerpo -match '<html') "HTTP $($r.Estado)"
Add-TaResultado '404 en espanol' ($r.Cuerpo -match 'No encontramos esta p') $(if ($r.Cuerpo -match 'No encontramos esta p') { 'frontend/app/not-found.js' } else { 'falta el texto de not-found.js: recompile el frontend' })
$r = Get-TaRespuesta "$base/img/productos/pollito-bb-cobb-500.svg"
Add-TaResultado 'Ilustracion de producto' ($r.Estado -eq 200 -and "$($r.Cabeceras['Content-Type'])" -match 'image/svg\+xml') "HTTP $($r.Estado) $($r.Cabeceras['Content-Type'])"

# --- API a traves de Apache ------------------------------------------------------------------
$r = Get-TaRespuesta "$base/api/salud"
Add-TaResultado 'API /api/salud via Apache' ($r.Estado -eq 200 -and $r.Cuerpo -match '"ok"\s*:\s*true') "HTTP $($r.Estado) $($r.Cuerpo)"
Add-TaResultado 'API sin cache' ("$($r.Cabeceras['Cache-Control'])" -eq 'no-store') "Cache-Control: $($r.Cabeceras['Cache-Control'])"
$r = Get-TaRespuesta "$base/api/categorias"
Add-TaResultado 'API con base de datos' ($r.Estado -eq 200) "GET /api/categorias -> HTTP $($r.Estado)"

$resultados | Format-Table -AutoSize -Wrap | Out-String -Width 200 | Write-Host
$fallos = @($resultados | Where-Object { $_.Estado -ne 'OK' }).Count
if ($fallos -gt 0) { Write-Host "$fallos comprobacion(es) fallaron." -ForegroundColor Red; exit 1 }
Write-Host "Todas las comprobaciones son correctas ($($resultados.Count))." -ForegroundColor Green
