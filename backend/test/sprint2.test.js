import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearAuthService } from '../src/service/AuthService.js';
import { crearReposEnMemoria } from './apoyo.js';

test('S2: un token emitido antes de desactivar la cuenta deja de ser válido', async () => {
  const repos = crearReposEnMemoria();
  const auth = crearAuthService({ repos, jwtSecreto: 'solo-pruebas-sprint2-secreto-local', rondasBcrypt: 4 });
  const id = await repos.usuarios.crear({ nombre: 'Admin', email: 'admin@s2.test', passwordHash: await auth.hashearPassword('Prueba123'), rol: 'ADMIN' });
  const { token } = await auth.login({ email: 'admin@s2.test', password: 'Prueba123' });
  repos.estado.usuarios.find(u => u.id === id).activo = false;
  await assert.rejects(() => auth.sesionVigente(token), { tipo: 'NO_AUTENTICADO', status: 401 });
});

test('S2: el rol vigente prevalece sobre el rol antiguo del JWT', async () => {
  const repos = crearReposEnMemoria();
  const auth = crearAuthService({ repos, jwtSecreto: 'solo-pruebas-sprint2-secreto-local', rondasBcrypt: 4 });
  const id = await repos.usuarios.crear({ nombre: 'Admin', email: 'admin@s2.test', passwordHash: await auth.hashearPassword('Prueba123'), rol: 'ADMIN' });
  const { token } = await auth.login({ email: 'admin@s2.test', password: 'Prueba123' });
  repos.estado.usuarios.find(u => u.id === id).rol = 'VENDEDOR';
  assert.equal((await auth.sesionVigente(token)).rol, 'VENDEDOR');
});
