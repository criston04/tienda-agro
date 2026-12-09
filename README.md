# Sistema web para una tienda agropecuaria

**Tu Tienda Agropecuaria de Confianza** (Tingo María) — Construcción de Software, UNAS 2026.

Sistema web que reemplaza el cuaderno y las llamadas por un catálogo en línea, reservas de pollitos BB y conejos por
lotes con cupo, pedidos con seguimiento de estado, inventario con control de vencimientos (FEFO) y un panel de
métricas para el administrador. Los clientes se registran con su DNI o RUC verificado contra RENIEC y SUNAT (json.pe).

**Estado: sistema completo** (sprints 1 a 5 y cierre del software, diciembre de 2026). Se despliega en una sola
máquina Windows con **Apache 2.4** delante, la API Node/Express detrás y MySQL 8.4 (`despliegue/`), y la exposición
se prepara con un solo comando (`despliegue/demo.ps1`, ver «Demostración para la exposición»).

## Módulos (sprints 1 a 5)

| Módulo | Qué hace | Requisitos | Pantallas |
|---|---|---|---|
| Usuarios y acceso | Autorregistro del cliente, ingreso con JWT, roles CLIENTE, VENDEDOR y ADMIN; cuentas del personal | RF01, RF02, HU001, HU002, RNF01 | `/registro/`, `/ingresar/`, `/panel/usuarios/` |
| Clientes y verificación | Registro en mostrador con DNI/RUC verificado (json.pe), modo manual si el servicio falla, reverificación, bitácora de consultas | RF01, RF03, RNF02, RNF03 | `/panel/clientes/`, `/panel/bitacora/` |
| Catálogo | Categorías por tipo de control (lote de animales, stock, stock con vencimiento), búsqueda sin tildes, ficha técnica, disponibilidad real | RF04, RF05, HU003, HU004 | `/catalogo/`, `/producto/?id=N` |
| Lotes de animales | Programación de lotes con fecha de entrega, cupo y precio; reservas con mínimo por pedido (25 pollitos) | RF06, HU005, RN05, RN06, RN07 | `/lotes/`, `/panel/lotes/` |
| Pedidos | Pedido mixto (lotes + insumos), confirmación con descuento de cupos y stock FEFO en una transacción, precio pactado | RF07, HU006, RN01, RN02, RN03 | `/pedido/` |
| Seguimiento de pedidos | Estados Pendiente → Confirmado → En despacho → Entregado, o Cancelado; cancelación y reprogramación hasta 48 h antes de la entrega con devolución de cupos y stock | RF08, RF09, RF10, HU007, HU008, HU009, RN04, RN05, RN08 | `/mis-pedidos/`, `/panel/pedidos/` |
| Inventario | Existencias por lote y vencimiento, entradas de mercadería, ajustes con motivo (solo ADMIN), kárdex y alertas (vencido o vence en menos de 15 días; bajo stock mínimo) | RF12, HU011, RN02, RN03 | `/panel/inventario/` |
| Mantenimiento del catálogo | Alta y edición de categorías y productos, baja lógica, ficha técnica con atributos sugeridos de la categoría | RF04, RF05, HU011, RNF05 | `/panel/catalogo/` |
| Métricas | Ventas del periodo (por día), inventario crítico y lotes más demandados | RF14, HU015 | `/panel/metricas/` |
| Bitácora de verificaciones | Consultas a json.pe con resultado y tiempo; «Exitosas (con datos)» cuenta solo las que devolvieron datos (un documento no encontrado figura como no exitoso) | RF14, RNF02 | `/panel/bitacora/` |

En la barra superior, el personal tiene el menú **Panel** con los módulos de su rol (el VENDEDOR ve Pedidos, Clientes e
Inventario; el ADMIN, además, Catálogo, Lotes, Métricas, Usuarios y Bitácora). La protección real la hace el backend.

En «Mi pedido», si el personal guarda una venta de mostrador y la confirmación es rechazada (por ejemplo RN09: RUC no
ACTIVO y HABIDO), puede **usar las líneas con otro cliente** o **descartar el borrador**; el pedido pendiente no
reserva cupos ni stock. Las direcciones inexistentes muestran una página 404 propia en español. Las imágenes de los
productos de ejemplo son **ilustraciones referenciales** (SVG, no fotografías; `frontend/public/img/productos/README.txt`).

