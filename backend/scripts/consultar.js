/**
 * Consulta un RUC o DNI desde la terminal con el mismo servicio que usa la API.
 * Conserva los códigos de salida del cliente original para las pruebas de caja negra:
 *   0 éxito · 2 entrada · 3 configuración · 4 HTTP · 5 red · 6 tiempo · 7 contrato
 *
 * Uso:  npm run consultar -- RUC 20552103816
 *       npm run consultar -- DNI 12345678
 */
import { config } from '../src/config/env.js';
import { crearConsultaDocumentoService } from '../src/service/ConsultaDocumentoService.js';

const CODIGOS_SALIDA = { ENTRADA: 2, CONFIGURACION: 3, HTTP: 4, RED: 5, TIEMPO: 6, CONTRATO: 7 };

const [tipo = '', numero] = process.argv.slice(2);
const servicio = crearConsultaDocumentoService(config.jsonPe);

console.log(`Consultando ${tipo.toUpperCase()} en ${config.jsonPe.baseUrl} ...`);
try {
  const r = await servicio.consultar(tipo.toUpperCase(), numero);
  console.log(`Consulta exitosa (${r.duracionMs} ms)`);
  console.log('----------------------------------------------');
  for (const [clave, valor] of Object.entries(r.datos)) {
    if (valor !== null) console.log(`${clave.padEnd(20)}: ${valor}`);
  }
  console.log('----------------------------------------------');
} catch (err) {
  const detalle = err.mensajeTecnico ? ` [${err.mensajeTecnico}]` : '';
  console.error(`ERROR DE ${err.tipo ?? 'INESPERADO'}: ${err.message}${detalle}`);
  process.exitCode = CODIGOS_SALIDA[err.tipo] ?? 1;
}
