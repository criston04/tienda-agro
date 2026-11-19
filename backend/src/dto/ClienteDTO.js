import { ErrorAplicacion } from '../middleware/errores.js';
import { TIPOS_DOCUMENTO, validarDocumento } from './DocumentoDTO.js';

/**
 * DTO de entrada del registro y la actualización de clientes (RF01, RF03).
 * Acumula los errores por campo para que el formulario pueda marcarlos todos a la vez (RNF04).
 */
export const RUBROS_PECUARIOS = ['AVICULTURA', 'CUNICULTURA', 'CRIANZA_FAMILIAR', 'MIXTO', 'OTRO'];

const textoOpcional = (valor) => (typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null);

function validarContacto(cuerpo, campos, { rubroObligatorio }) {
  const salida = {};

  const direccion = textoOpcional(cuerpo.direccion);
  if (direccion !== null) {
    if (direccion.length < 5 || direccion.length > 255) campos.direccion = 'La dirección debe tener entre 5 y 255 caracteres.';
    else salida.direccion = direccion;
  }

  const telefono = textoOpcional(cuerpo.telefono);
  if (telefono !== null) {
    const limpio = telefono.replace(/[\s-]/g, '');
    if (!/^\+?\d{6,15}$/.test(limpio)) campos.telefono = 'El teléfono debe tener entre 6 y 15 dígitos.';
    else salida.telefono = limpio;
  }

  const rubro = textoOpcional(cuerpo.rubroPecuario);
  if (rubro === null) {
    if (rubroObligatorio) campos.rubroPecuario = 'Seleccione el rubro pecuario.';
  } else if (!RUBROS_PECUARIOS.includes(rubro)) {
    campos.rubroPecuario = 'Rubro pecuario no válido.';
  } else {
    salida.rubroPecuario = rubro;
  }

  return salida;
}

function lanzarSiHayErrores(campos) {
  if (Object.keys(campos).length > 0) {
    throw new ErrorAplicacion(400, 'ENTRADA', 'Revise los datos del formulario.', { campos });
  }
}

export function validarRegistroCliente(cuerpo = {}) {
  const campos = {};
  const salida = {};

  if (!TIPOS_DOCUMENTO.includes(cuerpo.tipoDocumento)) {
    campos.tipoDocumento = 'Seleccione DNI o RUC.';
  } else {
    salida.tipoDocumento = cuerpo.tipoDocumento;
    try {
      salida.numeroDocumento = validarDocumento(cuerpo.tipoDocumento, cuerpo.numeroDocumento);
    } catch (err) {
      campos.numeroDocumento = err.message;
    }
  }

  Object.assign(salida, validarContacto(cuerpo, campos, { rubroObligatorio: true }));

  // Solo se usa si la verificación externa no está disponible (modo degradado, RNF03)
  const nombreManual = textoOpcional(cuerpo.nombreManual);
  if (nombreManual !== null) {
    if (nombreManual.length < 3 || nombreManual.length > 200) campos.nombreManual = 'El nombre debe tener entre 3 y 200 caracteres.';
    else salida.nombreManual = nombreManual.toUpperCase();
  }

  lanzarSiHayErrores(campos);
  return salida;
}

export function validarActualizacionCliente(cuerpo = {}) {
  const campos = {};
  const salida = validarContacto(cuerpo, campos, { rubroObligatorio: false });
  if (Object.keys(campos).length === 0 && Object.keys(salida).length === 0) {
    campos.general = 'Indique al menos uno de estos campos: dirección, teléfono o rubro pecuario.';
  }
  lanzarSiHayErrores(campos);
  return salida;
}

export function validarIdCliente(valor) {
  const id = Number(valor);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorAplicacion(400, 'ENTRADA', 'Identificador de cliente no válido.');
  return id;
}
