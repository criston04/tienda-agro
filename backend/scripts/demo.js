/**
 * Modo demostración: levanta la API completa SIN MySQL y SIN gastar créditos de json.pe.
 *  - Base de datos en memoria (se pierde al detener el proceso).
 *  - json.pe simulado en el mismo proceso (RUC 20552103816, DNI 12345678; ver test/mock).
 *  - Dos usuarios del personal y una cuenta de cliente creados al arrancar (solo para la demo).
 *  - Seis pedidos de ejemplo en los cinco estados (Sprint 4), creados con los servicios reales
 *    para que cada dato pase por las reglas de negocio. Nombres y documentos ficticios.
 *  - Inventario (Sprint 5): una ENTRADA y un AJUSTE con motivo; las alertas y las métricas salen
 *    de los datos de ejemplo y de esos pedidos (ventas del mes, lotes más demandados).
 *
 * Uso: npm run demo      (y en otra terminal, en frontend/: npm run dev)
 */
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { crearApp, crearServicios } from '../src/app.js';
import { crearMockJsonPe } from '../test/mock/mock-json-pe.js';
import { crearReposEnMemoria, levantar } from '../test/apoyo.js';

const PUERTO = Number(process.env.PORT) || 4000;
const HOST = process.env.HOST?.trim() || '127.0.0.1';
const PERSONAL = [
  { nombre: 'Administrador Demo', email: 'admin@demo.pe', rol: 'ADMIN' },
  { nombre: 'Vendedor Demo', email: 'vendedor@demo.pe', rol: 'VENDEDOR' },
];
const CLAVE_DEMO = 'Demo2026';

const { servidor: servidorMock } = crearMockJsonPe({ demoraMs: 4_000 });
const mock = await levantar(servidorMock);

const repos = crearReposEnMemoria();
const passwordHash = await bcrypt.hash(CLAVE_DEMO, 10);
const actores = {};
for (const u of PERSONAL) {
  actores[u.rol] = { id: await repos.usuarios.crear({ ...u, passwordHash }), rol: u.rol };
}

const config = {
  origenFrontend: process.env.FRONTEND_ORIGIN || 'http://localhost:3000',
  jsonPe: { baseUrl: `${mock.url}/api`, token: 'token-demo', timeoutMs: 2500, cacheMinutos: 10 },
  jwt: { secreto: randomBytes(48).toString('base64url'), expiraEn: '8h' },
  limites: { consultasAnonimasPorMinuto: 10, consultasPersonalPorMinuto: 60, loginPorMinuto: 10 },
  diasVigenciaVerificacion: 30,
  negocio: { diasMinimosVencimiento: 15, catalogoPorPagina: 12, maxLineasPedido: 20, horasPlazoCambios: 48 },
};

// Cliente con cuenta y cliente de mostrador (registro MANUAL, datos ficticios). Se dejan libres el
// DNI 12345678 y el RUC 20552103816 para demostrar el registro con json.pe.
const idUsuarioCliente = await repos.usuarios.crear({
  nombre: 'Criador Demo de Tingo María', email: 'cliente@demo.pe', passwordHash, rol: 'CLIENTE',
});
const cliente = { id: idUsuarioCliente, rol: 'CLIENTE' };
await repos.clientes.crear({
  idUsuario: idUsuarioCliente, tipoDocumento: 'DNI', numeroDocumento: '44556677',
  nombreORazonSocial: 'CRIADOR DEMO DE TINGO MARIA', direccion: 'Dirección de demostración, Tingo María',
  rubroPecuario: 'AVICULTURA', origenDatos: 'MANUAL',
});
const idMostrador = await repos.clientes.crear({
  tipoDocumento: 'DNI', numeroDocumento: '40112233', nombreORazonSocial: 'GRANJA DEMO LOS CEDROS',
  direccion: 'Dirección de demostración, Rupa Rupa', rubroPecuario: 'MIXTO', origenDatos: 'MANUAL',
});
const idClienteDemo = (await repos.clientes.buscarPorIdUsuario(idUsuarioCliente)).id;

