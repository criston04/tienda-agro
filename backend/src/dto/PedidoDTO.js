import { ESTADOS_PEDIDO, MOTIVO_MAXIMO } from '../model/Pedido.js';
import { esFechaValida } from './LoteDTO.js';
import { enteroPositivo, exigirCamposValidos, paginacion, textoOpcional, validarId } from './validacion.js';

export const MAX_CANTIDAD_LINEA = 99999;
const FECHA_INVALIDA = 'Ingrese una fecha válida (AAAA-MM-DD).';

function recogerLineas(cuerpo, maxLineas, campos) {
  const { lineas } = cuerpo ?? {};
  if (!Array.isArray(lineas) || lineas.length < 1 || lineas.length > maxLineas) {
    campos.lineas = `Agregue entre 1 y ${maxLineas} productos al pedido.`;
    return [];
  }
  const vistas = new Set();
  return lineas.map((linea, i) => {
    const { idProducto: producto, cantidad, idLoteAnimal: lote } = linea ?? {};
    const prefijo = `lineas.${i}`;
    const idProducto = enteroPositivo(producto);
    const idLoteAnimal = enteroPositivo(lote);
    if (!idProducto) campos[`${prefijo}.idProducto`] = 'Seleccione un producto válido.';
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CANTIDAD_LINEA) {
      campos[`${prefijo}.cantidad`] = 'La cantidad debe ser un número entero entre 1 y 99999.';
    }
    if (lote != null && !idLoteAnimal) campos[`${prefijo}.idLoteAnimal`] = 'Seleccione un lote válido.';
    if (idProducto && (lote == null || idLoteAnimal)) {
      const clave = `${idProducto}:${idLoteAnimal}`;
      if (vistas.has(clave)) {
        campos[prefijo] = 'Este producto ya está en el pedido: cambie la cantidad de la línea anterior.';
      }
      vistas.add(clave);
    }
    return { idProducto, cantidad, idLoteAnimal };
  });
}

export function validarNuevoPedido(cuerpo, { maxLineas = 20, rol } = {}) {
  const campos = {};
  const idCliente = enteroPositivo(cuerpo?.idCliente);
  if ((rol !== 'CLIENTE' || cuerpo?.idCliente !== undefined) && !idCliente) {
    campos.idCliente = 'Seleccione el cliente del pedido.';
  }
  const lineas = recogerLineas(cuerpo, maxLineas, campos);
  exigirCamposValidos(campos);
  return { idCliente, lineas };
}

export function validarLineas(cuerpo, { maxLineas = 20 } = {}) {
  const campos = {};
  const lineas = recogerLineas(cuerpo, maxLineas, campos);
  exigirCamposValidos(campos);
  return { lineas };
}

// RF08, HU007: filtros de «Mis pedidos» y de la bandeja del personal.
export function validarFiltroPedidos(consulta = {}) {
  const { estado, cliente, desde, hasta } = consulta;
  const campos = {};
  if (estado !== undefined && !ESTADOS_PEDIDO.includes(estado)) campos.estado = 'Estado no válido.';
  const idCliente = enteroPositivo(cliente);
  if (cliente !== undefined && !idCliente) campos.cliente = 'Seleccione un cliente válido.';
  if (desde !== undefined && !esFechaValida(desde)) campos.desde = FECHA_INVALIDA;
  if (hasta !== undefined && !esFechaValida(hasta)) campos.hasta = FECHA_INVALIDA;
  if (!campos.desde && !campos.hasta && desde !== undefined && hasta !== undefined && desde > hasta) {
    campos.hasta = 'La fecha final debe ser igual o posterior a la inicial.';
  }
  exigirCamposValidos(campos);
  const { pagina, porPagina } = paginacion(consulta, 20, 100);
  return { estado, idCliente, desde, hasta, pagina, porPagina };
}

// RF09, HU008: motivo opcional de la cancelación.
export function validarCancelacion(cuerpo) {
  const campos = {};
  const motivo = textoOpcional(cuerpo?.motivo, 'motivo', 'el motivo', campos, MOTIVO_MAXIMO);
  exigirCamposValidos(campos);
  return { motivo };
}

// RN08: nota opcional del despacho o de la entrega.
export function validarObservacion(cuerpo) {
  const campos = {};
  const observacion = textoOpcional(cuerpo?.observacion, 'observacion', 'la observación', campos, MOTIVO_MAXIMO);
  exigirCamposValidos(campos);
  return { observacion };
}

// RF10, HU009: línea con reserva y lote de destino.
export function validarReprogramacion(cuerpo) {
  const campos = {};
  const idDetalle = enteroPositivo(cuerpo?.idDetalle);
  const idLoteDestino = enteroPositivo(cuerpo?.idLoteDestino);
  if (!idDetalle) campos.idDetalle = 'Elija la línea que desea reprogramar.';
  if (!idLoteDestino) campos.idLoteDestino = 'Elija el lote de destino.';
  exigirCamposValidos(campos);
  return { idDetalle, idLoteDestino };
}

export const validarIdPedido = (id) => validarId(id, 'pedido');
