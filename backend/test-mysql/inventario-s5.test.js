import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cuadres, levantarApi } from './entorno.js';

/**
 * T12 del Sprint 5 contra MySQL 8.4 real (HU011, HU015; RF04, RF05, RF12, RF14; RN02, RN03; RNF05, RNF08).
 * datos_ejemplo.sql usa fechas relativas a CURRENT_DATE: existencias 11 (-5 días), 10 (+8), 6 (+10), 13 (+14), 14 (+15),
 * 15 (AD3E, AD-1127, +365, 24 frascos), 5 (maíz molido, 40 sacos); productos 5 (25 < 30) y 10 (0 vendibles < 5).
 */
let entorno, llamar, token, pool, cliente;
const bien = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; };
const pedir = (method, ruta, body) => llamar(method, ruta, body, token);
const fila = async (sql, args = []) => (await pool.query(sql, args))[0][0];
const numero = async (sql, args = []) => Number(Object.values(await fila(sql, args))[0]);
const stock = (id) => numero('SELECT cantidad FROM existencia WHERE id_existencia = ?', [id]);
const sinDescuadres = async () => assert.deepEqual(await cuadres(pool), { kardex: [], cupos: [] });
const confirmado = async (lineas) => {
  const { pedido } = bien(await pedir('POST', '/pedidos', { idCliente: cliente, lineas }), 201);
  return bien(await pedir('POST', `/pedidos/${pedido.id}/confirmar`)).pedido;
};

before(async () => {
  entorno = await levantarApi();
  ({ llamar, token, pool } = entorno);
  cliente = bien(await pedir('POST', '/clientes', { tipoDocumento: 'DNI', numeroDocumento: '12345678',
    direccion: 'Caserío de prueba sin datos reales', rubroPecuario: 'AVICULTURA' }), 201).cliente.id;
});
after(async () => { await entorno?.cerrar(); });

test('PI-S5-1: alertas y métricas con CURRENT_DATE real: mismos ids que en memoria y ventas sin cancelados (HU011, HU015)', async () => {
  const alertas = bien(await pedir('GET', '/inventario/alertas'));
  assert.deepEqual(alertas.porVencer.map(a => [a.idExistencia, a.diasParaVencer]), [[11, -5], [10, 8], [6, 10], [13, 14]]);
  assert.deepEqual(alertas.bajoMinimo.map(a => [a.idProducto, a.stockVendible, a.stockMinimo]), [[5, 25, 30], [10, 0, 5]]);
  const ad3e = bien(await pedir('GET', '/inventario/existencias?producto=12')).existencias;
  assert.deepEqual(ad3e.map(x => [x.id, x.vendible, x.diasParaVencer]), [[13, false, 14], [14, true, 15], [15, true, 365]]);
  assert.equal(bien(await pedir('GET', '/inventario/existencias')).existencias.length, 15);

  const a = await confirmado([{ idProducto: 1, idLoteAnimal: 1, cantidad: 100 }, { idProducto: 2, idLoteAnimal: 4, cantidad: 10 }]);
  const b = await confirmado([{ idProducto: 3, cantidad: 2 }, { idProducto: 1, idLoteAnimal: 2, cantidad: 30 }]);
  const c = await confirmado([{ idProducto: 2, idLoteAnimal: 5, cantidad: 40 }]);
  bien(await pedir('POST', `/pedidos/${c.id}/cancelar`, { motivo: 'Prueba de métricas' }));
  assert.deepEqual([a.total, b.total], [600, 332]);

  const { desde, hoy } = await fila(`SELECT DATE_FORMAT(CURRENT_DATE - INTERVAL (DAYOFMONTH(CURRENT_DATE) - 1) DAY, '%Y-%m-%d') AS desde,
    DATE_FORMAT(CURRENT_DATE, '%Y-%m-%d') AS hoy`);
  const resumen = bien(await pedir('GET', '/metricas/resumen'));
  assert.deepEqual(resumen.periodo, { desde, hasta: hoy });
  assert.deepEqual(resumen.ventas, { pedidos: 2, importe: 932, porDia: [{ fecha: hoy, pedidos: 2, importe: 932 }] });
  assert.deepEqual(resumen.inventarioCritico, { bajoMinimo: alertas.bajoMinimo, porVencer: alertas.porVencer });
  assert.deepEqual(resumen.lotesMasDemandados.map(l => [l.idLote, l.reservado, l.cupoTotal]), [[1, 100, 2000], [2, 30, 2000], [4, 10, 60]]);
  assert.equal(resumen.lotesMasDemandados[0].producto.nombre, 'Pollito BB Cobb 500');
  const largo = await pedir('GET', '/metricas/resumen?desde=2025-01-01&hasta=2026-01-02');
  assert.equal(largo.data.campos.desde, 'El periodo admite hasta 366 días.');
  await sinDescuadres();
});

