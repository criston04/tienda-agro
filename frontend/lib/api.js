'use client';

import { resolverBaseApi } from './direccionApi';
import { cerrarSesion } from './sesion';

/**
 * Cliente HTTP de la SPA. Solo habla con la API Express de la tienda; nunca con json.pe.
 * La dirección se resuelve en el navegador (lib/direccionApi.js): /api detrás de Apache y
 * http://<equipo>:4000/api cuando la interfaz se sirve en el puerto 3000 (desarrollo, npm run demo).
 */
function baseApi() {
  return resolverBaseApi(process.env.NEXT_PUBLIC_API_URL, typeof window === 'undefined' ? null : window.location);
}

export class ErrorApi extends Error {
  constructor(status, tipo, mensaje, extra = {}) {
    super(mensaje);
    this.status = status;
    this.tipo = tipo;
    this.campos = extra.campos || {};
    this.permiteRegistroManual = extra.permiteRegistroManual;
  }
}

export async function api(ruta, { metodo = 'GET', cuerpo, token } = {}) {
  let respuesta;
  try {
    respuesta = await fetch(`${baseApi()}${ruta}`, {
      method: metodo,
      headers: {
        Accept: 'application/json',
        ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new ErrorApi(0, 'RED', 'No se pudo conectar con el sistema de la tienda. Revise su conexión e intente de nuevo.');
  }

  let datos = null;
  try {
    datos = await respuesta.json();
  } catch {
    datos = null;
  }

  if (!respuesta.ok) {
    if (respuesta.status === 401 && token) cerrarSesion();
    throw new ErrorApi(
      respuesta.status,
      datos?.tipo || 'INESPERADO',
      datos?.mensaje || 'Ocurrió un error inesperado. Intente de nuevo.',
      { campos: datos?.campos, permiteRegistroManual: datos?.permiteRegistroManual }
    );
  }
  return datos;
}
