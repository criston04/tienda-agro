import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escenario } from './apoyo/http.js';

test('los lotes públicos son futuros y abiertos y el alcance total exige personal', async (t) => {
  const { pedir, cuenta } = await escenario(t);
  assert.deepEqual((await pedir('/lotes')).cuerpo.lotes.map(l => l.id), [1, 4, 2, 3, 5]);
  assert.equal((await pedir('/lotes?alcance=todos')).status, 401);
  const vendedor = await cuenta('VENDEDOR');
  const { cuerpo } = await pedir('/lotes?alcance=todos', 'GET', undefined, vendedor.token);
  assert.deepEqual(cuerpo.lotes.map(l => l.id), [5, 3, 7, 2, 4, 1, 6]);
});
