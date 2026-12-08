<#
.SYNOPSIS
  Compila la exportacion estatica del frontend para produccion con la API en el MISMO origen
  (NEXT_PUBLIC_API_URL=/api) y comprueba que el resultado no apunte a localhost:4000.

.DESCRIPTION
  NEXT_PUBLIC_API_URL se fija en el proceso de compilacion y tiene prioridad sobre
  frontend/.env.local (Next no sobrescribe variables ya definidas). Se restaura al terminar.
  Requiere haber ejecutado antes "npm install" (o "npm ci") en la carpeta del frontend.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\compilar_frontend.ps1
  powershell -ExecutionPolicy Bypass -File .\compilar_frontend.ps1 -FrontendDir D:/copia/frontend
#>
param(
    [string] $FrontendDir = '',
    [string] $ApiUrl = '/api'
)
. "$PSScriptRoot/_comun.ps1"
if (-not $FrontendDir) { $FrontendDir = Join-Path $PSScriptRoot '..\frontend' }
$FrontendDir = ([System.IO.Path]::GetFullPath($FrontendDir)).Replace('\', '/')
$next = "$FrontendDir/node_modules/next/dist/bin/next"
if (-not (Test-Path -LiteralPath $next)) { throw "No existe $next. Ejecute antes: cd $FrontendDir; npm ci" }

Write-TaPaso "Compilando $FrontendDir con NEXT_PUBLIC_API_URL=$ApiUrl"
$anterior = @{ api = $env:NEXT_PUBLIC_API_URL; tel = $env:NEXT_TELEMETRY_DISABLED }
$env:NEXT_PUBLIC_API_URL = $ApiUrl
$env:NEXT_TELEMETRY_DISABLED = '1'
Push-Location $FrontendDir
try {
    $ErrorActionPreference = 'Continue'
    & node $next build
    $codigo = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
} finally {
    Pop-Location
    $env:NEXT_PUBLIC_API_URL = $anterior.api
    $env:NEXT_TELEMETRY_DISABLED = $anterior.tel
}
if ($codigo -ne 0) { throw "next build termino con codigo $codigo" }

Write-TaPaso 'Comprobando la exportacion'
$out = "$FrontendDir/out"
if (-not (Test-Path -LiteralPath "$out/index.html")) { throw "No se genero $out/index.html" }
$js = Get-ChildItem -LiteralPath "$out/_next/static" -Recurse -Filter '*.js'
$viejo = @($js | Select-String -SimpleMatch 'localhost:4000' -List)
if ($viejo.Count -gt 0) { throw "La exportacion aun apunta a localhost:4000 ($($viejo.Count) archivos)." }
$conApi = @($js | Select-String -SimpleMatch "`"$ApiUrl`"" -List)
if ($conApi.Count -eq 0) { throw "No se encontro `"$ApiUrl`" en los scripts compilados: revise NEXT_PUBLIC_API_URL." }
Write-TaOk "out/ lista: la interfaz llama a $ApiUrl (mismo origen) en $($conApi.Count) archivo(s)"
