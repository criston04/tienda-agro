export const ESTADOS_LOTE = ['ABIERTO', 'CERRADO', 'CANCELADO'];

export function puedeCambiarEstadoLote(de, a) {
  return ESTADOS_LOTE.includes(a) && de !== a && (de === 'ABIERTO' || de === 'CERRADO');
}

export function errorDeLote(lote) {
  if (!lote || lote.estado !== 'ABIERTO') return 'LOTE_NO_DISPONIBLE';
  return (lote.fechaFutura ?? lote.vigente) ? null : 'LOTE_VENCIDO';
}

export function loteDesdeFila(fila) {
  if (!fila) return null;
  return {
    id: fila.id_lote_animal,
    producto: {
      id: fila.id_producto, nombre: fila.nombre_producto, unidadMedida: fila.unidad_medida,
      cantidadMinimaPedido: fila.cantidad_minima_pedido,
    },
    fechaEntrega: fila.fecha_entrega,
    cupoTotal: fila.cupo_total,
    cupoDisponible: fila.cupo_disponible,
    cupoReservado: fila.cupo_total - fila.cupo_disponible,
    precioUnitario: Number(fila.precio_unitario),
    estado: fila.estado,
    vigente: Boolean(fila.vigente),
  };
}
