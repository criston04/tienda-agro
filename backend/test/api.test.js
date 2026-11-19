import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { crearApp } from '../src/app.js';
import { crearMockJsonPe } from './mock/mock-json-pe.js';
import { crearReposEnMemoria, levantar } from './apoyo.js';

/**
 * Pruebas de integración de la API REST: controller -> service -> repositorio en memoria,
 * con json.pe simulado. No requieren MySQL ni conexión a internet.
 */
describe('API REST', () => {
  let mock;
  let apiExterna;
  let repos;
  let servidor;
  let base;

  const configPrueba = (url) => ({
    origenFrontend: 'http://localhost:3000',
    jsonPe: { baseUrl: `${url}/api`, token: 'token-de-prueba', timeoutMs: 300, cacheMinutos: 10 },
    jwt: { secreto: 'secreto-de-pruebas-con-mas-de-32-caracteres', expiraEn: '1h' },
    limites: { consultasAnonimasPorMinuto: 5, consultasPersonalPorMinuto: 50, loginPorMinuto: 20 },
    diasVigenciaVerificacion: 30,
  });

  const llamar = async (metodo, ruta, { cuerpo, token } = {}) => {
    const respuesta = await fetch(`${base}/api${ruta}`, {
      method: metodo,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: respuesta.status, cuerpo: await respuesta.json(), cabeceras: respuesta.headers };
  };

  const crearPersonal = async (rol) => {
    const email = `${rol.toLowerCase()}@tienda.pe`;
    await repos.usuarios.crear({ nombre: rol, email, passwordHash: await bcrypt.hash('Clave2026', 4), rol });
    const r = await llamar('POST', '/auth/login', { cuerpo: { email, password: 'Clave2026' } });
    return r.cuerpo.token;
  };

  const registroDni = (extra = {}) => ({
    email: 'criador@correo.pe', password: 'Pollitos2026', tipoDocumento: 'DNI', numeroDocumento: '12345678',
    direccion: 'Caserío Las Palmas s/n, Rupa-Rupa', telefono: '962123456', rubroPecuario: 'AVICULTURA', ...extra,
  });

  before(async () => {
    mock = crearMockJsonPe({ demoraMs: 1_000 });
    apiExterna = await levantar(mock.servidor);
  });
  after(() => apiExterna.cerrar());

  beforeEach(async () => {
    if (servidor) await servidor.cerrar();
    repos = crearReposEnMemoria();
    const app = crearApp({ config: configPrueba(apiExterna.url), repos, rondasBcrypt: 4 });
    const { createServer } = await import('node:http');
    servidor = await levantar(createServer(app));
    base = servidor.url;
  });
  after(() => servidor?.cerrar());

  // --- HU01: autorregistro del cliente criador ---

  test('HU01: el criador se registra con DNI y el nombre lo pone el servidor, no el navegador', async () => {
    const r = await llamar('POST', '/auth/registro', {
      cuerpo: registroDni({ nombreManual: 'NOMBRE INVENTADO' }),
    });
    assert.equal(r.status, 201);
    assert.equal(r.cuerpo.cliente.nombreORazonSocial, 'PRUEBA SIMULADA, CRIADOR DE EJEMPLO');
    assert.equal(r.cuerpo.cliente.origenDatos, 'API');
    assert.equal(r.cuerpo.usuario.rol, 'CLIENTE');
    assert.ok(r.cuerpo.token);
    assert.equal('passwordHash' in r.cuerpo.usuario, false);
  });

  test('HU01: la consulta previa del formulario se reutiliza (una sola llamada a json.pe)', async () => {
    const antes = mock.peticiones.length;
    const consulta = await llamar('POST', '/consultas/dni', { cuerpo: { dni: '12345678' } });
    assert.equal(consulta.status, 200);
    await llamar('POST', '/auth/registro', { cuerpo: registroDni() });
    assert.equal(mock.peticiones.length, antes + 1);
  });

  test('un visitante anónimo ve el nombre del DNI enmascarado; el personal lo ve completo', async () => {
    const anonimo = await llamar('POST', '/consultas/dni', { cuerpo: { dni: '12345678' } });
    assert.equal(anonimo.cuerpo.datos.nombreORazonSocial, 'P***** S*******, C****** D* E******');
    const token = await crearPersonal('VENDEDOR');
    const vendedor = await llamar('POST', '/consultas/dni', { cuerpo: { dni: '12345678' }, token });
    assert.equal(vendedor.cuerpo.datos.nombreORazonSocial, 'PRUEBA SIMULADA, CRIADOR DE EJEMPLO');
  });

  test('RNF03: si json.pe falla, pide el nombre y luego registra en modo MANUAL', async () => {
    const ruc = '20000000028'; // el simulador responde 503
    const sinNombre = await llamar('POST', '/auth/registro', {
      cuerpo: registroDni({ tipoDocumento: 'RUC', numeroDocumento: ruc }),
    });
    assert.equal(sinNombre.status, 422);
    assert.equal(sinNombre.cuerpo.tipo, 'REQUIERE_REGISTRO_MANUAL');
    assert.equal(sinNombre.cuerpo.permiteRegistroManual, true);
    assert.ok(sinNombre.cuerpo.campos.nombreManual);

    const conNombre = await llamar('POST', '/auth/registro', {
      cuerpo: registroDni({ tipoDocumento: 'RUC', numeroDocumento: ruc, nombreManual: 'Granja El Porvenir' }),
    });
    assert.equal(conNombre.status, 201);
    assert.equal(conNombre.cuerpo.cliente.origenDatos, 'MANUAL');
    assert.equal(conNombre.cuerpo.cliente.nombreORazonSocial, 'GRANJA EL PORVENIR');
    assert.equal(conNombre.cuerpo.cliente.requiereReverificacion, true);
  });

  test('un documento inexistente en RENIEC no se puede registrar ni en modo manual', async () => {
    const r = await llamar('POST', '/auth/registro', {
      cuerpo: registroDni({ numeroDocumento: '87654321', nombreManual: 'Alguien' }),
    });
    assert.equal(r.status, 404);
    assert.equal(r.cuerpo.permiteRegistroManual, false);
    assert.equal(repos.estado.usuarios.length, 0);
  });

  test('RNF08: si falla la creación del cliente se revierte también la cuenta', async () => {
    const original = repos.transaccion;
    repos.transaccion = (trabajo) => original.call(repos, async (tx) => {
      tx.clientes.crear = async () => { throw new Error('fallo simulado al insertar cliente'); };
      return trabajo(tx);
    });
    const silenciar = console.error;
    console.error = () => {};
    try {
      const r = await llamar('POST', '/auth/registro', { cuerpo: registroDni() });
      assert.equal(r.status, 500);
    } finally {
      console.error = silenciar;
    }
    assert.equal(repos.estado.usuarios.length, 0);
    assert.equal(repos.estado.clientes.length, 0);
  });

  test('no se duplica un documento ni un correo', async () => {
    await llamar('POST', '/auth/registro', { cuerpo: registroDni() });
    const mismoDoc = await llamar('POST', '/auth/registro', { cuerpo: registroDni({ email: 'otro@correo.pe' }) });
    assert.equal(mismoDoc.status, 409);
    const mismoCorreo = await llamar('POST', '/auth/registro', {
      cuerpo: registroDni({ tipoDocumento: 'RUC', numeroDocumento: '20552103816' }),
    });
    assert.equal(mismoCorreo.status, 409);
    assert.match(mismoCorreo.cuerpo.mensaje, /correo/);
  });

  test('el formulario recibe todos los errores por campo de una vez', async () => {
    const r = await llamar('POST', '/auth/registro', { cuerpo: { email: 'mal', password: '123' } });
    assert.equal(r.status, 400);
    for (const campo of ['email', 'password', 'tipoDocumento', 'rubroPecuario']) assert.ok(r.cuerpo.campos[campo], campo);
  });

  // --- RF02 / RNF01: autenticación y roles ---

  test('login con contraseña incorrecta devuelve 401 sin revelar si el correo existe', async () => {
    await crearPersonal('VENDEDOR');
    const claveMala = await llamar('POST', '/auth/login', { cuerpo: { email: 'vendedor@tienda.pe', password: 'x' } });
    const correoMalo = await llamar('POST', '/auth/login', { cuerpo: { email: 'nadie@tienda.pe', password: 'x' } });
    assert.equal(claveMala.status, 401);
    assert.equal(correoMalo.status, 401);
    assert.equal(claveMala.cuerpo.mensaje, correoMalo.cuerpo.mensaje);
  });

  test('RF03: la gestión de clientes exige sesión y rol de personal', async () => {
    assert.equal((await llamar('GET', '/clientes')).status, 401);
    const cliente = await llamar('POST', '/auth/registro', { cuerpo: registroDni() });
    assert.equal((await llamar('GET', '/clientes', { token: cliente.cuerpo.token })).status, 403);
    assert.equal((await llamar('GET', '/clientes', { token: 'token-falso' })).status, 401);
    const vendedor = await crearPersonal('VENDEDOR');
    const lista = await llamar('GET', '/clientes', { token: vendedor });
    assert.equal(lista.status, 200);
    assert.equal(lista.cuerpo.total, 1);
  });

  test('RF01 en mostrador: el vendedor registra un RUC y hereda la dirección fiscal', async () => {
    const token = await crearPersonal('VENDEDOR');
    const r = await llamar('POST', '/clientes', {
      token,
      cuerpo: { tipoDocumento: 'RUC', numeroDocumento: '20552103816', rubroPecuario: 'MIXTO' },
    });
    assert.equal(r.status, 201);
    assert.equal(r.cuerpo.cliente.estadoSunat, 'SUSPENSION TEMPORAL');
    assert.match(r.cuerpo.cliente.direccion, /SANTA ANITA/);
    assert.equal(r.cuerpo.cliente.idUsuario, null);
  });

  test('RF03: actualizar contacto y reverificar contra SUNAT', async () => {
    const token = await crearPersonal('ADMIN');
    const { cuerpo } = await llamar('POST', '/clientes', {
      token,
      cuerpo: { tipoDocumento: 'RUC', numeroDocumento: '20000000028', rubroPecuario: 'OTRO', nombreManual: 'Temporal', direccion: 'Av. Principal 100' },
    });
    const id = cuerpo.cliente.id;
    const editado = await llamar('PATCH', `/clientes/${id}`, { token, cuerpo: { telefono: '987654321' } });
    assert.equal(editado.cuerpo.cliente.telefono, '987654321');

    const reverificado = await llamar('POST', `/clientes/${id}/reverificar`, { token });
    assert.equal(reverificado.status, 502); // el simulador sigue respondiendo 503 para ese RUC
    assert.equal((await llamar('GET', '/clientes/abc', { token })).status, 400);
    assert.equal((await llamar('GET', '/clientes/999', { token })).status, 404);
  });

  // --- Protección de la cuota de json.pe ---

  test('el límite por minuto frena el abuso anónimo de las consultas', async () => {
    const estados = [];
    for (let i = 0; i < 6; i += 1) {
      estados.push((await llamar('POST', '/consultas/ruc', { cuerpo: { ruc: '20552103816' } })).status);
    }
    assert.deepEqual(estados, [200, 200, 200, 200, 200, 429]);
  });

  test('la bitácora es solo para el administrador y no expone el token', async () => {
    await llamar('POST', '/consultas/ruc', { cuerpo: { ruc: '20552103816' } });
    const vendedor = await crearPersonal('VENDEDOR');
    assert.equal((await llamar('GET', '/consultas/bitacora', { token: vendedor })).status, 403);
    const admin = await crearPersonal('ADMIN');
    const r = await llamar('GET', '/consultas/bitacora', { token: admin });
    assert.equal(r.status, 200);
    assert.equal(r.cuerpo.consultas.length, 1);
    assert.equal(JSON.stringify(r.cuerpo).includes('token-de-prueba'), false);
  });

  test('JSON malformado, ruta inexistente y CORS', async () => {
    const malo = await fetch(`${base}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{no es json',
    });
    assert.equal(malo.status, 400);
    assert.equal((await llamar('GET', '/no-existe')).status, 404);

    const permitido = await fetch(`${base}/api/salud`, { headers: { Origin: 'http://localhost:3000' } });
    assert.equal(permitido.headers.get('access-control-allow-origin'), 'http://localhost:3000');
    const ajeno = await fetch(`${base}/api/salud`, { headers: { Origin: 'http://sitio-ajeno.com' } });
    assert.equal(ajeno.headers.get('access-control-allow-origin'), null);
  });
});
