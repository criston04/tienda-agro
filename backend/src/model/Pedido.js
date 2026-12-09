export const ESTADOS_PEDIDO = ['PENDIENTE', 'CONFIRMADO', 'EN_DESPACHO', 'ENTREGADO', 'CANCELADO'];
export const TRANSICIONES = {
  null: ['PENDIENTE'],
  PENDIENTE: ['PENDIENTE', 'CONFIRMADO', 'CANCELADO'],
  CONFIRMADO: ['CONFIRMADO', 'EN_DESPACHO', 'CANCELADO'],
  EN_DESPACHO: ['ENTREGADO'],
  ENTREGADO: [],
  CANCELADO: [],
};
export const IMPORTE_MAXIMO = 99999999.99;
export const MOTIVO_MAXIMO = 255;
export const centimos = (importe) => Math.round(importe * 100);
export const codigoPedido = (id) => 'PED-' + String(id).padStart(6, '0');

export function puedeTransitar(de, a) {
  return Object.hasOwn(TRANSICIONES, de) && TRANSICIONES[de].includes(a);
}

// RN04, RN05: cancelar o reprogramar se admite hasta `horas` antes de las 00:00 (hora de Lima)
// del día de entrega. MySQL hace la misma cuenta con NOW() <= TIMESTAMP(fecha) - INTERVAL ? HOUR.
export function dentroDelPlazo(fechaEntrega, ahora, horas) {
  return ahora.getTime() <= Date.parse(fechaEntrega + 'T00:00:00-05:00') - horas * 3_600_000;
}

export function pedidoDesdeFila(fila) {
  if (!fila) return null;
  return {
    id: fila.id_pedido,
    codigo: codigoPedido(fila.id_pedido),
    estado: fila.estado,
    total: Number(fila.total),
    fechaRecojo: fila.fecha_recojo ?? null,
    cliente: {
      id: fila.id_cliente,
      tipoDocumento: fila.tipo_documento,
      numeroDocumento: fila.numero_documento,
      nombreORazonSocial: fila.nombre_o_razon_social,
    },
    idUsuarioRegistro: fila.id_usuario_registro,
    fechaRegistro: fila.fecha_registro,
    fechaConfirmacion: fila.fecha_confirmacion ?? null,
  };
}

export function detalleDesdeFila(fila) {
  return {
    id: fila.id_detalle_pedido,
    idProducto: fila.id_producto,
    nombreProducto: fila.nombre_producto,
    unidadMedida: fila.unidad_medida,
    tipoControl: fila.tipo_control,
    idLoteAnimal: fila.id_lote_animal,
    fechaEntrega: fila.fecha_entrega,
    cantidad: fila.cantidad,
    precioUnitario: Number(fila.precio_unitario),
    subtotal: Number(fila.subtotal),
  };
}

export function historialDesdeFila(fila) {
  return {
    evento: fila.evento,
    estadoAnterior: fila.estado_anterior,
    estadoNuevo: fila.estado_nuevo,
    idLoteOrigen: fila.id_lote_origen,
    idLoteDestino: fila.id_lote_destino,
    usuario: fila.usuario,
    fechaHora: fila.fecha_hora,
    observacion: fila.observacion,
  };
}
