# Sistema web para una tienda agropecuaria

**Tu Tienda Agropecuaria de Confianza** — Construcción de Software, UNAS 2026.

Iteración 1: **usuarios, clientes y verificación de DNI/RUC** contra SUNAT y RENIEC (json.pe).
Las demás entidades (Producto, Categoria, LoteAnimal, Pedido, DetallePedido) se agregan sobre esta base.

```
tienda-agro/
├── backend/                  API REST — Node.js + Express + MySQL 8.0
│   ├── src/
│   │   ├── controller/       rutas y respuestas HTTP
│   │   ├── service/          reglas de negocio (ConsultaDocumento, Cliente, Auth)
│   │   ├── repository/       acceso a MySQL con sentencias preparadas y transacciones
│   │   ├── model/            entidades Cliente y Usuario
│   │   ├── dto/              validación de entradas (Documento, Cliente, Auth)
│   │   ├── config/           variables de entorno
│   │   ├── middleware/       JWT y roles, límite de solicitudes, CORS, errores
│   │   ├── app.js            ensamblado de capas
│   │   └── server.js         arranque
│   ├── database/schema.sql   tablas usuario, cliente y consulta_api
│   ├── scripts/              crear usuarios del personal, consultar un documento por terminal
│   └── test/                 pruebas automáticas (node:test) + json.pe simulado
└── frontend/                 SPA — React con Next.js (exportación estática)
    ├── app/                  inicio, registro, ingresar, panel/clientes, panel/bitacora
    ├── components/           FormularioCliente, Encabezado, AccesoRestringido
    └── lib/                  cliente HTTP y sesión
```

## Puesta en marcha

Requisitos: Node.js 20.12 o superior y MySQL 8.0.16 o superior.

**1. Base de datos**

```bash
mysql -u root -p < backend/database/schema.sql
```

**2. Backend**

```bash
cd backend
npm install
copy .env.example .env
```

Complete `.env`: datos de MySQL, `JWT_SECRET` (el comando para generarlo está en el propio archivo) y `APIPERU_TOKEN`.
Cree el primer administrador (PowerShell):

```powershell
$env:NUEVO_USUARIO_PASSWORD="ClaveSegura2026"; npm run crear-usuario -- admin@tienda.pe "Administrador General" ADMIN
```

```bash
npm run dev
```

**3. Frontend** (en otra terminal)

```bash
cd frontend
npm install
copy .env.example .env.local
npm run dev
```

Abrir http://localhost:3000.

**Trabajar sin gastar créditos de json.pe:** en otra terminal `cd backend && npm run mock`, y en `backend/.env`
poner `APIPERU_BASE_URL=http://127.0.0.1:8787/api`. Documentos del simulador: RUC `20552103816`, DNI `12345678`;
el resto de casos (cuerpo vacío, demora, 503, 429…) está descrito en `backend/test/mock/mock-json-pe.js`.

## Pruebas

```bash
cd backend
npm test
```

No necesitan MySQL ni internet: usan repositorios en memoria y json.pe simulado.

| Archivo | Qué prueba |
|---|---|
| `documento.dto.test.js` | Validación local de RUC (módulo 11) y DNI; errores por campo |
| `consulta-documento.service.test.js` | Casos 1–9 del informe de consumo seguro + DNI, caché, 429, token revocado, bitácora |
| `api.test.js` | HU01, modo manual (RNF03), transacción (RNF08), roles (RNF01), límites, CORS |

## API

| Método y ruta | Acceso | Requisito |
|---|---|---|
| `POST /api/auth/registro` | público, 5/min por IP | RF01, HU01 |
| `POST /api/auth/login` | público, 10/min por IP | RF02, HU02 |
| `GET /api/auth/yo` | con sesión | RF02 |
| `POST /api/consultas/ruc` · `/dni` | público 10/min por IP · personal 60/min | RF01 (verificación) |
| `GET /api/consultas/bitacora` | ADMIN | RF14, RNF02 |
| `GET /api/clientes` · `/:id` | VENDEDOR, ADMIN | RF03 |
| `POST /api/clientes` | VENDEDOR, ADMIN | RF01 (mostrador) |
| `PATCH /api/clientes/:id` | VENDEDOR, ADMIN | RF03 |
| `POST /api/clientes/:id/reverificar` | VENDEDOR, ADMIN | RF03 |

## Decisiones de diseño y requisitos que atienden

| Decisión | Requisito |
|---|---|
| El token de json.pe vive solo en el backend (`.env`); el navegador nunca lo ve | RNF01 |
| JWT HS256 + bcrypt; roles CLIENTE, VENDEDOR, ADMIN; login sin revelar si el correo existe | RNF01 |
| Tiempo máximo de 2 500 ms hacia json.pe y caché de 10 minutos | RNF02 |
| Si json.pe falla, registro manual con `origen_datos = 'MANUAL'` para reverificar después | RNF03 |
| Mensajes de error en lenguaje llano; el detalle técnico va solo a la bitácora | RNF04 |
| Servicio sin `console.log`: devuelve datos y la presentación decide cómo mostrarlos | RNF06 |
| Usuario y cliente se crean en una sola transacción | RNF08 |
| El servidor obtiene el nombre oficial; no acepta el que envía el navegador | OWASP API10 |
| Un visitante anónimo ve el nombre del DNI enmascarado | Ley N.° 29733 |
| Del DNI solo se guarda documento y nombre | Ley N.° 29733 |

## Cambios que hay que llevar al informe del grupo

1. **§1.5, Tabla E, Figura 2 y Anexo F:** "React (con el framework Next.js, exportado como SPA estática)".
2. **§1.8 y Figura 4:** agregar la carpeta `middleware/` (autenticación, límites, errores).
3. **Nuevos códigos propuestos:** RF15 Verificación de documento de identidad contra SUNAT/RENIEC;
   RN09 Un cliente con RUC solo puede pasar un pedido de Pendiente a Confirmado si está ACTIVO y HABIDO
   (ya implementada en `model/Cliente.js → puedeConfirmarPedido`, para usarla en PedidoService);
   HU13 Como vendedor, quiero verificar el DNI/RUC al registrar un cliente;
   RNF09 Protección de datos personales (Ley N.° 29733).
4. **Anexos C y D–F:** el DER y el diccionario de las tablas de `schema.sql` cubren parte del pendiente "DER" de
   Table C1; actualizar las matrices con RF15, RN09, HU13 y RNF09.
