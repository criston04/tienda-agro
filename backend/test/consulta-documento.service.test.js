import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { crearConsultaDocumentoService } from '../src/service/ConsultaDocumentoService.js';
import { crearMockJsonPe } from './mock/mock-json-pe.js';
import { levantar } from './apoyo.js';

/**
 * Pruebas del servicio contra el json.pe simulado. Reproducen los casos de pruebas.md del
 * cliente original (1 a 9) y añaden los de DNI, caché, bitácora y credenciales inválidas.
 */
describe('ConsultaDocumentoService', () => {
  let mock;
  let api;

  before(async () => {
    mock = crearMockJsonPe({ demoraMs: 1_000 });
    api = await levantar(mock.servidor);
  });
  after(() => api.cerrar());

  const crear = (opciones = {}) => {
    const bitacora = [];
    const servicio = crearConsultaDocumentoService({
      baseUrl: `${api.url}/api`,
      token: 'token-de-prueba',
      timeoutMs: 300,
      repoConsultas: { registrar: async (e) => bitacora.push(e) },
      ...opciones,
    });
    return { servicio, bitacora };
  };

  const falla = async (promesa, esperado) => {
    await assert.rejects(promesa, (err) => {
      for (const [clave, valor] of Object.entries(esperado)) assert.equal(err[clave], valor, clave);
      return true;
    });
  };

  test('caso 1: RUC válido devuelve solo los campos necesarios', async () => {
    const { servicio, bitacora } = crear();
    const r = await servicio.consultar('RUC', '20552103816');
    assert.deepEqual(r.datos, {
      numeroDocumento: '20552103816',
      nombreORazonSocial: 'AGROLIGHT PERU S.A.C.',
      estado: 'SUSPENSION TEMPORAL',
      condicion: 'HABIDO',
      direccion: 'PJ. JORGE BASADRE NRO. 158 URB. POP LA UNIVERSAL 2DA ET., LIMA - LIMA - SANTA ANITA',
      ubigeo: '150137',
    });
    assert.equal(r.desdeCache, false);
    assert.equal(bitacora.length, 1);
    assert.equal(bitacora[0].exito, true);
    assert.equal(bitacora[0].codigoHttp, 200);
  });

  test('casos 2 y 8: entrada inválida no llega a la API y queda en la bitácora', async () => {
    const { servicio, bitacora } = crear();
    const antes = mock.peticiones.length;
    await falla(servicio.consultar('RUC', '2055210381'), { tipo: 'ENTRADA', status: 400 });
    await falla(servicio.consultar('RUC', '20552103817'), { tipo: 'ENTRADA', status: 400 });
    assert.equal(mock.peticiones.length, antes);
    assert.deepEqual(bitacora.map((b) => b.tipoError), ['ENTRADA', 'ENTRADA']);
  });

  test('caso 3: sin token es error de configuración y permite registro manual', async () => {
    const { servicio } = crear({ token: '' });
    await falla(servicio.consultar('RUC', '20552103816'), {
      tipo: 'CONFIGURACION', status: 503, permiteRegistroManual: true,
    });
  });

  test('caso 4: RUC inexistente es 404 y NO permite registro manual', async () => {
    const { servicio, bitacora } = crear();
    await falla(servicio.consultar('RUC', '20999999990'), {
      tipo: 'HTTP', status: 404, codigoHttp: 404, permiteRegistroManual: false,
    });
    assert.match(bitacora[0].mensaje, /No se encontró RUC/);
  });

  test('caso 5: 200 con cuerpo vacío es error de contrato', async () => {
    const { servicio } = crear();
    await falla(servicio.consultar('RUC', '20000000001'), { tipo: 'CONTRATO', status: 502 });
  });

  test('caso 6: demora mayor al tiempo máximo es error de tiempo', async () => {
    const { servicio, bitacora } = crear({ timeoutMs: 200 });
    await falla(servicio.consultar('RUC', '20000000010'), { tipo: 'TIEMPO', status: 504 });
    assert.equal(bitacora[0].codigoHttp, null);
  });

  test('caso 7: sin servicio escuchando es error de red', async () => {
    // Se abre y se cierra un servidor para obtener un puerto que con seguridad está libre
    const temporal = await levantar(http.createServer());
    await temporal.cerrar();
    const { servicio } = crear({ baseUrl: `${temporal.url}/api` });
    await assert.rejects(servicio.consultar('RUC', '20552103816'), (err) =>
      err.tipo === 'RED' && err.status === 502 && err.mensajeTecnico.includes('ECONNREFUSED'));
  });

  test('caso 9: 503 del proveedor es error HTTP con registro manual', async () => {
    const { servicio } = crear();
    await falla(servicio.consultar('RUC', '20000000028'), {
      tipo: 'HTTP', status: 502, codigoHttp: 503, permiteRegistroManual: true,
    });
  });

  test('429 del proveedor se informa como límite alcanzado', async () => {
    const { servicio } = crear();
    await assert.rejects(servicio.consultar('RUC', '20000000036'), (err) =>
      err.tipo === 'HTTP' && err.status === 503 && /límite/.test(err.message));
  });

  test('una respuesta de otro RUC viola el contrato', async () => {
    const { servicio } = crear();
    await falla(servicio.consultar('RUC', '20000000044'), { tipo: 'CONTRATO' });
  });

  test('token revocado: el 404 de credenciales no se confunde con documento inexistente', async () => {
    const { servicio } = crear({ token: 'token-revocado' });
    await falla(servicio.consultar('RUC', '20552103816'), { tipo: 'CONFIGURACION', permiteRegistroManual: true });
  });

  test('DNI válido devuelve solo documento y nombre completo', async () => {
    const { servicio } = crear();
    const r = await servicio.consultar('DNI', '12345678');
    assert.deepEqual(r.datos, { numeroDocumento: '12345678', nombreORazonSocial: 'PRUEBA SIMULADA, CRIADOR DE EJEMPLO' });
  });

  test('DNI sin campos obligatorios viola el contrato', async () => {
    const { servicio } = crear();
    await falla(servicio.consultar('DNI', '11111111'), { tipo: 'CONTRATO' });
  });

  test('DNI inexistente es 404', async () => {
    const { servicio } = crear();
    await falla(servicio.consultar('DNI', '87654321'), { tipo: 'HTTP', status: 404, permiteRegistroManual: false });
  });

  test('la caché evita pagar dos veces la misma consulta', async () => {
    const { servicio } = crear();
    const antes = mock.peticiones.length;
    await servicio.consultar('DNI', '12345678');
    const segunda = await servicio.consultar('DNI', '12345678');
    assert.equal(segunda.desdeCache, true);
    assert.equal(mock.peticiones.length, antes + 1);
    await servicio.consultar('DNI', '12345678', { usarCache: false });
    assert.equal(mock.peticiones.length, antes + 2);
  });

  test('la bitácora nunca contiene el token', async () => {
    const { servicio, bitacora } = crear();
    await servicio.consultar('RUC', '20552103816');
    await servicio.consultar('RUC', '20000000028').catch(() => {});
    assert.equal(JSON.stringify(bitacora).includes('token-de-prueba'), false);
  });

  test('una bitácora caída no impide la consulta', async () => {
    const { servicio } = crear({ repoConsultas: { registrar: async () => { throw new Error('MySQL caído'); } } });
    const original = console.error;
    console.error = () => {};
    try {
      const r = await servicio.consultar('RUC', '20552103816');
      assert.equal(r.datos.ruc ?? r.datos.numeroDocumento, '20552103816');
    } finally {
      console.error = original;
    }
  });
});
