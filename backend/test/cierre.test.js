import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import bcrypt from 'bcryptjs';
import { crearApp } from '../src/app.js';
import { validarProducto } from '../src/dto/ProductoDTO.js';
import { validarPassword } from '../src/dto/AuthDTO.js';
import { CUENTAS_DEMO, generarClaveDemo, prepararCuentasDemo } from '../scripts/cuentas-demo.js';
import { crearReposEnMemoria, levantar } from './apoyo.js';
import { escenario } from './apoyo/http.js';
import datos from './apoyo/datos.json' with { type: 'json' };

/**
 * Cierre del software: hallazgos de la prueba de despliegue con Apache (DESPLIEGUE.md, sección 10).
 */
const raiz = (ruta) => fileURLToPath(new URL(`../${ruta}`, import.meta.url));

// API real (repositorios en memoria) con un límite de 3 ingresos por minuto. `desde` simula la dirección
// de quien abre la conexión TCP; sin ella, la conexión llega por el bucle local, como desde Apache.
async function apiConLimite(t, { desde } = {}) {
  const config = {
    origenFrontend: 'http://localhost:8080',
    jsonPe: { baseUrl: 'http://127.0.0.1:1', token: 'solo-mock' },
    jwt: { secreto: 'solo-pruebas-backend-cierre-del-software' },
    limites: { consultasAnonimasPorMinuto: 10, consultasPersonalPorMinuto: 60, loginPorMinuto: 3 },
    diasVigenciaVerificacion: 30,
  };
  const app = crearApp({ config, repos: crearReposEnMemoria(), rondasBcrypt: 4 });
  const servidor = createServer((req, res) => {
    if (desde) Object.defineProperty(req.socket, 'remoteAddress', { value: desde, configurable: true });
    app(req, res);
  });
  const { url, cerrar } = await levantar(servidor);
  t.after(cerrar);
  return async (xff) => {
    const r = await fetch(`${url}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(xff ? { 'X-Forwarded-For': xff } : {}) },
      body: JSON.stringify({ email: 'nadie@prueba.test', password: 'NoExiste2026' }),
    });
    return r.status;
  };
}

test('PC-1: detrás del proxy local, dos clientes con X-Forwarded-For distinto tienen contadores separados', async (t) => {
  const ingresar = await apiConLimite(t);
  // Cliente A agota su cupo de 3 intentos...
  assert.deepEqual([await ingresar('10.0.0.1'), await ingresar('10.0.0.1'), await ingresar('10.0.0.1')], [401, 401, 401]);
  assert.equal(await ingresar('10.0.0.1'), 429);
  // ...y el cliente B, que llega por el mismo Apache, conserva el suyo (antes de la corrección: 429).
  assert.deepEqual([await ingresar('10.0.0.2'), await ingresar('10.0.0.2'), await ingresar('10.0.0.2')], [401, 401, 401]);
  assert.equal(await ingresar('10.0.0.2'), 429);
  // Apache AÑADE la IP real al final de la cabecera: lo que el cliente escribió antes no cuenta.
  assert.equal(await ingresar('10.0.0.1, 10.0.0.3'), 401, 'cuenta como 10.0.0.3, no como el 10.0.0.1 agotado');
});

test('PC-2: desde fuera del bucle local no se acepta un X-Forwarded-For falsificado', async (t) => {
  const ingresar = await apiConLimite(t, { desde: '203.0.113.7' });
  // Un cliente remoto que se conecta directo cambia la cabecera en cada intento para eludir el límite.
  const estados = [];
  for (const falsa of ['10.1.1.1', '10.1.1.2', '10.1.1.3', '10.1.1.4', '127.0.0.1']) estados.push(await ingresar(falsa));
  assert.deepEqual(estados, [401, 401, 401, 429, 429], 'se le identifica por 203.0.113.7, no por la cabecera');
});

const ejecutar = promisify(execFile);
async function hostConfigurado(t, host) {
  // Carpeta vacía como directorio de trabajo: process.loadEnvFile() no encuentra ningún .env.
  const carpeta = await mkdtemp(join(tmpdir(), 'tienda-agro-host-'));
  t.after(() => rm(carpeta, { recursive: true, force: true }));
  const entorno = { ...process.env };
  delete entorno.HOST;
  if (host !== undefined) entorno.HOST = host;
  const modulo = new URL('../src/config/env.js', import.meta.url).href;
  const { stdout } = await ejecutar(process.execPath, ['--input-type=module', '-e',
    `const { config } = await import(${JSON.stringify(modulo)}); console.log(config.host);`], { cwd: carpeta, env: entorno });
  return stdout.trim();
}

test('PC-3: la API escucha por omisión solo en 127.0.0.1 (variable HOST)', async (t) => {
  assert.equal(await hostConfigurado(t), '127.0.0.1');
  assert.equal(await hostConfigurado(t, '   '), '127.0.0.1');
  assert.equal(await hostConfigurado(t, '0.0.0.0'), '0.0.0.0');
  const servidor = await readFile(raiz('src/server.js'), 'utf8');
  assert.match(servidor, /app\.listen\(config\.puerto, config\.host,/);
  assert.match(await readFile(raiz('.env.example'), 'utf8'), /^HOST=127\.0\.0\.1$/m);
});

test('PC-4: los datos de ejemplo apuntan a ilustraciones SVG que existen en el frontend', async () => {
  const publico = (ruta) => raiz(`../frontend/public${ruta}`);
  const sql = await readFile(raiz('database/datos_ejemplo.sql'), 'utf8');
  const rutasSql = [...sql.matchAll(/'(\/img\/productos\/[^']+)'/g)].map((m) => m[1]);
  const rutasPruebas = datos.producto.map((p) => p.imagen_url);
  assert.equal(rutasSql.length, 12);
  assert.deepEqual(rutasPruebas, rutasSql, 'pruebas, demo (npm run demo usa datos.json) y SQL coinciden');
  for (const ruta of rutasSql) {
    assert.match(ruta, /\.svg$/);
    assert.ok(existsSync(publico(ruta)), `falta ${ruta}`);
    const svg = await readFile(publico(ruta), 'utf8');
    assert.match(svg, /<title id="titulo">[^<]+\(ilustración referencial\)<\/title>/);
    assert.doesNotMatch(svg, /<script|href=|on[a-z]+=/i, 'sin scripts ni recursos externos');
  }
  assert.match(await readFile(publico('/img/productos/README.txt'), 'utf8'), /ilustraciones referenciales[\s\S]*no son fotografías/i);
});

test('PC-5: el catálogo devuelve la ilustración y el administrador puede usar rutas .svg locales', async (t) => {
  const { pedir } = await escenario(t);
  const { cuerpo } = await pedir('/productos/1');
  assert.equal(cuerpo.producto.imagenUrl, '/img/productos/pollito-bb-cobb-500.svg');
  const base = { idCategoria: 5, nombre: 'Electrolitos', descripcion: 'Sales para el agua de bebida.', precioUnitario: 6.5, unidadMedida: 'sobre', fichaTecnica: [] };
  assert.equal(validarProducto({ ...base, imagenUrl: '/img/productos/electrolitos.svg' }).imagenUrl, '/img/productos/electrolitos.svg');
  for (const mala of ['/img/productos/../x.svg', '/img/productos/x.svgz', 'javascript:alert(1)//.svg', '/otra/x.svg']) {
    assert.throws(() => validarProducto({ ...base, imagenUrl: mala }), (err) => err.campos?.imagenUrl?.includes('.svg'), mala);
  }
});

test('PC-6: las cuentas de demostración se crean y, en cada arranque, reciben una clave nueva', async () => {
  const repos = crearReposEnMemoria();
  let n = 0;
  const claves = ['Abcd-2345-xy', 'Efgh-6789-zw', 'Hjkm-2233-pq', 'Npqr-4455-rs'];
  const primera = await prepararCuentasDemo({ repos, generarClave: () => claves[n++], rondasBcrypt: 4 });
  assert.deepEqual(primera.map((c) => [c.email, c.rol, c.accion]), CUENTAS_DEMO.map((c) => [c.email, c.rol, 'creada']));
  // Alguien desactivó al vendedor durante la exposición: el siguiente arranque lo reactiva con otra clave.
  const vendedor = await repos.usuarios.buscarPorEmail('vendedor@demo.pe');
  await repos.usuarios.actualizar(vendedor.id, { activo: false });
  const segunda = await prepararCuentasDemo({ repos, generarClave: () => claves[n++], rondasBcrypt: 4 });
  assert.deepEqual(segunda.map((c) => c.accion), ['clave renovada', 'clave renovada']);
  const ahora = await repos.usuarios.buscarPorEmail('vendedor@demo.pe');
  assert.deepEqual([ahora.id, ahora.activo, ahora.rol], [vendedor.id, true, 'VENDEDOR']);
  assert.ok(await bcrypt.compare('Npqr-4455-rs', ahora.passwordHash));
  assert.ok(!(await bcrypt.compare('Efgh-6789-zw', ahora.passwordHash)), 'la clave anterior deja de servir');
  assert.equal(repos.estado.usuarios.length, 2);
  // Las claves generadas cumplen la política de contraseñas de la API (AuthDTO).
  for (let i = 0; i < 50; i++) {
    const campos = {};
    validarPassword(generarClaveDemo(), campos);
    assert.deepEqual(campos, {});
  }
});