test('PI-S5-2: la entrada suma a la fila existente con LAST_INSERT_ID (14.4) y el kárdex cuadra (HU011)', async () => {
  const { fecha } = await fila("SELECT DATE_FORMAT(fecha_vencimiento, '%Y-%m-%d') AS fecha FROM existencia WHERE id_existencia = 15");
  const suma = bien(await pedir('POST', '/inventario/entradas', { idProducto: 12, loteFabricante: 'ad-1127', fechaVencimiento: fecha,
    cantidad: 10, motivo: 'Factura F001-123' }), 201);
  assert.deepEqual([suma.existencia.id, suma.existencia.cantidad, await stock(15)], [15, 34, 34]);
  assert.deepEqual([suma.movimiento.tipo, suma.movimiento.cantidad, suma.movimiento.existencia.id, suma.movimiento.usuario],
    ['ENTRADA', 10, 15, 'Administrador de prueba']);
  const nueva = bien(await pedir('POST', '/inventario/entradas', { idProducto: 12, loteFabricante: 'AD-1201',
    fechaVencimiento: '2030-12-01', cantidad: 5 }), 201).existencia;
  assert.ok(nueva.id > 15);
  const otraVez = bien(await pedir('POST', '/inventario/entradas', { idProducto: 12, loteFabricante: 'AD-1201',
    fechaVencimiento: '2030-12-01', cantidad: 2 }), 201).existencia;
  assert.deepEqual([otraVez.id, otraVez.cantidad], [nueva.id, 7]);
  // NULL en el vencimiento también choca (COALESCE del índice único): suma a la existencia 4.
  const grano = bien(await pedir('POST', '/inventario/entradas', { idProducto: 6, cantidad: 8 }), 201).existencia;
  assert.deepEqual([grano.id, grano.loteFabricante, grano.cantidad], [4, 'SIN-LOTE', 128]);
  assert.equal(await numero('SELECT COUNT(*) FROM existencia WHERE id_producto = 6'), 1);

  assert.equal((await pedir('POST', '/inventario/entradas', { idProducto: 12, cantidad: 1 })).data.campos.fechaVencimiento,
    'Indique la fecha de vencimiento.');
  assert.equal((await pedir('POST', '/inventario/entradas', { idProducto: 1, cantidad: 1 })).data.tipo, 'PRODUCTO_NO_VALIDO');
  await sinDescuadres();

  const kardex = bien(await pedir('GET', `/inventario/movimientos?existencia=${nueva.id}&porPagina=1`));
  assert.deepEqual([kardex.total, kardex.movimientos.length, kardex.movimientos[0].cantidad], [2, 1, 2]);
  const entradasHoy = bien(await pedir('GET', '/inventario/movimientos?tipo=ENTRADA&producto=12&desde=2026-01-01'));
  assert.ok(entradasHoy.movimientos.every(m => m.tipo === 'ENTRADA' && m.producto.id === 12));
});

test('PI-S5-3: ajustes con UPDATE condicionado: SIN_STOCK, dos ajustes simultáneos y CHECK del motivo (RN02, RNF08)', async () => {
  const ajuste = (cantidad, idExistencia = 5) => pedir('POST', '/inventario/ajustes',
    { idExistencia, cantidad, motivo: 'Merma por humedad en almacén' });
  assert.equal(bien(await ajuste(-2), 201).existencia.cantidad, 38);
  const negativo = await ajuste(-999);
  assert.deepEqual([negativo.status, negativo.data.tipo], [409, 'SIN_STOCK']);
  assert.equal((await ajuste(1, 99999)).status, 404);
  const simultaneos = await Promise.all([ajuste(-30), ajuste(-30)]);
  assert.deepEqual(simultaneos.map(r => r.status).sort(), [201, 409]);
  assert.equal(await stock(5), 8);
  // La base rechaza por sí misma un AJUSTE sin motivo suficiente y un saldo negativo.
  await assert.rejects(pool.query("INSERT INTO movimiento_inventario (id_existencia, tipo, cantidad, motivo, id_usuario) VALUES (5, 'AJUSTE', -1, 'no', ?)",
    [entorno.adminId]), (err) => err.errno === 3819);
  await assert.rejects(pool.query('UPDATE existencia SET cantidad = -1 WHERE id_existencia = 5'), (err) => err.errno === 3819);
  await sinDescuadres();
  const vendedor = await crearVendedor();
  assert.equal((await llamar('POST', '/inventario/ajustes', { idExistencia: 5, cantidad: -1, motivo: 'Conteo físico' }, vendedor)).status, 403);
  assert.equal((await llamar('GET', '/inventario/alertas', undefined, vendedor)).status, 200);
  assert.equal((await llamar('GET', '/metricas/resumen', undefined, vendedor)).status, 403);
});

