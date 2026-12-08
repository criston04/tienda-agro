import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escenario } from './apoyo/http.js';

/**
 * Sprint 5, inventario (HU011; RF12; RN02, RN03) sobre repositorios en memoria. Hoy fijo: 2026-11-09.
 * Existencias de ejemplo: 15 = AD3E (producto 12) lote AD-1127, vence 09/11/2027, 24 frascos; 5 = maíz molido (7), 40 sacos.
 */
async function preparar(t) {
  const esc = await escenario(t);
  const exito = (r, status = 200) => {
    assert.equal(r.status, status, JSON.stringify(r.cuerpo));
    return r.cuerpo;
  };
  const existencia = (id) => esc.repos.estado.existencias.find(x => x.id === id);
  const kardex = (id) => esc.repos.estado.movimientos.filter(m => m.idExistencia === id).reduce((s, m) => s + m.cantidad, 0);
  const sinDescuadres = () => {
    for (const x of esc.repos.estado.existencias) assert.equal(kardex(x.id), x.cantidad, `kárdex de la existencia ${x.id}`);
  };
  return { ...esc, exito, existencia, kardex, sinDescuadres };
}

test('PS-S5-1: la entrada suma al mismo lote o crea la existencia y escribe la ENTRADA (HU011, RN03)', async (t) => {
  const { pedir, cuenta, exito, existencia, repos, sinDescuadres } = await preparar(t);
  const vendedor = await cuenta('VENDEDOR');
  const entrada = (cuerpo) => pedir('/inventario/entradas', 'POST', cuerpo, vendedor.token);

  const suma = exito(await entrada({ idProducto: 12, loteFabricante: ' ad-1127 ', fechaVencimiento: '2027-11-09',
    cantidad: 10, motivo: 'Factura F001-123' }), 201);
  assert.equal(suma.existencia.id, 15);
  assert.equal(suma.existencia.cantidad, 34);
  assert.equal(existencia(15).cantidad, 34);
  assert.deepEqual([suma.movimiento.tipo, suma.movimiento.cantidad, suma.movimiento.idExistencia, suma.movimiento.motivo],
    ['ENTRADA', 10, 15, 'Factura F001-123']);
  assert.equal(suma.movimiento.usuario, 'VENDEDOR 1');
  assert.deepEqual(suma.existencia.producto, { id: 12, nombre: 'Vitaminas AD3E solución oral', unidadMedida: 'frasco de 100 ml',
    tipoControl: 'STOCK_CON_VENCIMIENTO' });

  const nueva = exito(await entrada({ idProducto: 12, loteFabricante: 'AD-1201', fechaVencimiento: '2027-12-01', cantidad: 5 }), 201);
  assert.equal(nueva.existencia.id, 16);
  assert.deepEqual([nueva.existencia.cantidad, nueva.existencia.vendible, nueva.existencia.diasParaVencer], [5, true, 387]);
  // Mismo lote con otra fecha es otra existencia (uq_existencia_lote incluye el vencimiento).
  assert.equal(exito(await entrada({ idProducto: 12, loteFabricante: 'AD-1201', fechaVencimiento: '2027-12-02', cantidad: 1 }), 201)
    .existencia.id, 17);
  // Grano sin fecha: lote por defecto SIN-LOTE, suma a la existencia 4.
  const grano = exito(await entrada({ idProducto: 6, cantidad: 8 }), 201);
  assert.deepEqual([grano.existencia.id, grano.existencia.loteFabricante, grano.existencia.cantidad], [4, 'SIN-LOTE', 128]);

  const movimientos = repos.estado.movimientos.length;
  const sinFecha = await entrada({ idProducto: 12, cantidad: 3 });
  assert.equal(sinFecha.status, 400);
  assert.equal(sinFecha.cuerpo.campos.fechaVencimiento, 'Indique la fecha de vencimiento.');
  const pollito = await entrada({ idProducto: 1, cantidad: 3 });
  assert.deepEqual([pollito.status, pollito.cuerpo.tipo, pollito.cuerpo.mensaje], [409, 'PRODUCTO_NO_VALIDO', 'El producto no se controla por stock.']);
  const inexistente = await entrada({ idProducto: 999, cantidad: 3 });
  assert.equal(inexistente.cuerpo.campos.idProducto, 'Seleccione un producto válido.');
  const mal = await entrada({ idProducto: 'x', loteFabricante: 'lote con espacios', fechaVencimiento: '2027-02-30', cantidad: 0 });
  assert.equal(mal.status, 400);
  assert.deepEqual(Object.keys(mal.cuerpo.campos).sort(), ['cantidad', 'fechaVencimiento', 'idProducto', 'loteFabricante']);
  assert.equal(repos.estado.movimientos.length, movimientos);
  sinDescuadres();

  assert.equal((await pedir('/inventario/entradas', 'POST', { idProducto: 6, cantidad: 1 })).status, 401);
  const cliente = await cuenta('CLIENTE');
  assert.equal((await pedir('/inventario/entradas', 'POST', { idProducto: 6, cantidad: 1 }, cliente.token)).status, 403);
  assert.equal((await pedir('/inventario/existencias', 'GET', undefined, cliente.token)).status, 403);
});

