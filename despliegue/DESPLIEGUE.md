# Despliegue de la tienda agropecuaria con Apache (Sprint N+1)

Esta guía explica cómo poner en producción el sistema en **una sola máquina Windows** (la de la
demostración): Apache HTTP Server 2.4 delante, la API Node/Express detrás y MySQL 8.4 como base de
datos. Todos los guiones están en esta carpeta (`tienda-agro/despliegue/`, versionada con el
proyecto) y se probaron de verdad el 7 de diciembre de 2026 (ver la sección 12). Para la
**exposición** basta un solo comando, `demo.ps1` (sección 13).

## 1. Arquitectura de despliegue

```
                         Máquina Windows de la demostración
 ┌──────────────┐  HTTP   ┌──────────────────────────────────────────────────────────────┐
 │  Navegador   │ ──────► │ Apache 2.4  (APACHE_IP:APACHE_PUERTO, por omisión :8080)     │
 │ (mismo       │ ◄────── │  ├─ /            → archivos de frontend/out (exportación     │
 │  origen)     │         │  │                 estática de Next: HTML, JS, CSS, imágenes)│
 └──────────────┘         │  └─ /api/...     → proxy inverso ──┐                         │
                          │                                    ▼                         │
                          │                 API Node/Express (127.0.0.1:PORT, :4000)     │
                          │                    │                     │                   │
                          │                    ▼                     ▼  HTTPS (saliente)  │
                          │      MySQL 8.4 (127.0.0.1:DB_PORT,     json.pe (RUC/DNI)     │
                          │      :3306) cuenta tienda_agro_app     (solo desde la API)   │
                          └──────────────────────────────────────────────────────────────┘
```

- El navegador **solo** habla con Apache. La API y MySQL no se publican: los clientes no tienen
  que conocer sus puertos.
- El token de json.pe vive en el proceso de la API; nunca llega al navegador.

| Pieza | Programa | Puerto | Quién lo inicia |
|---|---|---|---|
| Servidor web y proxy | `C:/xampp/apache/bin/httpd.exe -f apache/tienda-agro.conf` | 8080 | `iniciar.ps1` |
| API | `node backend/src/server.js` | 4000 (solo 127.0.0.1: variable `HOST`) | `iniciar.ps1` |
| Base de datos | MySQL 8.4 (servicio de Laragon, o una instancia propia) | 3306 | servicio, o `iniciar.ps1` si se usa `MYSQL_DATADIR` |

## 2. Contenido del kit

| Archivo | Para qué sirve |
|---|---|
| `apache/tienda-agro.conf` | Configuración **autónoma** de Apache (no usa el `httpd.conf` de XAMPP). Todo parametrizado con `Define` |
| `apache/mime.types` | Tipos MIME propios del kit |
| `.env.produccion.example` | Plantilla del entorno de producción. Se copia como `.env.produccion` (no se versiona) |
| `preparar_bd.ps1` | Crea la base (`schema.sql` y, opcionalmente, `datos_ejemplo.sql`) y el usuario de aplicación con permisos mínimos y clave al azar |
| `compilar_frontend.ps1` | Compila el frontend con `NEXT_PUBLIC_API_URL=/api` y comprueba el resultado |
| `crear_admin.ps1` | Crea el primer administrador con `npm run crear-usuario` (script `backend/scripts/crear-usuario.js`) |
| `iniciar.ps1` / `detener.ps1` | Arrancan y detienen (por PID) MySQL propio, API y Apache |
| `verificar.ps1` | 20 comprobaciones a través de Apache: páginas, API, 404 en español, ilustraciones, cabeceras, caché, procesos y que la API escuche solo en 127.0.0.1 |
| `demo.ps1` / `demo_detener.ps1` | **Exposición con un solo comando**: MySQL propio con datos de ejemplo, json.pe simulado, API, Apache en 8080 y cuentas del personal (sección 13) |
| `respaldar_bd.ps1` | Respaldo con `mysqldump` |
| `_comun.ps1` | Funciones compartidas por los guiones |
| `.gitignore` | Excluye `.env.produccion`, `registros/`, `respaldos/`, `mysql-datos/` y, de la demo, `.env.demo`, `registros-demo/` y `mysql-demo/` (la plantilla `.env.produccion.example` sí se versiona) |

Los guiones **no contienen secretos**: los generan al azar (`DB_PASSWORD`, `JWT_SECRET`) o los
leen de `.env.produccion`, que queda legible solo por el usuario de Windows que lo creó.

## 3. Requisitos

