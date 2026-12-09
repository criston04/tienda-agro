<#
.SYNOPSIS
  Crea el primer administrador (o un vendedor) con backend/scripts/crear-usuario.js
  ("npm run crear-usuario") usando la base y la cuenta de .env.produccion.

.DESCRIPTION
  La contrasena se pide por teclado (o se toma de NUEVO_USUARIO_PASSWORD si ya esta definida),
  se entrega solo al proceso hijo y no se guarda en ningun archivo ni en el historial.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\crear_admin.ps1 -Email admin@tienda.pe -Nombre "Administrador General"
#>
param(
    [Parameter(Mandatory)] [string] $Email,
    [Parameter(Mandatory)] [string] $Nombre,
    [ValidateSet('ADMIN', 'VENDEDOR')] [string] $Rol = 'ADMIN',
    [string] $Entorno = ''
)
. "$PSScriptRoot/_comun.ps1"
$cfg = Get-TaConfig $Entorno
$e = $cfg.Entorno
if (-not (Get-TaValor $e 'DB_PASSWORD')) { throw 'DB_PASSWORD vacio: ejecute antes preparar_bd.ps1.' }

$clave = $env:NUEVO_USUARIO_PASSWORD
if (-not $clave) {
    $s1 = Read-Host 'Contrasena del nuevo usuario (min. 8)' -AsSecureString
    $s2 = Read-Host 'Repita la contrasena' -AsSecureString
    $a = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s1))
    $b = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s2))
    if ($a -ne $b) { throw 'Las contrasenas no coinciden.' }
    $clave = $a
}

$variables = @{
    DB_HOST = $cfg.DbHost; DB_PORT = "$($cfg.DbPuerto)"; DB_USER = $cfg.DbUsuario
    DB_PASSWORD = (Get-TaValor $e 'DB_PASSWORD'); DB_NAME = $cfg.DbNombre; NUEVO_USUARIO_PASSWORD = $clave
}
$anteriores = @{}
foreach ($k in $variables.Keys) {
    $anteriores[$k] = [Environment]::GetEnvironmentVariable($k, 'Process')
    [Environment]::SetEnvironmentVariable($k, $variables[$k], 'Process')
}
# Directorio de trabajo = registros: asi un backend/.env de desarrollo no interfiere.
Push-Location $cfg.Registros
try {
    $ErrorActionPreference = 'Continue'
    & $cfg.NodeExe "$($cfg.BackendDir)/scripts/crear-usuario.js" $Email $Nombre $Rol
    $codigo = $LASTEXITCODE
} finally {
    Pop-Location
    foreach ($k in $anteriores.Keys) { [Environment]::SetEnvironmentVariable($k, $anteriores[$k], 'Process') }
}
exit $codigo
