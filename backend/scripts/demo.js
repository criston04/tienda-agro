/**
 * Modo demostración: levanta la API completa SIN MySQL y SIN gastar créditos de json.pe.
 *  - Base de datos en memoria (se pierde al detener el proceso).
 *  - json.pe simulado en el mismo proceso (RUC 20552103816, DNI 12345678; ver test/mock).
 *  - Dos usuarios del personal creados al arrancar (credenciales abajo, solo para la demo).
 *
 * Uso: npm run demo      (y en otra terminal, en frontend/: npm run dev)
 */
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { crearApp } from '../src/app.js';
import { crearMockJsonPe } from '../test/mock/mock-json-pe.js';
import { crearReposEnMemoria, levantar } from '../test/apoyo.js';

const PUERTO = Number(process.env.PORT) || 4000;
const PERSONAL = [
  { nombre: 'Administrador Demo', email: 'admin@demo.pe', rol: 'ADMIN' },
  { nombre: 'Vendedor Demo', email: 'vendedor@demo.pe', rol: 'VENDEDOR' },
];
const CLAVE_DEMO = 'Demo2026';

const { servidor: servidorMock } = crearMockJsonPe({ demoraMs: 4_000 });
const mock = await levantar(servidorMock);

const repos = crearReposEnMemoria();
for (const u of PERSONAL) {
  await repos.usuarios.crear({ ...u, passwordHash: await bcrypt.hash(CLAVE_DEMO, 10) });
}

const app = crearApp({
  repos,
  config: {
    origenFrontend: process.env.FRONTEND_ORIGIN || 'http://localhost:3000',
    jsonPe: { baseUrl: `${mock.url}/api`, token: 'token-demo', timeoutMs: 2500, cacheMinutos: 10 },
    jwt: { secreto: randomBytes(48).toString('base64url'), expiraEn: '8h' },
    limites: { consultasAnonimasPorMinuto: 10, consultasPersonalPorMinuto: 60, loginPorMinuto: 10 },
    diasVigenciaVerificacion: 30,
  },
});

app.listen(PUERTO, () => {
  console.log(`[demo] API en http://localhost:${PUERTO}/api  (base de datos en memoria, json.pe simulado)`);
  console.log(`[demo] Personal: admin@demo.pe / vendedor@demo.pe  -  clave ${CLAVE_DEMO}`);
  console.log('[demo] Documentos: DNI 12345678 (ok), 87654321 (no existe) · RUC 20552103816 (ok), 20000000028 (servicio caído)');
});
