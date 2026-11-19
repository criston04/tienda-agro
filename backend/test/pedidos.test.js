import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escenario } from './apoyo/http.js';

test('la confirmación mixta descuenta FEFO a la fecha de recojo y registra el kárdex', async (t) => {
  const { pedir, cuenta, repos } = await escenario(t);
  const { token } = await cuenta('CLIENTE');
  const lineas = [{ idProducto: 12, cantidad: 2 }, { idProducto: 1, idLoteAnimal: 1, cantidad: 100 }];
  const guardado = await pedir('/pedidos', 'POST', { lineas }, token);
  assert.equal(guardado.status, 201);
  const { pedido } = guardado.cuerpo;
  assert.equal(pedido.total, 357);
  assert.equal(repos.estado.lotes[0].cupoDisponible, 2000);
  const confirmacion = await pedir('/pedidos/' + pedido.id + '/confirmar', 'POST', undefined, token);
  assert.equal(confirmacion.status, 200);
  assert.equal(confirmacion.cuerpo.pedido.fechaRecojo, '2026-11-16');
  assert.equal(confirmacion.cuerpo.pedido.estado, 'CONFIRMADO');
  assert.deepEqual(confirmacion.cuerpo.pedido.lineas.map(l => l.idProducto), [12, 1]);
  assert.equal(repos.estado.lotes[0].cupoDisponible, 1900);
  assert.equal(repos.estado.existencias.find(e => e.id === 14).cantidad, 5);
  assert.equal(repos.estado.existencias.find(e => e.id === 15).cantidad, 22);
  assert.equal(repos.estado.movimientos.at(-1).cantidad, -2);
});