## Arquitectura

Dos aplicaciones separadas que se comunican por HTTP y JSON:

- **Frontend**: React con Next.js exportado como **sitio estático** (`frontend/out`). No tiene servidor ni secretos;
  solo conoce la URL de la API (`NEXT_PUBLIC_API_URL`).
- **Backend**: API REST con Node.js y Express 5, **por capas** (controller → service → repository) y MySQL 8.
  `src/app.js` es la raíz de composición: crea los repositorios, los inyecta en los servicios (fábricas `crearX`) y
  monta las rutas. Las reglas de negocio viven en los servicios y en el modelo; los DTO validan la entrada y
  devuelven todos los errores de un formulario a la vez.

```
tienda-agro/
├── backend/                     API REST — Node.js + Express 5 + MySQL 8
│   ├── src/
│   │   ├── controller/          rutas HTTP (auth, consultas, clientes, usuarios, categorías, productos,
│   │   │                        lotes, pedidos, inventario, métricas)
│   │   ├── service/             reglas de negocio; transacciones con repos.transaccion(tx)
│   │   ├── repository/          SQL con sentencias preparadas; bloqueos FOR UPDATE / FOR SHARE
│   │   ├── model/               entidades y reglas puras (Pedido, Inventario, LoteAnimal, Cliente…)
│   │   ├── dto/                 validación de entradas (mensajes en español por campo)
│   │   ├── middleware/          JWT y roles, límites de solicitudes, CORS, errores
│   │   ├── config/env.js        variables de entorno y parámetros de negocio
│   │   ├── app.js               ensamblado de capas
│   │   └── server.js            arranque
│   ├── database/schema.sql      12 tablas con CHECK, FK y UNIQUE (MySQL 8.0.19+)
│   ├── database/datos_ejemplo.sql  categorías, productos, fichas, lotes y existencias (fechas relativas a hoy)
│   ├── scripts/                 demo.js (modo demostración), crear-usuario.js, cuentas-demo.js, consultar.js
│   ├── test/                    pruebas con repositorios en memoria y json.pe simulado (test/mock)
│   └── test-mysql/              pruebas T12 contra un MySQL 8.4 real y aislado
├── frontend/                    SPA — React con Next.js (output: 'export')
│   ├── app/                     páginas (ver la tabla de módulos) y not-found.js (404 en español)
│   ├── public/img/productos/    ilustraciones referenciales de los productos de ejemplo (SVG)
    ├── components/              Encabezado, AccesoRestringido, Campo, ListaPedidos, DetallePedidoGestion,
    │                            FormularioEntrada, FormularioAjuste, FormularioProducto, EditorFicha…
    ├── lib/                     cliente HTTP, sesión y ayudantes puros probados (pedido, pedidos,
    │                            inventario, catalogoAdmin, metricas, navegacion)
│   └── test/                    pruebas de los ayudantes puros (node:test)
└── despliegue/                  kit de producción con Apache 2.4 (PowerShell) y demo.ps1 — guía: DESPLIEGUE.md
```

Concurrencia (RNF08): la confirmación, la cancelación, la reprogramación y los ajustes bloquean las filas en un orden
fijo y usan actualizaciones condicionadas (`... WHERE cupo_disponible >= ?`, `... AND cantidad + ? >= 0`); un error a
mitad de camino revierte toda la transacción (cupos, stock, kárdex e historial).

## Puesta en marcha

Requisitos: Node.js 20.12 o superior y MySQL 8.0.19 o superior.

**Modo demostración (sin MySQL ni json.pe)**

```bash
cd backend && npm install && npm run demo        # API en http://localhost:4000/api, datos en memoria
cd frontend && npm install && npm run dev        # en otra terminal: http://localhost:3000
```

La demostración crea las cuentas `admin@demo.pe`, `vendedor@demo.pe` y `cliente@demo.pe` (la clave se imprime en la
consola al arrancar), siete pedidos en los cinco estados (seis del cliente de la demo, también en los cinco estados), una entrada y un ajuste de inventario; las alertas y las
métricas salen de esos datos. Documentos del simulador: DNI `12345678` y RUC `20552103816`.

**Con MySQL**

