/**
 * Servidor local que imita el contrato de POST https://api.json.pe/api/ruc y /api/dni.
 * Permite probar sin gastar créditos y provocar fallos que el servicio real no permite
 * forzar (cuerpo vacío, demora excesiva, servicio caído, respuesta de otro documento).
 *
 * Uso manual:  npm run mock   (escucha en http://127.0.0.1:8787)
 *   y en .env:  APIPERU_BASE_URL=http://127.0.0.1:8787/api
 *
 * RUC                                        DNI
 *   20552103816 -> 200 completo                12345678 -> 200 completo (persona ficticia)
 *   20000000001 -> 200 cuerpo vacío            11111111 -> 200 sin "nombres" (contrato)
 *   20000000010 -> responde tarde              otro     -> 404 "No se encontró DNI"
 *   20000000028 -> 503 servicio no disponible
 *   20000000036 -> 429 límite excedido         Sin "Authorization: Bearer" o con el token
 *   20000000044 -> 200 pero de otro RUC        "token-revocado" -> 404 "Credenciales inválidas"
 *   otro        -> 404 "No se encontró RUC"                        (igual que json.pe)
 */
import http from 'node:http';
import { pathToFileURL } from 'node:url';

export const RUC_EJEMPLO = {
  success: true,
  message: 'exito',
  data: {
    ruc: '20552103816',
    nombre_o_razon_social: 'AGROLIGHT PERU S.A.C.',
    estado: 'SUSPENSION TEMPORAL',
    condicion: 'HABIDO',
    departamento: 'LIMA',
    provincia: 'LIMA',
    distrito: 'SANTA ANITA',
    direccion: 'PJ. JORGE BASADRE NRO. 158 URB. POP LA UNIVERSAL 2DA ET.',
    direccion_completa: 'PJ. JORGE BASADRE NRO. 158 URB. POP LA UNIVERSAL 2DA ET., LIMA - LIMA - SANTA ANITA',
    ubigeo_sunat: '150137',
    ubigeo: ['15', '1501', '150137'],
    es_agente_de_retencion: 'NO',
    es_agente_de_percepcion: 'NO',
    es_agente_de_percepcion_combustible: 'NO',
    es_buen_contribuyente: 'SI',
  },
};

// Persona ficticia: no corresponde a ningún ciudadano real
export const DNI_EJEMPLO = {
  success: true,
  message: 'exito',
  data: {
    numero: '12345678',
    nombre_completo: 'PRUEBA SIMULADA, CRIADOR DE EJEMPLO',
    nombres: 'CRIADOR DE EJEMPLO',
    apellido_paterno: 'PRUEBA',
    apellido_materno: 'SIMULADA',
    codigo_verificacion: 5,
    direccion: 'JR. FICTICIO 123',
    direccion_completa: 'JR. FICTICIO 123, HUANUCO - LEONCIO PRADO - RUPA-RUPA',
    ubigeo_reniec: '100601',
    ubigeo_sunat: '100601',
  },
};

export function crearMockJsonPe({ demoraMs = 15_000 } = {}) {
  const peticiones = [];

  const responder = (res, status, objeto) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(objeto));
  };

  const servidor = http.createServer((req, res) => {
    const ruta = req.url;
    if (req.method !== 'POST' || (ruta !== '/api/ruc' && ruta !== '/api/dni')) {
      return responder(res, 404, { success: false, message: 'Not Found' });
    }
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ') || auth.length <= 7 || auth === 'Bearer token-revocado') {
      peticiones.push({ ruta, documento: null });
      return responder(res, 404, { success: false, message: 'Credenciales inválidas' });
    }

    let cuerpo = '';
    req.on('data', (trozo) => (cuerpo += trozo));
    req.on('end', () => {
      let datos;
      try {
        datos = JSON.parse(cuerpo);
      } catch {
        return responder(res, 400, { success: false, message: 'Bad Request' });
      }

      if (ruta === '/api/dni') {
        const dni = datos.dni;
        peticiones.push({ ruta, documento: dni });
        if (dni === '12345678') return responder(res, 200, DNI_EJEMPLO);
        if (dni === '11111111') {
          const { nombres, ...incompleto } = DNI_EJEMPLO.data;
          return responder(res, 200, { ...DNI_EJEMPLO, data: { ...incompleto, numero: '11111111' } });
        }
        return responder(res, 404, { success: false, message: 'No se encontró DNI' });
      }

      const ruc = datos.ruc;
      peticiones.push({ ruta, documento: ruc });
      if (ruc === '20552103816') return responder(res, 200, RUC_EJEMPLO);
      if (ruc === '20000000001') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end('');
      }
      if (ruc === '20000000010') {
        return setTimeout(() => responder(res, 200, RUC_EJEMPLO), demoraMs).unref();
      }
      if (ruc === '20000000028') return responder(res, 503, { success: false, message: 'Servicio no disponible' });
      if (ruc === '20000000036') return responder(res, 429, { success: false, message: 'Too Many Requests' });
      if (ruc === '20000000044') return responder(res, 200, RUC_EJEMPLO); // devuelve otro RUC
      return responder(res, 404, { success: false, message: 'No se encontró RUC' });
    });
  });

  return { servidor, peticiones };
}

// Ejecución directa: npm run mock
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const puerto = Number(process.env.MOCK_PORT) || 8787;
  const { servidor } = crearMockJsonPe();
  servidor.on('request', (req) => console.log(`[mock] ${req.method} ${req.url}`));
  servidor.listen(puerto, '127.0.0.1', () => {
    console.log(`[mock] json.pe simulado en http://127.0.0.1:${puerto}/api (rutas /ruc y /dni)`);
  });
}