| Requisito | Versión probada | Dónde |
|---|---|---|
| Windows 10/11 | Windows 11 | — |
| Apache HTTP Server 2.4 (Apache Lounge, Win64) | 2.4.58 | `C:/xampp/apache` (solo se usan `bin/` y `modules/`) |
| Node.js | 24 (mínimo 20.12) | en el `PATH` (o `NODE_EXE` en `.env.produccion`) |
| MySQL | 8.4.3 | `C:/laragon/bin/mysql/mysql-8.4.3-winx64` |
| Dependencias del proyecto | — | `npm ci` en `backend/` y en `frontend/` |

Todos los comandos se ejecutan en **PowerShell**, desde `tienda-agro/despliegue`. Si la política
de ejecución bloquea los guiones, use `powershell -ExecutionPolicy Bypass -File .\guion.ps1`.

## 4. Paso a paso (primera instalación)

### 4.0 Dependencias del backend

El kit ya está en `tienda-agro/despliegue` (junto a `backend` y `frontend`): los guiones buscan el
proyecto en la carpeta padre, así que basta clonar el repositorio. Instale las dependencias de la
API (cambie `C:\ruta\a` por la ubicación real):

```powershell
cd C:\ruta\a\tienda-agro\backend
npm ci --omit=dev
cd ..\despliegue
```

`npm ci` en `backend/` instala las dependencias de la API (lo necesitan `iniciar.ps1` y
`crear_admin.ps1`). Desde aquí, todos los comandos se ejecutan en `tienda-agro\despliegue`.

### 4.1 Archivo de entorno

```powershell
copy .env.produccion.example .env.produccion
notepad .env.produccion
```

Revise sobre todo `APACHE_PUERTO`, `PORT`, `DB_PORT`, `MYSQL_BIN` y, si se dispone de él,
`APIPERU_TOKEN` (sin token, el registro de clientes funciona en modo manual). Deje vacíos
`DB_PASSWORD` y `JWT_SECRET`: los genera el paso siguiente. `HOST=127.0.0.1` (interfaz de escucha
de la API) no se cambia: detrás de Apache la API no debe publicarse en la red.

### 4.2 Base de datos

Con el MySQL ya instalado (servicio de Laragon en 3306):

```powershell
.\preparar_bd.ps1 -DatosEjemplo        # pide la clave de root de MySQL (no se guarda)
```

El guion:

1. carga `backend/database/schema.sql` (y `datos_ejemplo.sql` con `-DatosEjemplo`); si la base
   ya existe, no la toca;
2. crea `tienda_agro_app@localhost` con los permisos **tabla por tabla** de la sección «PERMISOS»
   de `schema.sql` (las bitácoras `consulta_api`, `historial_pedido` y `movimiento_inventario` son
   de solo inserción) y una clave de 24 bytes al azar, que escribe **solo** en `.env.produccion`;
3. genera `JWT_SECRET` (48 bytes al azar) si está vacío;
4. comprueba que la cuenta de la aplicación se conecta.

La clave de root también puede venir de la variable `MYSQL_ADMIN_PASSWORD`. Volver a ejecutar el
guion es seguro: no recarga el esquema, mantiene la clave existente y reaplica los permisos.

**MySQL propio (opcional).** Si en la máquina no hay un MySQL en servicio, defina
`MYSQL_DATADIR=mysql-datos` (y un `DB_PORT` libre). `preparar_bd.ps1` inicializa la carpeta con
`mysqld --initialize-insecure` (root sin clave, escuchando solo en 127.0.0.1, sin X Protocol) y
`iniciar.ps1` / `detener.ps1` lo arrancan y lo detienen (con `mysqladmin shutdown`). Para volver a
ejecutar `preparar_bd.ps1` sobre esa instancia, añada `-AdminSinClave`. Al terminar,
`preparar_bd.ps1` deja ese MySQL en marcha; `iniciar.ps1` lo reconoce y lo reutiliza.

### 4.3 Compilar el frontend para producción (API en el mismo origen)

La interfaz lee la dirección de la API de `NEXT_PUBLIC_API_URL` **al compilar** (queda escrita en
los `.js`). En desarrollo vale `http://localhost:4000/api`; detrás de Apache debe ser la ruta
relativa `/api`:

```powershell
cd ..\frontend; npm ci; cd ..\despliegue
.\compilar_frontend.ps1
```

Equivale a `$env:NEXT_PUBLIC_API_URL="/api"; npm run build` en `frontend/`, y además comprueba
que en `frontend/out/_next/static` ya no quede `localhost:4000` y sí aparezca `"/api"`. La
variable del proceso tiene prioridad sobre `frontend/.env.local`, que no hace falta modificar.