test('PS-S5-2: el ajuste exige ADMIN y motivo, no deja stock negativo y el kárdex cuadra (HU011, RN02)', async (t) => {
  const { pedir, cuenta, exito, existencia, repos, sinDescuadres } = await preparar(t);
  const admin = await cuenta('ADMIN');
  const vendedor = await cuenta('VENDEDOR');
  const ajuste = (cuerpo, token = admin.token) => pedir('/inventario/ajustes', 'POST', cuerpo, token);

  assert.equal((await ajuste({ idExistencia: 5, cantidad: -2, motivo: 'Merma por humedad' }, vendedor.token)).status, 403);
  const r = exito(await ajuste({ idExistencia: 5, cantidad: -2, motivo: '  Merma por humedad en almacén  ' }), 201);
  assert.deepEqual([r.existencia.cantidad, r.movimiento.tipo, r.movimiento.cantidad, r.movimiento.motivo],
    [38, 'AJUSTE', -2, 'Merma por humedad en almacén']);
  assert.equal(exito(await ajuste({ idExistencia: 5, cantidad: 3, motivo: 'Conteo físico' }), 201).existencia.cantidad, 41);

  const movimientos = repos.estado.movimientos.length;
  const negativo = await ajuste({ idExistencia: 5, cantidad: -999, motivo: 'Conteo físico' });
  assert.deepEqual([negativo.status, negativo.cuerpo.tipo, negativo.cuerpo.mensaje], [409, 'SIN_STOCK', 'El ajuste dejaría el stock en negativo.']);
  assert.equal(existencia(5).cantidad, 41);
  // Se puede dejar en cero, nunca debajo.
  assert.equal(exito(await ajuste({ idExistencia: 11, cantidad: -4, motivo: 'Baja por vencimiento' }), 201).existencia.cantidad, 0);
  const noExiste = await ajuste({ idExistencia: 999, cantidad: 1, motivo: 'Conteo físico' });
  assert.deepEqual([noExiste.status, noExiste.cuerpo.mensaje], [404, 'No existe la existencia indicada.']);
  const mal = await ajuste({ idExistencia: 5, cantidad: 0, motivo: 'Poco' });
  assert.equal(mal.status, 400);
  assert.deepEqual(Object.keys(mal.cuerpo.campos).sort(), ['cantidad', 'motivo']);
  assert.equal(repos.estado.movimientos.length, movimientos + 1);
  sinDescuadres();

  // Kárdex: filtros por tipo, producto y existencia; orden del más reciente al más antiguo.
  const ajustes = exito(await pedir('/inventario/movimientos?tipo=AJUSTE', 'GET', undefined, vendedor.token));
  assert.deepEqual(ajustes.movimientos.map(m => [m.existencia.id, m.cantidad]), [[11, -4], [5, 3], [5, -2]]);
  assert.equal(ajustes.movimientos[2].producto.nombre, 'Maíz amarillo duro molido');
  assert.equal(ajustes.movimientos[0].usuario, 'ADMIN 1');
  const delProducto = exito(await pedir('/inventario/movimientos?producto=7&porPagina=2', 'GET', undefined, vendedor.token));
  assert.deepEqual([delProducto.total, delProducto.movimientos.length, delProducto.porPagina], [3, 2, 2]);
  const hoy = exito(await pedir('/inventario/movimientos?existencia=5&desde=2026-11-09&hasta=2026-11-09', 'GET', undefined, admin.token));
  assert.deepEqual(hoy.movimientos.map(m => m.tipo), ['AJUSTE', 'AJUSTE', 'ENTRADA']);
  assert.equal(exito(await pedir('/inventario/movimientos?desde=2026-11-10', 'GET', undefined, admin.token)).total, 0);
  const malo = await pedir('/inventario/movimientos?tipo=ROBO&desde=2026-11-10&hasta=2026-11-01&producto=0', 'GET', undefined, admin.token);
  assert.deepEqual(Object.keys(malo.cuerpo.campos).sort(), ['hasta', 'producto', 'tipo']);
});

