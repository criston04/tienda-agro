import { config } from './config/env.js';
import { crearApp } from './app.js';
import { crearPool } from './repository/db.js';
import { crearRepositorios } from './repository/index.js';

if (config.jwt.secreto.length < 32) {
  console.error('Falta JWT_SECRET (mínimo 32 caracteres). Revise el archivo .env (ver .env.example).');
  process.exit(3);
}
if (!config.jsonPe.token) {
  console.warn('Aviso: APIPERU_TOKEN no está configurado. Los registros se harán en modo manual.');
}

const pool = crearPool(config.db);
try {
  await pool.query('SELECT 1');
} catch (err) {
  console.error(`No se pudo conectar a MySQL en ${config.db.host}:${config.db.port} (${err.code ?? err.message}).`);
  console.error('Verifique que el servidor esté activo y que database/schema.sql se haya ejecutado.');
  process.exit(3);
}

const app = crearApp({ config, repos: crearRepositorios(pool) });
app.listen(config.puerto, () => {
  console.log(`API de la tienda agropecuaria en http://localhost:${config.puerto}/api`);
  console.log(`json.pe: ${config.jsonPe.baseUrl} (tiempo máximo ${config.jsonPe.timeoutMs} ms)`);
});