```bash
mysql -u root -p < backend/database/schema.sql
mysql -u root -p tienda_agro < backend/database/datos_ejemplo.sql    # opcional: datos de ejemplo
cd backend
npm install
copy .env.example .env
```

Complete `.env`: datos de MySQL, `JWT_SECRET` (el comando para generarlo está en el propio archivo) y `APIPERU_TOKEN`.
Los parámetros de negocio son opcionales: `DIAS_MINIMOS_VENCIMIENTO=15`, `CATALOGO_POR_PAGINA=12`,
`MAX_LINEAS_PEDIDO=20`, `HORAS_PLAZO_CAMBIOS=48` (este último es un valor propuesto, por confirmar con la tienda).
Cree el primer administrador (PowerShell) y arranque la API:

```powershell
$env:NUEVO_USUARIO_PASSWORD="<clave segura>"; npm run crear-usuario -- admin@tienda.pe "Administrador General" ADMIN
npm run dev
```

Frontend (en otra terminal):

```bash
cd frontend
npm install
copy .env.example .env.local
npm run dev          # desarrollo
npm run build        # producción: genera frontend/out (sitio estático)
```

La API escucha por omisión solo en `127.0.0.1` (variable `HOST` de `.env`; `0.0.0.0` únicamente si otro equipo debe
llegar directo a ella, nunca en producción).

**Sin gastar créditos de json.pe:** `cd backend && npm run mock` y en `backend/.env`
`APIPERU_BASE_URL=http://127.0.0.1:8787/api`. Los casos del simulador (cuerpo vacío, demora, 503, 429…) están en
`backend/test/mock/mock-json-pe.js`.

## Despliegue (Apache 2.4)

Guía completa, probada y con evidencias: **[`despliegue/DESPLIEGUE.md`](despliegue/DESPLIEGUE.md)**. Resumen:

```
Navegador ──HTTP──► Apache 2.4 (:8080) ─┬─ /       → frontend/out (sitio estático, caché, gzip, cabeceras de seguridad)
                                        └─ /api/   → proxy inverso → API Node (127.0.0.1:4000) → MySQL 8.4 (127.0.0.1)
```

- Mismo origen: la interfaz llama a `/api` (sin CORS y con CSP `connect-src 'self'`). `despliegue/compilar_frontend.ps1`
  lo fija al compilar; un `npm run build` normal también sirve, porque sin `NEXT_PUBLIC_API_URL` la dirección se decide
  en el navegador (`frontend/lib/direccionApi.js`: `/api` detrás de Apache, `http://<equipo>:4000/api` si la interfaz se
  sirve en el puerto 3000). Así la misma `frontend/out` sirve para `npm run demo` y para Apache.
- Configuración de Apache autónoma (`httpd.exe -f despliegue/apache/tienda-agro.conf`): no toca el `httpd.conf` de XAMPP.
- La API confía solo en el proxy del bucle local (`trust proxy = loopback`): los límites por IP (ingreso, consultas)
  cuentan a cada cliente por separado y nadie puede falsificar `X-Forwarded-For` conectándose directo.
- Cuenta de base `tienda_agro_app` con permisos mínimos tabla por tabla; claves generadas al azar en
  `despliegue/.env.produccion` (no versionado).

```powershell
cd despliegue
copy .env.produccion.example .env.produccion
.\preparar_bd.ps1 -DatosEjemplo      # esquema, datos, usuario de aplicación y JWT_SECRET
.\compilar_frontend.ps1
.\iniciar.ps1                         # MySQL propio (opcional), API y Apache
.\crear_admin.ps1 -Email admin@tienda.pe -Nombre "Administrador General"
.\verificar.ps1                       # 20 comprobaciones a través de Apache
.\detener.ps1
```

## Demostración para la exposición

Un solo comando, sin internet y sin tocar la configuración de producción (requiere `npm ci` en `backend/` y
`frontend/`, Apache en `C:/xampp/apache` y MySQL 8.4 en `C:/laragon/bin/mysql/mysql-8.4.3-winx64`):

```powershell
cd despliegue
powershell -ExecutionPolicy Bypass -File .\demo.ps1 -Reiniciar    # base de ejemplo nueva; sin -Reiniciar la conserva
powershell -ExecutionPolicy Bypass -File .\demo_detener.ps1
```

