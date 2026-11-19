import { ErrorAplicacion } from '../middleware/errores.js';

export const MENSAJE_FORMULARIO = 'Revise los datos del formulario.';

export function enteroPositivo(valor) {
  if (typeof valor !== 'number' && (typeof valor !== 'string' || !/^\d+$/.test(valor))) return null;
  const n = Number(valor);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function validarId(valor, recurso) {
  const id = enteroPositivo(valor);
  if (!id) throw new ErrorAplicacion(400, 'ENTRADA', `Identificador de ${recurso} no válido.`);
  return id;
}

export function exigirCamposValidos(campos, mensaje = MENSAJE_FORMULARIO) {
  if (Object.keys(campos).length) throw new ErrorAplicacion(400, 'ENTRADA', mensaje, { campos });
}

export function paginacion(consulta, defecto, maximo) {
  const porPagina = Math.min(maximo, enteroPositivo(consulta.porPagina) ?? defecto);
  const pagina = Math.min(enteroPositivo(consulta.pagina) ?? 1, Math.floor(Number.MAX_SAFE_INTEGER / porPagina));
  return {
    buscar: typeof consulta.buscar === 'string' ? consulta.buscar.trim().slice(0, 100) || null : null,
    pagina,
    porPagina,
  };
}