// Pedidos de la demo (Sprint 4): cada uno pasa por PedidoService con sus reglas reales.
const { pedidoService, inventarioService } = crearServicios({ config, repos, rondasBcrypt: 10 });
const { VENDEDOR: vendedorDemo } = actores;
const confirmar = async (entrada, actor) => {
  const { id } = await pedidoService.crear(entrada, actor);
  await pedidoService.confirmar(id, actor);
  return id;
};
// PED-000001: cancelar en vivo dentro del plazo (HU008).
await confirmar({ lineas: [{ idProducto: 1, idLoteAnimal: 1, cantidad: 100 }, { idProducto: 3, cantidad: 2 }] }, cliente);
// PED-000002: reprogramar en vivo del lote 5 al lote 4 (HU009).
await confirmar({ lineas: [{ idProducto: 2, idLoteAnimal: 5, cantidad: 40 }] }, cliente);
// PED-000003: venta de mostrador en despacho, para entregarla desde la bandeja (HU007).
const enDespacho = await confirmar({ idCliente: idMostrador, lineas: [{ idProducto: 6, cantidad: 3 }, { idProducto: 8, cantidad: 1 }] }, vendedorDemo);
await pedidoService.despachar(enDespacho, { observacion: null }, vendedorDemo);
// PED-000004: estado final ENTREGADO.
const entregado = await confirmar({ idCliente: idClienteDemo, lineas: [{ idProducto: 4, cantidad: 2 }] }, vendedorDemo);
await pedidoService.despachar(entregado, { observacion: null }, vendedorDemo);
await pedidoService.entregar(entregado, { observacion: null }, vendedorDemo);
// PED-000005: cancelado desde CONFIRMADO (la DEVOLUCION ya se ve en el kárdex).
const cancelado = await confirmar({ lineas: [{ idProducto: 1, idLoteAnimal: 2, cantidad: 50 }, { idProducto: 12, cantidad: 1 }] }, cliente);
await pedidoService.cancelar(cancelado, { motivo: 'Imprevisto en la granja' }, cliente);
// PED-000006: borrador PENDIENTE (se cancela sin efectos).
await pedidoService.crear({ lineas: [{ idProducto: 11, cantidad: 1 }] }, cliente);
// PED-000007: pedido del cliente de la demo EN_DESPACHO, para que «Mis pedidos» muestre los cinco estados (HU007).
const despachoCliente = await confirmar({ idCliente: idClienteDemo, lineas: [{ idProducto: 4, cantidad: 1 }] }, vendedorDemo);
await pedidoService.despachar(despachoCliente, { observacion: null }, vendedorDemo);

// Inventario de la demo (Sprint 5, HU011): una ENTRADA que suma al lote AD-1127 de vitaminas AD3E
// (existencia 15) y un AJUSTE de merma en el maíz molido (existencia 5), ambos con su movimiento del kárdex.
const ad3e = repos.estado.existencias.find((x) => x.idProducto === 12 && x.loteFabricante === 'AD-1127');
await inventarioService.registrarEntrada({
  idProducto: 12, loteFabricante: 'AD-1127', fechaVencimiento: ad3e.fechaVencimiento, cantidad: 10,
  motivo: 'Guía de remisión de demostración',
}, vendedorDemo);
await inventarioService.ajustar({ idExistencia: 5, cantidad: -2, motivo: 'Merma por humedad en almacén' }, actores.ADMIN);

const app = crearApp({ repos, config });

app.listen(PUERTO, HOST, () => {
  console.log(`[demo] API en http://${HOST}:${PUERTO}/api  (base de datos en memoria, json.pe simulado)`);
  console.log(`[demo] Personal: admin@demo.pe / vendedor@demo.pe  -  clave ${CLAVE_DEMO}`);
  console.log('[demo] Cliente: cliente@demo.pe (misma clave) · pedidos PED-000001 a PED-000007; el cliente ve 6 en los cinco estados');
  console.log('[demo] Inventario: entrada AD-1127 (+10) y ajuste de maíz molido (-2); alertas y métricas con datos');
  console.log('[demo] Documentos: DNI 12345678 (ok), 87654321 (no existe) · RUC 20552103816 (ok), 20000000028 (servicio caído)');
});
