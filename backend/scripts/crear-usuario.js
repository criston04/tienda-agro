/**
 * Crea un usuario del personal (VENDEDOR o ADMIN) directamente en la base de datos.
 * La contraseña se lee de la variable NUEVO_USUARIO_PASSWORD para que no quede en el
 * historial de la terminal.
 *
 * Uso (PowerShell):
 *   $env:NUEVO_USUARIO_PASSWORD="Clave2026segura"; npm run crear-usuario -- admin@tienda.pe "Administrador General" ADMIN
 */
import bcrypt from 'bcryptjs';
import { config } from '../src/config/env.js';
import { crearPool } from '../src/repository/db.js';
import { crearRepositorios } from '../src/repository/index.js';
import { ROLES } from '../src/model/Usuario.js';

const [email, nombre, rol = 'VENDEDOR'] = process.argv.slice(2);
const password = process.env.NUEVO_USUARIO_PASSWORD ?? '';

if (!email || !nombre || !ROLES.includes(rol) || rol === 'CLIENTE') {
  console.error('Uso: npm run crear-usuario -- <email> "<nombre>" <VENDEDOR|ADMIN>');
  process.exit(2);
}
if (password.length < 8) {
  console.error('Defina NUEVO_USUARIO_PASSWORD con al menos 8 caracteres.');
  process.exit(2);
}

const pool = crearPool(config.db);
try {
  const repos = crearRepositorios(pool);
  const id = await repos.usuarios.crear({
    nombre, email: email.trim().toLowerCase(), passwordHash: await bcrypt.hash(password, 10), rol,
  });
  console.log(`Usuario ${rol} creado con id ${id}.`);
} catch (err) {
  console.error(err.code === 'ER_DUP_ENTRY' ? 'Ya existe un usuario con ese correo.' : err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
