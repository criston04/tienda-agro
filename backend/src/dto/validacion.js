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

// Importe en soles: mayor que 0, hasta 99999.99 y con dos decimales como máximo (se compara en céntimos).
export const MENSAJE_IMPORTE = 'Ingrese un precio mayor que 0 con hasta dos decimales.';
export function importeValido(valor) {
  const enCentimos = typeof valor === 'number' ? valor * 100 : NaN;
  const centimos = Math.round(enCentimos);
  return Math.abs(centimos - enCentimos) < 1e-6 && centimos >= 1 && centimos <= 9999999;
}

// Texto libre opcional (motivo, observación, descripción): se recorta; vacío = null.
export function textoOpcional(valor, campo, etiqueta, campos, maximo = 255) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') {
    campos[campo] = `Ingrese ${etiqueta} como texto.`;
    return null;
  }
  const texto = valor.trim();
  if (texto.length > maximo) campos[campo] = `${etiqueta[0].toUpperCase()}${etiqueta.slice(1)} admite hasta ${maximo} caracteres.`;
  return texto || null;
}

// Texto obligatorio con longitud acotada tras recortar; devuelve el texto recortado o undefined.
export function textoAcotado(valor, campo, mensaje, campos, { minimo = 1, maximo }) {
  const texto = typeof valor === 'string' ? valor.trim() : null;
  if (texto === null || texto.length < minimo || texto.length > maximo) {
    campos[campo] = mensaje;
    return undefined;
  }
  return texto;
}

export function enteroEnRango(valor, minimo, maximo) {
  return Number.isInteger(valor) && valor >= minimo && valor <= maximo;
}

// Parámetro de consulta booleano: solo 'true' o 'false'.
export function booleanoConsulta(valor, porDefecto) {
  if (valor === undefined) return porDefecto;
  if (valor === 'true') return true;
  if (valor === 'false') return false;
  return null;
}

// Alcance de un listado: el público ve lo activo; 'todos' es para el personal (lo decide el servicio).
export function validarAlcance(valor, porDefecto, campos) {
  if (valor === undefined) return porDefecto;
  if (![porDefecto, 'todos'].includes(valor)) campos.alcance = `Indique ${porDefecto} o todos.`;
  return valor;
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
