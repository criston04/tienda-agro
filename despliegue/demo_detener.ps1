<#
.SYNOPSIS
  Detiene la demostracion iniciada con demo.ps1: Apache, API, MySQL de la demo y json.pe simulado.
  Los datos de la demo (mysql-demo) se conservan. Solo detiene procesos que la demo inicio (por PID).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\demo_detener.ps1
#>
. "$PSScriptRoot/_comun.ps1"
$entornoDemo = "$PSScriptRoot/.env.demo"
$mockPuerto = 8787
if (-not (Test-Path -LiteralPath $entornoDemo)) { Write-TaOk 'No hay .env.demo: la demostracion nunca se inicio.'; exit 0 }
$cfg = Get-TaConfig $entornoDemo

$global:LASTEXITCODE = 0   # detener.ps1 solo fija el codigo si algo falla
& "$PSScriptRoot/detener.ps1" -Entorno $entornoDemo
$codigo = $LASTEXITCODE

Write-TaPaso 'json.pe simulado'
$mockPid = Join-Path $cfg.Registros 'mock.pid'
$id = Get-TaPid $mockPid
if (Test-TaProceso $id) {
    $null = & taskkill /PID $id /T /F 2>&1
    Start-Sleep -Milliseconds 500
    if (Test-TaProceso $id) { Write-TaAviso "El simulador (PID $id) sigue activo" } else { Write-TaOk "Simulador detenido (PID $id)" }
} else { Write-TaOk 'El simulador no estaba en marcha' }
Remove-Item -LiteralPath $mockPid -Force -ErrorAction SilentlyContinue
if (Test-TaPuerto $mockPuerto) { Write-TaAviso "El puerto $mockPuerto sigue ocupado"; $codigo = 1 } else { Write-TaOk "Puerto $mockPuerto libre" }
if ($codigo -ne 0) { exit 1 }