**Una sola exportación para Apache y para `npm run demo` (desde el cierre).** Si
`NEXT_PUBLIC_API_URL` no está definida, la interfaz decide la dirección en el navegador
(`frontend/lib/direccionApi.js`): servida por Apache (puerto 8080 o cualquier otro que no sea el
3000) llama a `/api` en el mismo origen; servida en el puerto 3000 (`npm run dev`, o `frontend/out`
con un servidor estático junto a `npm run demo`) llama a `http://<equipo>:4000/api`. Por eso un
`npm run build` normal ya sirve detrás de Apache y `demo.ps1` no necesita recompilar. Excepción: si
publica Apache en el puerto 3000, compile con `compilar_frontend.ps1` (fija `/api`).

> **No compile desde Git Bash** con `NEXT_PUBLIC_API_URL=/api npm run build`: Git Bash convierte
> `/api` en `C:/Program Files/Git/api` y la tienda queda llamando a esa ruta (comprobado:
> `final-trabajo/despliegue/evidencia/00-error-gitbash-convierte-api.log`). Use PowerShell o `MSYS_NO_PATHCONV=1`.

### 4.4 Arrancar

```powershell
.\iniciar.ps1
```

Orden: MySQL (o comprobación de que responde) → API → Apache. Para la API, el guion pasa las
variables de `.env.produccion` (`NODE_ENV=production`, `PORT`, `HOST`, `DB_*`, `JWT_*`, `APIPERU_*`,
`FRONTEND_ORIGIN`…) **solo al proceso de Node**, y la ejecuta con `registros/` como directorio de
trabajo, de modo que un `backend/.env` de desarrollo no se mezcla con producción. Antes de iniciar
Apache valida la sintaxis (`httpd -t`). Los PID quedan en `registros/*.pid` (el de la API es el
del `cmd.exe` que la lanza y redirige su salida a `registros/api.log` y `registros/api-error.log`;
`detener.ps1` cierra el árbol completo).

### 4.5 Crear el primer administrador

```powershell
.\crear_admin.ps1 -Email admin@tienda.pe -Nombre "Administrador General"
```

Pide la contraseña dos veces (mínimo 8 caracteres) y ejecuta `backend/scripts/crear-usuario.js`
(`npm run crear-usuario -- <email> "<nombre>" ADMIN`) contra la base de producción. Para un
vendedor: `-Rol VENDEDOR`. La contraseña no se guarda en ningún archivo.

### 4.6 Verificar

```powershell
.\verificar.ps1
```

Comprueba, a través de Apache: `/`, `/catalogo/` e `/ingresar/` (200 con HTML), la redirección
`/catalogo` → `/catalogo/`, un recurso de `/_next/static` (caché de un año), una carga RSC de Next,
el 404 de la aplicación (y que esté en español), una ilustración de producto (`image/svg+xml`),
`/api/salud` y `/api/categorias` (proxy y base de datos), las cabeceras de seguridad, la compresión
gzip, que cada proceso (PID) esté vivo con su puerto abierto y que la API escuche **solo** en
127.0.0.1 (`Get-NetTCPConnection`). Son 20 comprobaciones; termina con código 0 si todo está bien. Después abra **http://localhost:8080/** e ingrese con el administrador.

### 4.7 Detener

```powershell
.\detener.ps1
```

Detiene Apache y la API por PID (`taskkill /T`), el MySQL propio con `mysqladmin shutdown` (el de
servicio no se toca) y confirma que los puertos quedaron libres. No cierra procesos que el kit no
inició.

## 5. Qué hace `apache/tienda-agro.conf`

