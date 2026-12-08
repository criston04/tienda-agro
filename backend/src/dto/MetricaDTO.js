import { esFechaValida } from './LoteDTO.js';
import { exigirCamposValidos } from './validacion.js';

export const MAX_DIAS_PERIODO = 366;

// RF14, HU015: el formato se valida aquí; el orden y el largo del periodo, en el servicio, porque las
// fechas por defecto (primer día del mes y hoy) las resuelve el repositorio con su propio reloj.
export function validarPeriodo(consulta = {}) {
  const { desde, hasta } = consulta;
  const campos = {};
  if (desde !== undefined && !esFechaValida(desde)) campos.desde = 'Ingrese una fecha válida (AAAA-MM-DD).';
  if (hasta !== undefined && !esFechaValida(hasta)) campos.hasta = 'Ingrese una fecha válida (AAAA-MM-DD).';
  exigirCamposValidos(campos);
  return { desde: desde ?? null, hasta: hasta ?? null };
}

export function validarRangoPeriodo({ desde, hasta }) {
  const campos = {};
  if (desde > hasta) campos.hasta = 'La fecha final debe ser igual o posterior a la inicial.';
  else if ((Date.parse(hasta) - Date.parse(desde)) / 86_400_000 + 1 > MAX_DIAS_PERIODO) {
    campos.desde = `El periodo admite hasta ${MAX_DIAS_PERIODO} días.`;
  }
  exigirCamposValidos(campos);
}