`demo.ps1` compila el frontend para Apache si hace falta, crea un MySQL propio (puerto 3317) con el esquema y los datos
de ejemplo, levanta **json.pe simulado** en `127.0.0.1:8787`, la API y Apache en **http://localhost:8080/**, crea las
cuentas `admin@demo.pe` y `vendedor@demo.pe` con claves nuevas al azar que **solo se muestran en la consola**, y
termina con `verificar.ps1`. Documentos del simulador: DNI `12345678` (encontrado), `87654321` (no existe); RUC
`20552103816` (SUSPENSIÓN TEMPORAL: RN09 impide confirmar) y `20000000028` (servicio caído: registro manual).
Detalle en `despliegue/DESPLIEGUE.md`, sección 13.

## Pruebas

| Suite | Comando | Qué usa |
|---|---|---|
| Backend, unitarias y de sistema | `cd backend && npm test` | Repositorios en memoria que imitan a MySQL (actualización condicionada, transacción con reversión, mismos índices únicos y CHECK) y json.pe simulado. Sin MySQL ni internet. |
| Backend, integración T12 | `cd backend && npm run test:mysql` | Un MySQL 8.4 **de pruebas** en `127.0.0.1:3307` (usuario `root`); crea la base `tienda_agro_prueba_t12` desde `schema.sql` y `datos_ejemplo.sql`. Se niega a usar el puerto 3306 sin `CONFIRMAR_MYSQL_PRUEBA=SI`. Variables: `DB_PORT_PRUEBA`, `DB_USER_PRUEBA`, `DB_PASSWORD_PRUEBA`, `DB_NAME_PRUEBA`. |
| Frontend | `cd frontend && npm test` | Ayudantes puros de `lib/` (plazos, acciones por rol, cuerpos de formularios, alertas, ficha, barras, borrador de mostrador). |
| Frontend, compilación | `cd frontend && npm run build` | Exportación estática de las 18 páginas (incluida la 404 propia). |
| Despliegue | `despliegue\verificar.ps1` (o `demo.ps1`) | 20 comprobaciones a través de Apache: páginas, 404 en español, ilustraciones, API, cabeceras, caché, procesos y API solo en 127.0.0.1. |

Totales de la prueba independiente del cierre (7/12/2026): backend **82/82**, MySQL **27/27**, frontend **30/30**,
compilación **18/18** páginas, despliegue **20/20** comprobaciones.

Archivos principales del backend:

| Archivo | Qué prueba |
|---|---|
| `test/documento.dto.test.js`, `test/consulta-documento.service.test.js` | RUC (módulo 11) y DNI; consumo seguro de json.pe (caché, demoras, 429, bitácora) |
| `test/api.test.js`, `test/usuarios.test.js` | Registro, modo manual (RNF03), roles (RNF01), límites, CORS, cuentas del personal |
| `test/catalogo.test.js`, `test/sprint2.test.js`, `test/lotes.test.js` | Catálogo, búsqueda sin tildes, disponibilidad, lotes y reservas (RN05–RN07) |
| `test/pedidos.test.js`, `test/pedidos-s4.test.js` | Pedido mixto, FEFO, precio pactado, estados (RN08), cancelación y reprogramación con plazo (RN04, RN05) |
| `test/inventario.test.js`, `test/catalogo-admin.test.js`, `test/metricas.test.js` | Entradas, ajustes, kárdex, alertas (RN02, RN03), mantenimiento del catálogo, métricas (HU015) |
| `test/modelos.test.js` | Reglas puras y DTO |
| `test/cierre.test.js`, `test-mysql/cierre.test.js` | Cierre: límite por cliente detrás del proxy y cabecera falsificada rechazada, `HOST` por omisión 127.0.0.1, ilustraciones de los datos de ejemplo, cuentas de `demo.ps1` |
| `test-mysql/*.test.js` | Las mismas reglas contra MySQL real, incluidas operaciones simultáneas (16 confirmaciones sobre 250 cupos, ajustes y reprogramaciones concurrentes) |

## API

