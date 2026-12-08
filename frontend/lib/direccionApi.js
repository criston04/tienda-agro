/**
 * Dirección de la API que usa la SPA. Una sola exportación de frontend/out sirve para los dos
 * modos de trabajo del proyecto:
 *  - Detrás de Apache (despliegue y demo.ps1, puerto 8080): la API está en el MISMO origen, en
 *    la ruta relativa /api (sin CORS; la CSP de Apache solo permite connect-src 'self').
 *  - Desarrollo y `npm run demo`: la interfaz se sirve en el puerto 3000 (next dev, o out/ con un
 *    servidor estático) y la API escucha aparte, en el puerto 4000 del mismo equipo.
 * Si NEXT_PUBLIC_API_URL se fija al compilar (compilar_frontend.ps1 usa /api), manda ese valor.
 */
export const PUERTO_INTERFAZ_DESARROLLO = '3000';
export const PUERTO_API_DESARROLLO = '4000';
export const RUTA_API_MISMO_ORIGEN = '/api';

export function resolverBaseApi(configurada, ubicacion) {
  const fija = typeof configurada === 'string' ? configurada.trim() : '';
  if (fija) return fija.replace(/\/+$/, '');
  if (ubicacion && ubicacion.port === PUERTO_INTERFAZ_DESARROLLO) {
    return `${ubicacion.protocol}//${ubicacion.hostname}:${PUERTO_API_DESARROLLO}/api`;
  }
  return RUTA_API_MISMO_ORIGEN;
}
