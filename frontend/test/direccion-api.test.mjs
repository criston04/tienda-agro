import assert from 'node:assert/strict';
import test from 'node:test';
import { resolverBaseApi } from '../lib/direccionApi.js';

const ubicacion = (url) => {
  const u = new URL(url);
  return { protocol: u.protocol, hostname: u.hostname, port: u.port };
};

test('cierre (prueba independiente): una sola exportación sirve detrás de Apache y con npm run demo', () => {
  // Detrás de Apache (despliegue y demo.ps1): mismo origen, sin CORS y dentro de connect-src 'self'
  assert.equal(resolverBaseApi(undefined, ubicacion('http://localhost:8080/catalogo/')), '/api');
  assert.equal(resolverBaseApi('', ubicacion('http://192.168.1.20:8080/')), '/api');
  assert.equal(resolverBaseApi(undefined, ubicacion('https://tienda.ejemplo.pe/')), '/api');
  // Interfaz en el puerto 3000 (next dev o out/ servido aparte): la API de npm run demo en el 4000
  assert.equal(resolverBaseApi(undefined, ubicacion('http://localhost:3000/pedido/')), 'http://localhost:4000/api');
  // Durante la exportación estática no hay navegador: ruta relativa
  assert.equal(resolverBaseApi(undefined, null), '/api');
});

test('cierre (prueba independiente): NEXT_PUBLIC_API_URL fijada al compilar tiene prioridad', () => {
  assert.equal(resolverBaseApi('/api', ubicacion('http://localhost:3000/')), '/api');
  assert.equal(resolverBaseApi(' http://localhost:4000/api/ ', ubicacion('http://localhost:8080/')), 'http://localhost:4000/api');
  assert.equal(resolverBaseApi('   ', ubicacion('http://localhost:8080/')), '/api');
});
