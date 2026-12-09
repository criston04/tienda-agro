import { LOTE_POR_DEFECTO, TIPOS_MOVIMIENTO } from '../model/Inventario.js';
import { esFechaValida } from './LoteDTO.js';
import {
  booleanoConsulta, enteroEnRango, enteroPositivo, exigirCamposValidos, paginacion, textoAcotado, textoOpcional,
  validarId,
} from './validacion.js';

const PRODUCTO_INVALIDO = 'Seleccione un producto válido.';
const FECHA_INVALIDA = 'Ingrese una fecha válida (AAAA-MM-DD).';
const MAX_CANTIDAD = 99999;

function filtroId(valor, campo, mensaje, campos) {
  const id = enteroPositivo(valor);
  if (valor !== undefined && !id) campos[campo] = mensaje;
  return id;
}

// RF12, HU011: existencias por producto; por defecto solo las que tienen saldo.
export function validarFiltroExistencias(consulta = {}) {
  const campos = {};
  const idProducto = filtroId(consulta.producto, 'producto', PRODUCTO_INVALIDO, campos);
  const soloConSaldo = booleanoConsulta(consulta.soloConSaldo, true);
  if (soloConSaldo === null) campos.soloConSaldo = 'Indique true o false.';
  exigirCamposValidos(campos);
  return { idProducto, soloConSaldo };
}

// RF12, HU011: ingreso de mercadería. La regla por tipo de control (RN03) la aplica el servicio.
export function validarEntrada(cuerpo) {
  const { idProducto: producto, loteFabricante: lote, fechaVencimiento, cantidad, motivo: textoMotivo } = cuerpo ?? {};
  const campos = {};
  const idProducto = enteroPositivo(producto);
  if (!idProducto) campos.idProducto = PRODUCTO_INVALIDO;
  let loteFabricante = LOTE_POR_DEFECTO;
  if (lote !== undefined && lote !== null) {
    const texto = typeof lote === 'string' ? lote.trim().toUpperCase() : null;
    if (texto === null || (texto && !/^[A-Z0-9._/-]{1,40}$/.test(texto))) {
      campos.loteFabricante = 'El lote admite hasta 40 letras, números, puntos, guiones o barras.';
    } else if (texto) {
      loteFabricante = texto;
    }
  }
  if (fechaVencimiento != null && !esFechaValida(fechaVencimiento)) campos.fechaVencimiento = FECHA_INVALIDA;
  if (!enteroEnRango(cantidad, 1, MAX_CANTIDAD)) campos.cantidad = 'La cantidad debe ser un número entero entre 1 y 99999.';
  const motivo = textoOpcional(textoMotivo, 'motivo', 'el motivo', campos);
  exigirCamposValidos(campos);
  return { idProducto, loteFabricante, fechaVencimiento: fechaVencimiento ?? null, cantidad, motivo };
}

// RF12, HU011: corrección manual del saldo (merma, vencido, conteo) con motivo obligatorio.
export function validarAjuste(cuerpo) {
  const { idExistencia: existencia, cantidad, motivo: textoMotivo } = cuerpo ?? {};
  const campos = {};
  const idExistencia = enteroPositivo(existencia);
  if (!idExistencia) campos.idExistencia = 'Seleccione una existencia válida.';
  if (!enteroEnRango(cantidad, -MAX_CANTIDAD, MAX_CANTIDAD) || cantidad === 0) {
    campos.cantidad = 'Indique una cantidad entera distinta de 0, entre -99999 y 99999.';
  }
  const motivo = textoAcotado(textoMotivo, 'motivo', 'Indique el motivo del ajuste (de 5 a 255 caracteres).', campos,
    { minimo: 5, maximo: 255 });
  exigirCamposValidos(campos);
  return { idExistencia, cantidad, motivo };
}

// RF12: kárdex filtrable por producto, existencia, tipo y periodo.
export function validarFiltroMovimientos(consulta = {}) {
  const { tipo, desde, hasta } = consulta;
  const campos = {};
  const idProducto = filtroId(consulta.producto, 'producto', PRODUCTO_INVALIDO, campos);
  const idExistencia = filtroId(consulta.existencia, 'existencia', 'Seleccione una existencia válida.', campos);
  if (tipo !== undefined && !TIPOS_MOVIMIENTO.includes(tipo)) campos.tipo = 'Tipo de movimiento no válido.';
  if (desde !== undefined && !esFechaValida(desde)) campos.desde = FECHA_INVALIDA;
  if (hasta !== undefined && !esFechaValida(hasta)) campos.hasta = FECHA_INVALIDA;
  if (!campos.desde && !campos.hasta && desde !== undefined && hasta !== undefined && desde > hasta) {
    campos.hasta = 'La fecha final debe ser igual o posterior a la inicial.';
  }
  exigirCamposValidos(campos);
  const { pagina, porPagina } = paginacion(consulta, 50, 200);
  return { idProducto, idExistencia, tipo, desde, hasta, pagina, porPagina };
}

export const validarIdExistencia = (id) => validarId(id, 'existencia');
