import { createServer } from 'node:http';
import { crearApp, crearServicios } from '../../src/app.js';
import { crearReposEnMemoria, levantar } from '../apoyo.js';

export async function escenario(t, opciones = {}) {
  const repos = crearReposEnMemoria({ hoy: () => '2026-11-09', ...opciones });
  const config = {
    origenFrontend: 'http://localhost:3000',
    jsonPe: { baseUrl: 'http://127.0.0.1:1', token: 'solo-mock' },
    jwt: { secreto: 'solo-pruebas-backend-sprints-dos-tres' },
    limites: { consultasAnonimasPorMinuto: 10, consultasPersonalPorMinuto: 60, loginPorMinuto: 10 },
    diasVigenciaVerificacion: 30,
    negocio: opciones.negocio,
  };
  const deps = { config, repos, rondasBcrypt: 4, fetchImpl: () => { throw new Error('API externa no esperada'); } };
  const { authService } = crearServicios(deps);
  const { url, cerrar } = await levantar(createServer(crearApp(deps)));
  t.after(cerrar);
  let correlativo = 0;
  const pedir = async (ruta, method = 'GET', datos, token) => {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (datos !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(url + '/api' + ruta, { method, headers, body: JSON.stringify(datos) });
    return { status: r.status, cuerpo: await r.json() };
  };
  const cuenta = async (rol, cliente = {}) => {
    const numero = ++correlativo;
    const email = 'cuenta' + numero + '@prueba.test';
    const password = 'Prueba2026';
    const id = await repos.usuarios.crear({ nombre: rol + ' ' + numero, email,
      passwordHash: await authService.hashearPassword(password), rol });
    const idCliente = rol === 'CLIENTE' ? await repos.clientes.crear({
      idUsuario: id, tipoDocumento: 'DNI', numeroDocumento: String(numero).padStart(8, '0'),
      nombreORazonSocial: 'Cliente ' + numero, ...cliente,
    }) : null;
    const { token } = await authService.login({ email, password });
    return { id, idCliente, token, email };
  };
  return { pedir, cuenta, repos, config };
}