Respuesta de éxito `{ ok: true, ... }`; de error `{ ok: false, tipo, mensaje, campos? }` (400 ENTRADA, 401, 403
SIN_PERMISO, 404 NO_ENCONTRADO, 409 con el tipo de la regla: SIN_CUPO, SIN_STOCK, FUERA_DE_PLAZO, DUPLICADO…).

| Método y ruta | Acceso | Requisito |
|---|---|---|
| `POST /api/auth/registro` · `POST /api/auth/login` · `GET /api/auth/yo` | público (con límite) · con sesión | RF01, RF02 |
| `POST /api/consultas/ruc` · `/dni` | público 10/min por IP · personal 60/min | RF01 (verificación) |
| `GET /api/consultas/bitacora` | ADMIN | RF14, RNF02 |
| `GET /api/clientes` · `/:id` · `POST /api/clientes` · `PATCH /:id` · `POST /:id/reverificar` | VENDEDOR, ADMIN | RF01, RF03 |
| `GET /api/usuarios` · `POST` · `PATCH /:id` | ADMIN | RF02, RNF01 |
| `GET /api/categorias[?alcance=todos]` | público; `todos` (incluye inactivas) solo ADMIN | RF04 |
| `POST /api/categorias` · `PATCH /api/categorias/:id` | ADMIN | RNF05 |
| `GET /api/productos[?categoria&buscar&pagina&alcance]` · `GET /api/productos/:id` | público; `alcance=todos` solo ADMIN | RF04, RF05 |
| `POST /api/productos` · `PATCH /api/productos/:id` · `PUT /api/productos/:id/ficha` | ADMIN | RF04, RF05 |
| `GET /api/lotes[?producto&alcance]` · `POST /api/lotes` · `PATCH /api/lotes/:id` | público · ADMIN | RF06 |
| `GET /api/pedidos[?estado&desde&hasta&pagina]` | con sesión (el cliente ve solo los suyos) | RF08, HU007 |
| `POST /api/pedidos` · `GET /:id` · `PUT /:id/lineas` · `POST /:id/confirmar` | con sesión | RF07, HU006 |
| `POST /api/pedidos/:id/cancelar` | CLIENTE (dueño), ADMIN | RF09, HU008, RN04 |
| `POST /api/pedidos/:id/reprogramar` | CLIENTE (dueño), VENDEDOR, ADMIN | RF10, HU009, RN05 |
| `POST /api/pedidos/:id/despachar` · `/entregar` | VENDEDOR, ADMIN | RF08, RN08 |
| `GET /api/inventario/existencias` · `/movimientos` · `/alertas` · `POST /entradas` | VENDEDOR, ADMIN | RF12, HU011, RN03 |
| `POST /api/inventario/ajustes` | ADMIN | RF12, RN02 |
| `GET /api/metricas/resumen[?desde&hasta]` | ADMIN | RF14, HU015 |

## Decisiones de diseño y requisitos que atienden

| Decisión | Requisito |
|---|---|
| Frontend estático y API separada: el token de json.pe y las credenciales de MySQL viven solo en el backend | RNF01 |
| JWT HS256 + bcrypt; roles CLIENTE, VENDEDOR, ADMIN; cada ruta exige su rol en el backend | RNF01 |
| Tiempo máximo de 2 500 ms hacia json.pe y caché de 10 minutos | RNF02 |
| Si json.pe falla, registro manual con `origen_datos = 'MANUAL'` para reverificar después | RNF03 |
| Mensajes de error en lenguaje llano y por campo; el detalle técnico va solo a la bitácora | RNF04 |
| El tipo de control de la categoría decide las reglas: una familia nueva de productos se crea desde el panel | RNF05 |
| Pantallas adaptables desde 360 px (tablas que se apilan como fichas, menú Panel plegable) | RNF07 |
| Transacciones con bloqueo ordenado y actualizaciones condicionadas; reversión total ante un error | RNF08 |
| FEFO y regla de 15 días de vigencia al vender; el precio se pacta al confirmar | RN02, RN03 |
| Baja lógica de categorías y productos (nunca se borran filas con historia) | RF04 |
| Del DNI solo se guarda documento y nombre; un visitante anónimo lo ve enmascarado | Ley N.° 29733 |
| Apache delante (estáticos, caché, gzip, cabeceras, proxy); API en 127.0.0.1 y `trust proxy` solo para el bucle local | RNF01, RNF02 |
