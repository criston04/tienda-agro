import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escenario } from './apoyo/http.js';

/**
 * Sprint 5, panel de métricas (HU015; RF14) sobre repositorios en memoria. Hoy fijo: 2026-11-09.
 * Lotes: 1 (pollitos, 16/11, 3.20), 2 (pollitos, 23/11, 3.20), 4 (conejos, 19/11, 28.00), 5 (conejos, 09/12, 30.00).
 */
test('PS-S5-7: ventas del periodo sin cancelados, inventario crítico igual a las alertas y lotes más demandados (HU015)', async (t) => {
  const { pedir, cuenta } = await escenario(t);
  const exito = (r, status = 200) => {
    assert.equal(r.status, status, JSON.stringify(r.cuerpo));
    return r.cuerpo;
  };
  const admin = await cuenta('ADMIN');
  const vendedor = await cuenta('VENDEDOR');
  const cliente = await cuenta('CLIENTE');
  const confirmado = async (lineas) => {
    const { pedido } = exito(await pedir('/pedidos', 'POST', { lineas }, cliente.token), 201);
    return exito(await pedir(`/pedidos/${pedido.id}/confirmar`, 'POST', undefined, cliente.token)).pedido;
  };
  const a = await confirmado([{ idProducto: 1, idLoteAnimal: 1, cantidad: 100 }, { idProducto: 2, idLoteAnimal: 4, cantidad: 10 }]);
  const b = await confirmado([{ idProducto: 3, cantidad: 2 }, { idProducto: 1, idLoteAnimal: 2, cantidad: 30 }]);
  const c = await confirmado([{ idProducto: 2, idLoteAnimal: 5, cantidad: 40 }]);
  exito(await pedir(`/pedidos/${c.id}/cancelar`, 'POST', { motivo: 'Prueba de métricas' }, cliente.token));
  // Un borrador PENDIENTE tampoco es venta.
  exito(await pedir('/pedidos', 'POST', { lineas: [{ idProducto: 6, cantidad: 1 }] }, cliente.token), 201);
  assert.deepEqual([a.total, b.total], [600, 332]);

  const resumen = exito(await pedir('/metricas/resumen', 'GET', undefined, admin.token));
  assert.deepEqual(resumen.periodo, { desde: '2026-11-01', hasta: '2026-11-09' });
  assert.deepEqual(resumen.ventas, { pedidos: 2, importe: 932, porDia: [{ fecha: '2026-11-09', pedidos: 2, importe: 932 }] });
  const alertas = exito(await pedir('/inventario/alertas', 'GET', undefined, admin.token));
  assert.deepEqual(resumen.inventarioCritico, { bajoMinimo: alertas.bajoMinimo, porVencer: alertas.porVencer });
  assert.deepEqual(resumen.lotesMasDemandados.map(l => [l.idLote, l.reservado, l.cupoTotal]), [[1, 100, 2000], [2, 30, 2000], [4, 10, 60]]);
  assert.deepEqual(resumen.lotesMasDemandados[0].producto, { id: 1, nombre: 'Pollito BB Cobb 500' });
  assert.equal(resumen.lotesMasDemandados[0].fechaEntrega, '2026-11-16');

  const otro = exito(await pedir('/metricas/resumen?desde=2026-11-20&hasta=2026-11-30', 'GET', undefined, admin.token));
  assert.deepEqual(otro.ventas, { pedidos: 0, importe: 0, porDia: [] });
  assert.deepEqual(otro.lotesMasDemandados.map(l => l.idLote), [2]);

  const invertido = await pedir('/metricas/resumen?desde=2026-11-09&hasta=2026-11-01', 'GET', undefined, admin.token);
  assert.deepEqual([invertido.status, invertido.cuerpo.campos.hasta], [400, 'La fecha final debe ser igual o posterior a la inicial.']);
  const futuro = await pedir('/metricas/resumen?desde=2026-12-01', 'GET', undefined, admin.token);
  assert.equal(futuro.cuerpo.campos.hasta, 'La fecha final debe ser igual o posterior a la inicial.');
  const largo = await pedir('/metricas/resumen?desde=2025-10-01&hasta=2026-11-04', 'GET', undefined, admin.token);
  assert.deepEqual([largo.status, largo.cuerpo.campos.desde], [400, 'El periodo admite hasta 366 días.']);
  // 366 días exactos (año bisiesto completo) sí se admiten.
  exito(await pedir('/metricas/resumen?desde=2028-01-01&hasta=2028-12-31', 'GET', undefined, admin.token));
  const formato = await pedir('/metricas/resumen?desde=2026-02-30&hasta=ayer', 'GET', undefined, admin.token);
  assert.deepEqual(Object.keys(formato.cuerpo.campos).sort(), ['desde', 'hasta']);
  assert.equal((await pedir('/metricas/resumen', 'GET', undefined, vendedor.token)).status, 403);
  assert.equal((await pedir('/metricas/resumen')).status, 401);
});
