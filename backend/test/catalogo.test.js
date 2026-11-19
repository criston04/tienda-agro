import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escenario } from './apoyo/http.js';

test('el catálogo encuentra maíz sin tilde y conserva la disponibilidad en el detalle', async (t) => {
  const { pedir } = await escenario(t);
  const { status, cuerpo } = await pedir('/productos?buscar=maiz');
  assert.equal(status, 200);
  assert.deepEqual(cuerpo.productos.map(p => p.id), [6, 7]);
  const detalle = (await pedir('/productos/6')).cuerpo.producto;
  assert.deepEqual(detalle.disponibilidad, cuerpo.productos[0].disponibilidad);
  assert.equal(detalle.disponibilidad.cantidad, 120);
  assert.equal(detalle.fichaTecnica[0].atributo, 'Especie de destino');
});