| Bloque | Detalle |
|---|---|
| Parámetros | `TA_APACHE_RAIZ`, `TA_IP`, `TA_PUERTO`, `TA_NOMBRE`, `TA_DOCROOT`, `TA_API`, `TA_REGISTROS`, `TA_MIME`. Cada uno tiene un valor por omisión dentro de `<IfDefine !X>`; `iniciar.ps1` genera `registros/apache-parametros.conf` con los valores reales y arranca `httpd.exe -f tienda-agro.conf -C "Include …/apache-parametros.conf"`. La misma configuración sirve para la prueba y para producción |
| Módulos | Solo 11: `authz_core`, `dir`, `mime`, `log_config`, `rewrite`, `headers`, `setenvif`, `filter`, `deflate`, `proxy`, `proxy_http` |
| Archivos | Todo denegado (`<Directory />`) salvo `TA_DOCROOT`; sin listados de carpetas; archivos ocultos (`.env`, `.git`…) → 403 |
| Rutas de Next | `DirectoryIndex index.html` y `DirectorySlash On`: `/catalogo/` sirve `catalogo/index.html` y `/catalogo` redirige (301) a `/catalogo/` (`trailingSlash: true`) |
| Cargas RSC | Next 16 pide `/panel/clientes/__next.panel.clientes.__PAGE__.txt` pero exporta `/panel/clientes/__next.panel/clientes/__PAGE__.txt`. Una regla `mod_rewrite` con `[N]` cambia los puntos por barras solo si el archivo pedido no existe. Sin ella, cada precarga de enlace termina en 404 |
| 404 | `ErrorDocument 404 /404.html`: página «No encontramos esta página» propia, en español y con el estilo de la tienda (`frontend/app/not-found.js`, exportada por Next), con estado 404 |
| Proxy | `ProxyPass /api/ http://127.0.0.1:4000/api/` y `ProxyPassReverse`; `ProxyPreserveHost On`, `X-Forwarded-For/Host/Server` y `X-Forwarded-Proto`; tiempo máximo 15 s. La API confía solo en el proxy del bucle local (`trust proxy = loopback`): toma la IP real del cliente del último `X-Forwarded-For` que añade Apache |
| Seguridad | `Content-Security-Policy` (`default-src 'self'`, `connect-src 'self'`, `frame-ancestors 'none'`…), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`; `ServerTokens Prod`, `ServerSignature Off`, `TraceEnable Off`, cuerpo máximo de 1 MiB. Las cabeceras que la API ya envía no se duplican (`Header onsuccess unset` + `Header always set`) |
| Caché | `/_next/static/` (nombres con huella): `public, max-age=31536000, immutable`; HTML y `.txt`: `no-cache` (siempre se revalida, así una versión nueva se ve al instante); `/img/`: un día; `/api/`: `no-store` |
| Compresión | gzip para HTML, texto, CSS, JS, JSON y SVG; **no** para `/api/` (respuestas con datos personales y tokens: se evita el riesgo tipo BREACH) |
| Registros | `registros/apache-acceso.log` (con tiempo de respuesta `%D`), `registros/apache-error.log`, `registros/httpd.pid` |

`script-src` incluye `'unsafe-inline'` porque la exportación de Next inserta scripts en línea
(`self.__next_f.push`). Si más adelante se añaden fuentes, imágenes o servicios externos, hay que
agregarlos a la CSP.

## 6. Actualizar a una versión nueva

```powershell
.\respaldar_bd.ps1                         # 1. respaldo antes de tocar nada
git pull                                   # 2. código nuevo (desde tienda-agro/)
cd ..\backend; npm ci --omit=dev; cd ..\despliegue
.\compilar_frontend.ps1                    # 3. nueva exportación con /api
#   4. si la versión trae cambios de esquema, aplicar SOLO el script de migración
#      correspondiente con un usuario administrador (schema.sql no se re-ejecuta sobre datos)
.\preparar_bd.ps1                          # 5. reaplica permisos (por si hay tablas nuevas)
.\detener.ps1; .\iniciar.ps1; .\verificar.ps1
```

`preparar_bd.ps1` avisa si encuentra una tabla sin permiso definido en el kit: en ese caso, añada
la tabla al diccionario `$permisos` del guion con los permisos mínimos que la API necesite. Como el
HTML se sirve con `no-cache` y los `.js` llevan huella en el nombre, los navegadores toman la
versión nueva sin borrar la caché. Para volver atrás: restaurar el respaldo y la versión anterior
del código (`git checkout <etiqueta>`), compilar e iniciar.

## 7. Respaldo y restauración de la base

```powershell
.\respaldar_bd.ps1                                  # respaldos/tienda_agro_AAAAMMDD-HHMMSS.sql
```

Usa `mysqldump --single-transaction --no-tablespaces --skip-triggers --databases tienda_agro` con la
cuenta de la aplicación (basta `SELECT`; `--single-transaction` da una copia coherente sin bloquear
la tienda). El archivo contiene datos personales (Ley N.° 29733): queda legible solo por el usuario
actual y no debe subirse al repositorio ni a una nube pública. Recomendación: un respaldo diario
con el Programador de tareas y una copia fuera de la máquina.

Restaurar (con un administrador de MySQL, en una base vacía o tras eliminar la actual):

```powershell
cmd /c "C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysql.exe -u root -p < respaldos\tienda_agro_AAAAMMDD-HHMMSS.sql"
.\preparar_bd.ps1        # vuelve a asignar los permisos de tienda_agro_app
```

## 8. Problemas frecuentes

| Síntoma | Causa probable | Solución |
|---|---|---|
| `No se puede cargar … la ejecución de scripts está deshabilitada` | Política de ejecución de PowerShell | `powershell -ExecutionPolicy Bypass -File .\iniciar.ps1` |
| `El puerto 8080 está ocupado por otro programa` | Otro Apache (p. ej. el de XAMPP), IIS o Skype | `netstat -ano \| findstr :8080`, detener ese programa o cambiar `APACHE_PUERTO` (y `FRONTEND_ORIGIN`) |
| La página carga, pero el catálogo dice que no hay conexión | La exportación se compiló con `http://localhost:4000/api` | `.\compilar_frontend.ps1`; la CSP (`connect-src 'self'`) bloquea a propósito cualquier otro origen |
| Las llamadas van a `/C:/Program Files/Git/api/...` | Se compiló desde Git Bash | Compilar desde PowerShell (sección 4.3) |
| `502 Bad Gateway` o `503` en `/api/...` | La API no está en marcha o se cayó | `registros/api-error.log`; `.\detener.ps1; .\iniciar.ps1` |
| La API termina con «Falta JWT_SECRET» o «No se pudo conectar a MySQL» | `.env.produccion` incompleto o MySQL detenido | `.\preparar_bd.ps1`; comprobar el servicio MySQL y `DB_PORT` |
| `Access denied for user 'tienda_agro_app'` | Clave cambiada a mano o cuenta creada para otro host | `.\preparar_bd.ps1` (reasigna clave y permisos); `DB_HOST=127.0.0.1` |
| `… command denied to user 'tienda_agro_app'` en `api-error.log` | Tabla nueva sin permiso | Añadirla en `preparar_bd.ps1` y ejecutarlo |
| Apache no arranca | Error de sintaxis o ruta inexistente | `registros/apache-sintaxis-error.log`; probar a mano: `C:\xampp\apache\bin\httpd.exe -t -f apache\tienda-agro.conf -C "Include registros/apache-parametros.conf"` |
| `Invalid command '…'` al validar | Directiva de un módulo no cargado | Cargar el módulo en `tienda-agro.conf` (la configuración solo trae 11) |
| 404 al navegar entre páginas (consola: `__next.….txt`) | Falta la regla de reescritura de Next | Mantener el bloque «Reescritura para la exportación de Next 16» |
| `403 Forbidden` en `/` | `FRONTEND_OUT` apunta a una carpeta sin `index.html` | Compilar el frontend o corregir `FRONTEND_OUT` |
| Un cliente recibe «Demasiadas solicitudes» al ingresar | Superó 10 intentos en un minuto **desde su IP** (cada cliente tiene su contador desde el cierre, sección 10) | Esperar un minuto. Si les pasa a todos a la vez, la API en marcha es anterior al cierre: actualice el código y reinicie |
| Otros equipos no abren la tienda | `APACHE_IP=127.0.0.1` | `APACHE_IP=0.0.0.0`, `APACHE_NOMBRE`/`FRONTEND_ORIGIN` con la IP de la máquina y regla de entrada en el firewall solo para `APACHE_PUERTO` |
| `iniciar.ps1` no termina cuando lo lanza otro programa | Versión antigua del guion: Node heredaba la tubería de salida | Use el `iniciar.ps1` actual (redirige la salida de Node con `cmd.exe`; corregido el 7/12/2026) |