test('PI-S5-4: catálogo administrable: compatibilidad de categoría (13.1), duplicados por colación y ficha (HU011, RNF05)', async () => {
  const vacuna = await pedir('PATCH', '/productos/10', { idCategoria: 2 });
  assert.deepEqual([vacuna.status, vacuna.data.tipo], [409, 'CATEGORIA_NO_COMPATIBLE']);
  assert.equal(bien(await pedir('PATCH', '/productos/11', { idCategoria: 4 })).producto.categoria.id, 4);
  const tipo = await pedir('PATCH', '/categorias/4', { tipoControl: 'STOCK' });
  assert.deepEqual([tipo.status, tipo.data.tipo], [409, 'CATEGORIA_CON_PRODUCTOS']);

  // utf8mb4_spanish_ci: «GRANOS» = «Granos» y «maíz … ENTERO» = «Maíz … entero»: 1062 traducido a 409, nunca 500.
  const categoria = await pedir('POST', '/categorias', { nombre: 'GRANOS', tipoControl: 'STOCK' });
  assert.deepEqual([categoria.status, categoria.data.mensaje], [409, 'Ya existe una categoría con ese nombre.']);
  const producto = await pedir('PATCH', '/productos/7', { nombre: 'maiz amarillo duro ENTERO' });
  assert.deepEqual([producto.status, producto.data.mensaje], [409, 'Ya existe un producto con ese nombre.']);

  const nueva = bien(await pedir('POST', '/categorias', { nombre: 'Equipos de crianza', tipoControl: 'STOCK', orden: 6 }), 201).categoria;
  const creado = bien(await pedir('POST', '/productos', { idCategoria: nueva.id, nombre: 'Bebedero de 4 litros',
    descripcion: 'Bebedero plástico para pollitos.', precioUnitario: 12.5, unidadMedida: 'unidad', stockMinimo: 3,
    fichaTecnica: [{ atributo: 'Capacidad', valor: '4 litros' }, { atributo: 'Material', valor: 'Plástico' }] }), 201).producto;
  assert.deepEqual(creado.fichaTecnica.map(f => f.atributo), ['Capacidad', 'Material']);
  // Recién creado y sin existencias: aparece bajo su stock mínimo.
  assert.ok(bien(await pedir('GET', '/inventario/alertas')).bajoMinimo.some(a => a.idProducto === creado.id));
  const ficha = [{ atributo: 'Material', valor: 'Polipropileno' }, { atributo: 'Capacidad', valor: '4 L' }];
  assert.deepEqual(bien(await pedir('PUT', `/productos/${creado.id}/ficha`, { fichaTecnica: ficha })).fichaTecnica, ficha);
  assert.equal(await numero('SELECT COUNT(*) FROM ficha_tecnica WHERE id_producto = ?', [creado.id]), 2);
  const tipoVacia = bien(await pedir('PATCH', `/categorias/${nueva.id}`, { activo: false })).categoria;
  assert.equal(tipoVacia.activo, false);
  assert.ok(!bien(await llamar('GET', '/categorias')).categorias.some(c => c.id === nueva.id));
  assert.ok(bien(await pedir('GET', '/categorias?alcance=todos')).categorias.some(c => c.id === nueva.id && !c.activo));
  assert.equal((await llamar('GET', `/productos/${creado.id}`)).status, 404);
  assert.equal(bien(await pedir('GET', `/productos/${creado.id}?alcance=todos`)).producto.stockMinimo, 3);
  assert.equal(bien(await pedir('GET', '/productos?alcance=todos&porPagina=48')).total, 13);
});

async function crearVendedor() {
  const email = 'vendedor@prueba.invalid';
  bien(await pedir('POST', '/usuarios', { nombre: 'Vendedor de prueba', email, password: 'Pruebas2026', rol: 'VENDEDOR' }), 201);
  return bien(await llamar('POST', '/auth/login', { email, password: 'Pruebas2026' })).token;
}
