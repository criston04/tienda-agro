import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { prepararBase } from './entorno.js';
import { crearRepositorios } from '../src/repository/index.js';
import { prepararCuentasDemo } from '../scripts/cuentas-demo.js';

/**
 * Cierre del software contra MySQL 8.4 real: las cuentas de demostración de despliegue/demo.ps1
 * (UsuarioRepository.cambiarPassword) y las ilustraciones de datos_ejemplo.sql.
 */
test('PC-M1: demo.ps1 crea las cuentas del personal y, al volver a arrancar, solo renueva su clave', async (t) => {
  const pool = await prepararBase();
  t.after(() => pool.end());
  const repos = crearRepositorios(pool);
  const claves = ['Abcd-2345-xy', 'Efgh-6789-zw', 'Hjkm-2233-pq', 'Npqr-4455-rs'];
  let n = 0;
  const generarClave = () => claves[n++];
  assert.deepEqual((await prepararCuentasDemo({ repos, generarClave, rondasBcrypt: 4 })).map((c) => c.accion), ['creada', 'creada']);
  const admin = await repos.usuarios.buscarPorEmail('admin@demo.pe');
  await repos.usuarios.actualizar(admin.id, { activo: false });
  assert.deepEqual((await prepararCuentasDemo({ repos, generarClave, rondasBcrypt: 4 })).map((c) => c.accion),
    ['clave renovada', 'clave renovada']);
  const [filas] = await pool.query("SELECT email, rol, activo, password_hash FROM usuario WHERE email LIKE '%@demo.pe' ORDER BY email");
  assert.deepEqual(filas.map((f) => [f.email, f.rol, f.activo]), [['admin@demo.pe', 'ADMIN', 1], ['vendedor@demo.pe', 'VENDEDOR', 1]]);
  assert.ok(await bcrypt.compare('Hjkm-2233-pq', filas[0].password_hash));
  assert.ok(await bcrypt.compare('Npqr-4455-rs', filas[1].password_hash));
  assert.ok(!(await bcrypt.compare('Abcd-2345-xy', filas[0].password_hash)), 'la clave del arranque anterior ya no sirve');
});

test('PC-M2: los productos de datos_ejemplo.sql apuntan a las ilustraciones SVG', async (t) => {
  const pool = await prepararBase();
  t.after(() => pool.end());
  const [filas] = await pool.query('SELECT imagen_url FROM producto ORDER BY id_producto');
  assert.equal(filas.length, 12);
  assert.ok(filas.every((f) => /^\/img\/productos\/[a-z0-9-]+\.svg$/.test(f.imagen_url)), JSON.stringify(filas));
});