## 9. Decisiones y su justificación

| Decisión | Por qué |
|---|---|
| **Apache delante** de la API | Un solo punto de entrada: sirve los archivos estáticos con caché, compresión y cabeceras de seguridad (lo que Express no debe hacer), oculta la API y MySQL, centraliza los registros de acceso y es donde se añade HTTPS sin tocar la aplicación. Es además lo que pidió el docente y ya está instalado (XAMPP) |
| **Mismo origen** (`/` y `/api` en el mismo host y puerto) | El navegador no hace solicitudes entre orígenes: no hay CORS ni solicitudes previas `OPTIONS`, y la CSP puede limitarse a `connect-src 'self'`. La interfaz se compila con `/api` relativo, así que la misma compilación sirve con `localhost`, con la IP de la máquina o con un dominio |
| **Exportación estática** de Next (`output: 'export'`) | No hace falta un servidor Node para la interfaz: Apache sirve archivos, que es lo más simple, rápido y seguro. Toda la lógica y el token de json.pe quedan en la API (arquitectura por capas). Los nombres con huella permiten caché de un año sin riesgo |
| **Usuario de base con permisos mínimos** (`tienda_agro_app`) | Si alguien aprovecha un fallo de la API, no puede borrar tablas, crear bases, leer `mysql.user` ni alterar las bitácoras (solo inserción). Comprobado en `final-trabajo/despliegue/evidencia/12-permisos-minimos.txt`. La API nunca usa root (RNF01) |
| **Secretos generados al azar** y fuera del repositorio | `DB_PASSWORD` y `JWT_SECRET` no los elige ni los ve nadie; viven solo en `.env.produccion` (ACL del usuario actual) y en el proceso de la API, no en la línea de órdenes ni en los registros |
| **Configuración de Apache autónoma** (`httpd.exe -f`) | No se modifica el `httpd.conf` de XAMPP, que puede usar otro proyecto; los módulos cargados son solo los necesarios (menos superficie de ataque) |
| **API y MySQL solo en 127.0.0.1** | No son accesibles desde la red; únicamente Apache se expone. La API lo garantiza con `HOST=127.0.0.1` (valor por omisión) y MySQL con `--bind-address=127.0.0.1` |
| **HTTPS queda pendiente** | Sin un dominio no se puede obtener un certificado de confianza (Let's Encrypt valida el dominio); con uno autofirmado el navegador muestra una advertencia, lo que empeora la demostración. En la red local de la demostración no viajan credenciales por internet. En un servidor con dominio es **obligatorio** (contraseñas y token JWT viajan en cada solicitud) |

### Cómo se añadiría HTTPS con mod_ssl (servidor con dominio)

1. Obtener el certificado (p. ej. Let's Encrypt con `win-acme`) para `tienda.ejemplo.pe`.
2. En `tienda-agro.conf`:

```apache
LoadModule ssl_module modules/mod_ssl.so
LoadModule socache_shmcb_module modules/mod_socache_shmcb.so
Listen 443
SSLSessionCache "shmcb:${TA_REGISTROS}/ssl_scache(512000)"
SSLProtocol -all +TLSv1.2 +TLSv1.3
SSLHonorCipherOrder off

<VirtualHost *:443>
  ServerName tienda.ejemplo.pe
  SSLEngine on
  SSLCertificateFile    "C:/certificados/tienda.ejemplo.pe-chain.pem"
  SSLCertificateKeyFile "C:/certificados/tienda.ejemplo.pe-key.pem"
  RequestHeader set X-Forwarded-Proto "https"
  Header always set Strict-Transport-Security "max-age=31536000"
</VirtualHost>

<VirtualHost *:80>
  ServerName tienda.ejemplo.pe
  Redirect permanent / https://tienda.ejemplo.pe/
</VirtualHost>
```

3. `FRONTEND_ORIGIN=https://tienda.ejemplo.pe` en `.env.produccion`. La interfaz no se recompila:
   usa `/api` relativo.

## 10. Ajustes del backend detectados en la prueba (resueltos en el cierre del software)

La prueba del 7/12/2026 encontró cuatro problemas que el kit no podía resolver solo. Se
corrigieron en el proyecto, cada uno con su prueba (`backend/test/cierre.test.js`, PC-1 a PC-6):

1. **Límite de solicitudes detrás del proxy.** Express no confiaba en Apache y tomaba
   `req.ip = 127.0.0.1` para todos: el límite de 10 ingresos por minuto «por IP» era **global**
   (`final-trabajo/despliegue/evidencia/09-limite-detras-del-proxy.txt`: el décimo cliente distinto ya recibía 429).
   Corrección: `app.set('trust proxy', 'loopback')` en `backend/src/app.js`. Solo se confía en el
   proxy local; un cliente que se conecta directo no puede falsificar `X-Forwarded-For`, y lo que un
   cliente escriba en esa cabecera antes de pasar por Apache no cuenta (Apache añade la IP real al
   final). Comprobado a través de Apache: 11 clientes distintos → 11 respuestas 401; 11 intentos del
   mismo cliente → el undécimo 429.
2. **La API escuchaba en todas las interfaces** (`0.0.0.0:4000`, `final-trabajo/despliegue/evidencia/10-puertos-en-marcha.txt`).
   Corrección: variable `HOST` (por omisión `127.0.0.1`) en `config/env.js`, `server.js`,
   `scripts/demo.js` y `.env.example`; `iniciar.ps1` la pasa a la API y `verificar.ps1` comprueba
   que solo escuche en 127.0.0.1.
3. **404 en inglés y con fondo oscuro.** Ahora `frontend/app/not-found.js`: página en español con el
   estilo de la tienda y accesos a inicio, catálogo y lotes.
4. **Imágenes de producto inexistentes** (`/img/productos/*.jpg` → 404). Ahora hay una
   **ilustración referencial** SVG por producto de los datos de ejemplo en
   `frontend/public/img/productos/` (no son fotografías; lo dicen su rótulo y el `README.txt` de esa
   carpeta) y `datos_ejemplo.sql`, los datos de las pruebas y `npm run demo` apuntan a ellas. El
   catálogo del administrador acepta también rutas locales `.svg`.

## 11. Ejecutar Apache como servicio de Windows (opcional)

Para que arranque con el equipo (requiere una consola de administrador):

```powershell
C:\xampp\apache\bin\httpd.exe -k install -n TiendaAgroApache -f "C:\…\despliegue\apache\tienda-agro.conf" -C "Include C:/…/despliegue/registros/apache-parametros.conf"
```

Para la demostración basta `demo.ps1` (sección 13) o `iniciar.ps1`; el servicio queda como mejora.

## 12. Prueba realizada (7/12/2026)

Sobre una copia del proyecto, sin tocar `tienda-agro/`, con puertos propios: Apache en 8080, API en
4100, MySQL propio 8.4.3 en 3310 (`mysqld --initialize-insecure` en una carpeta de prueba). Los
mismos guiones del kit, con un `.env.produccion` de prueba. Evidencias en
`final-trabajo/despliegue/evidencia/`:

| Paso | Evidencia | Resultado |
|---|---|---|
| Compilar el frontend con `/api` | `01-compilar_frontend.txt` | 12 rutas exportadas; ningún `localhost:4000`; `"/api"` en 10 archivos |
| Preparar la base | `02-preparar_bd.txt`, `13-preparar_bd-segunda-vez.txt` | Esquema y datos cargados; cuenta creada; segunda ejecución sin cambios |
| Iniciar | `03-iniciar.txt` | MySQL, API y Apache en marcha; `httpd -t` correcto |
| Verificar | `04-verificar.txt` | 17 de 17 comprobaciones correctas |
| Rutas y cabeceras con curl | `06-curl-cabeceras.txt` | `/`, `/catalogo/`, `/ingresar/` 200; `/catalogo` 301; ruta inexistente 404 con HTML de la app; `/api/salud` 200; `/.env` 403 |
| Primer administrador | `07-crear_admin.txt` | «Usuario ADMIN creado con id 1» |
| Navegador (Chrome) | `08-navegador.log`, `capturas/10…15` | Portada, catálogo con datos de `/api`, 404, ingreso del administrador y bitácora, todo por `http://localhost:8080` |
| Permisos mínimos | `12-permisos-minimos.txt` | `DELETE`/`UPDATE` en bitácoras, `DROP`, `CREATE DATABASE` y lectura de `mysql.user`: denegados |
| Respaldo | `11-respaldar_bd.txt` | Respaldo de 30,8 KB con la cuenta de la aplicación |
| Detener | `15-detener.txt` | Procesos detenidos por PID, MySQL con parada ordenada, puertos libres |

**Verificación independiente (7/12/2026).** Un segundo probador siguió solo esta guía sobre otra
copia nueva (Apache 8081, API 4101, MySQL propio 3311): 17 de 17 comprobaciones en el primer y en
el segundo arranque, 11 páginas con 200, proxy de `GET` y `POST` a `/api`, 404 de la
aplicación, sin listados de carpetas ni firma del servidor, 14 pruebas de permisos de la cuenta
`tienda_agro_app` y detención limpia dos veces. Encontró y se corrigió en el kit: `iniciar.ps1` no
terminaba cuando su salida se leía por una tubería, y faltaban en la guía el paso de colocar el
kit y `npm ci` del backend (sección 4.0). Evidencias en `final-trabajo/despliegue/verificacion/evidencia/`.

**Prueba del cierre del software (7/12/2026).** Con el kit ya dentro del proyecto
(`tienda-agro/despliegue`): `demo.ps1` desde cero (compiló el frontend con `/api`, creó MySQL propio
en 3317 con esquema y datos de ejemplo, json.pe simulado, API y Apache en 8080, cuentas del
personal) con **20 de 20 comprobaciones**; segundo arranque reutilizando la base (8 s, claves
renovadas); `demo.ps1 -Reiniciar` (base nueva); `demo_detener.ps1` tres veces con todos los puertos
libres. A través de Apache: límite de ingresos por cliente, registro en mostrador con el RUC
simulado, pedido con reservas y flujos en Chrome (404 en español, catálogo con ilustraciones, venta
de mostrador rechazada por RN09 con «Descartar borrador», tablas apiladas a 390 px). Detalle y
salidas en `final-trabajo/bitacora_construccion.md`, sección «Cierre del software».

**Prueba independiente del cierre (7/12/2026).** Despliegue real del proyecto (no de una copia)
siguiendo solo esta guía: `.env.produccion` desde la plantilla con `MYSQL_DATADIR=mysql-datos` en
el puerto 3306 (no había MySQL en servicio), `preparar_bd.ps1 -DatosEjemplo` (9 s),
`compilar_frontend.ps1`, `iniciar.ps1` (4 s; 5,7 s en frío), `crear_admin.ps1`, `verificar.ps1`
**20 de 20**, ingreso del administrador en Chrome, registro manual sin `APIPERU_TOKEN` y
`detener.ps1` con los tres puertos libres. Después, `demo.ps1 -Reiniciar` (18 a 24 s), tres
recorridos completos en Chrome por `http://localhost:8080` (cliente, vendedor y administrador:
332 pasos sin error), `demo_detener.ps1` sin procesos ni puertos ocupados y segundo arranque sin
`-Reiniciar` (8,8 s, datos conservados, claves renovadas). Salidas en
`final-trabajo/despliegue/RESULTADO_DESPLIEGUE.md` y `final-trabajo/despliegue/real/`.

## 13. Demostración para la exposición (un solo comando)

```powershell
cd C:\ruta\a\tienda-agro\despliegue
powershell -ExecutionPolicy Bypass -File .\demo.ps1 -Reiniciar     # el día de la exposición
# ... exposición en http://localhost:8080/ ...
powershell -ExecutionPolicy Bypass -File .\demo_detener.ps1
```

Requisitos: los de la sección 3 (`npm ci` en `backend/` y en `frontend/`). No hace falta internet,
ni token de json.pe, ni el MySQL de Laragon en servicio, ni editar ningún archivo.

| Paso de `demo.ps1` | Detalle |
|---|---|
| Entorno | Crea `.env.demo` (no versionado, legible solo por el usuario): base `mysql-demo/` en el puerto **3317**, registros en `registros-demo/`, API en 4000 con `HOST=127.0.0.1`, Apache en **8080** (`-ApachePuerto` para otro) y `APIPERU_BASE_URL` apuntando al simulador. No toca `.env.produccion` |
| Frontend | Si `frontend/out` no sirve para Apache (no existe, quedó fijo en `localhost:4000` por un `.env.local` o le falta el 404 propio), ejecuta `compilar_frontend.ps1` (1 a 2 minutos). Un `npm run build` normal sí sirve (sección 4.3). `-Compilar` fuerza la compilación |
| Base de datos | La primera vez (o con `-Reiniciar`), `preparar_bd.ps1 -DatosEjemplo` sobre un MySQL propio nuevo: esquema, datos de ejemplo y cuenta `tienda_agro_app` con permisos mínimos y clave al azar. Después reutiliza la base y avisa si se creó otro día (los lotes y vencimientos de ejemplo dependen de la fecha) |
| json.pe simulado | `backend/test/mock/mock-json-pe.js` en 127.0.0.1:8787. Documentos: DNI 12345678 (encontrado), 87654321 (no existe); RUC 20552103816 (SUSPENSIÓN TEMPORAL: RN09 impide confirmar), 20000000028 (servicio caído → registro manual) |
| API y Apache | `iniciar.ps1` con `.env.demo`: lo mismo que en producción |
| Cuentas del personal | `backend/scripts/cuentas-demo.js`: crea `admin@demo.pe` (ADMIN) y `vendedor@demo.pe` (VENDEDOR) o, si existen, las reactiva con una **clave nueva al azar**. Las claves se muestran **solo en la consola** (líneas `[demo]`), como hace `npm run demo`; no se guardan en ningún archivo |
| Verificación | `verificar.ps1` (20 comprobaciones). Termina con el resumen y la dirección de la tienda |

`-Reiniciar` detiene la demo y borra **solo** `mysql-demo/` antes de crearla de nuevo (lo que se
registró en ensayos se pierde: es lo que se quiere el día de la exposición). Si la demo se cae a
mitad de la exposición, ejecute `demo.ps1` **sin** `-Reiniciar`: conserva los datos y entrega claves
nuevas. `demo_detener.ps1` cierra, por PID, Apache, API, MySQL de la demo y el simulador, y
confirma que los puertos 8080, 4000, 3317 y 8787 quedaron libres.

Problemas típicos: puerto 4000 ocupado por `npm run demo` o puerto 8787 por `npm run mock` (deténgalos);
puerto 8080 ocupado por el Apache de XAMPP (deténgalo o use `-ApachePuerto 8081`).

Reglas de negocio que conviene recordar durante la demostración: un cliente con RUC solo confirma
pedidos si SUNAT lo da como ACTIVO y HABIDO (RN09). Eso incluye a los RUC registrados **a mano**
(servicio caído, 20000000028 o 20000000036): quedan sin estado SUNAT y no pueden confirmar hasta
reverificarlos. Para mostrar una venta de mostrador confirmada use un cliente con DNI (por ejemplo,
DNI 11111111 registrado a mano, o el criador con DNI 12345678).
