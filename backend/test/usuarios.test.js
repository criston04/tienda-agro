import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escenario } from './apoyo/http.js';

test('una carrera entre dos administradores deja exactamente uno activo', async (t) => {
  const { pedir, cuenta, repos } = await escenario(t);
  const a = await cuenta('ADMIN');
  const b = await cuenta('ADMIN');
  const cambios = await Promise.all([
    pedir('/usuarios/' + b.id, 'PATCH', { activo: false }, a.token),
    pedir('/usuarios/' + a.id, 'PATCH', { activo: false }, b.token),
  ]);
  assert.equal(cambios.filter(r => r.status === 200).length, 1);
  // Si la primera baja termina antes de autenticar la segunda petición, su JWT ya
  // no es vigente (401). Si ambas se autenticaron antes, protege ULTIMO_ADMIN.
  const rechazo = cambios.find(r => r.status !== 200);
  assert.ok([401, 409].includes(rechazo.status));
  assert.equal(rechazo.cuerpo.tipo, rechazo.status === 401 ? 'NO_AUTENTICADO' : 'ULTIMO_ADMIN');
  assert.equal(repos.estado.usuarios.filter(u => u.rol === 'ADMIN' && u.activo).length, 1);
});