test('PS-S5-3: alertas de vencimiento (< 15 días) y de stock mínimo; existencias con stock vendible (HU011, RN03)', async (t) => {
  const { pedir, cuenta, exito } = await preparar(t);
  const vendedor = await cuenta('VENDEDOR');
  const alertas = exito(await pedir('/inventario/alertas', 'GET', undefined, vendedor.token));
  assert.equal(alertas.diasMinimos, 15);
  assert.deepEqual(alertas.porVencer.map(a => [a.idExistencia, a.diasParaVencer]), [[11, -5], [10, 8], [6, 10], [13, 14]]);
  assert.deepEqual(alertas.porVencer[0].producto, { id: 11, nombre: 'Complejo B con electrolitos polvo soluble' });
  assert.deepEqual(alertas.bajoMinimo.map(a => [a.idProducto, a.stockVendible, a.stockMinimo]), [[5, 25, 30], [10, 0, 5]]);

  const ad3e = exito(await pedir('/inventario/existencias?producto=12', 'GET', undefined, vendedor.token)).existencias;
  assert.deepEqual(ad3e.map(x => [x.id, x.vendible, x.diasParaVencer]), [[13, false, 14], [14, true, 15], [15, true, 365]]);
  const todas = exito(await pedir('/inventario/existencias', 'GET', undefined, vendedor.token)).existencias;
  assert.equal(todas.length, 15);
  assert.deepEqual(todas.find(x => x.id === 4).diasParaVencer, null);
  assert.equal(todas.find(x => x.id === 4).vendible, true);
  assert.equal((await pedir('/inventario/existencias?soloConSaldo=quizas', 'GET', undefined, vendedor.token)).status, 400);
  assert.equal((await pedir('/inventario/alertas')).status, 401);
});

test('PS-S5-3b: una entrada nueva de la vacuna la saca de bajo mínimo; el ajuste a cero la quita de por vencer (HU011, HU015)', async (t) => {
  const { pedir, cuenta, exito } = await preparar(t);
  const admin = await cuenta('ADMIN');
  exito(await pedir('/inventario/entradas', 'POST', { idProducto: 10, loteFabricante: 'NC-0327', fechaVencimiento: '2027-03-01',
    cantidad: 5 }, admin.token), 201);
  exito(await pedir('/inventario/ajustes', 'POST', { idExistencia: 10, cantidad: -6, motivo: 'Baja de frascos por vencer' }, admin.token), 201);
  const alertas = exito(await pedir('/inventario/alertas', 'GET', undefined, admin.token));
  assert.deepEqual(alertas.bajoMinimo.map(a => a.idProducto), [5]);
  assert.deepEqual(alertas.porVencer.map(a => a.idExistencia), [11, 6, 13]);
});

test('PS-S5-2b: dos ajustes simultáneos de -30 sobre 40 sacos: uno pasa y el otro recibe SIN_STOCK (RN02, RNF08)', async (t) => {
  const { pedir, cuenta, existencia, sinDescuadres, repos } = await preparar(t);
  const admin = await cuenta('ADMIN');
  const respuestas = await Promise.all([1, 2].map(() => pedir('/inventario/ajustes', 'POST',
    { idExistencia: 5, cantidad: -30, motivo: 'Conteo físico de fin de mes' }, admin.token)));
  assert.deepEqual(respuestas.map(r => r.status).sort(), [201, 409]);
  assert.equal(respuestas.find(r => r.status === 409).cuerpo.tipo, 'SIN_STOCK');
  assert.equal(existencia(5).cantidad, 10);
  sinDescuadres();
  // Un error tardío dentro de la transacción revierte la suma a la existencia (RNF08).
  await assert.rejects(repos.transaccion(async (tx) => {
    await tx.existencias.sumarOCrear({ idProducto: 7, loteFabricante: 'MM-2611', fechaVencimiento: existencia(5).fechaVencimiento, cantidad: 5 });
    await tx.existencias.registrarMovimiento({ idExistencia: 5, tipo: 'AJUSTE', cantidad: 5, motivo: 'no', idUsuario: admin.id });
  }), (err) => err.errno === 3819);
  assert.equal(existencia(5).cantidad, 10);
  sinDescuadres();
});
