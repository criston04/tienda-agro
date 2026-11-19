export function existenciaDesdeFila(fila) {
  if (!fila) return null;
  return {
    id: fila.id_existencia,
    idProducto: fila.id_producto,
    loteFabricante: fila.lote_fabricante,
    fechaVencimiento: fila.fecha_vencimiento,
    cantidad: fila.cantidad,
    fechaRegistro: fila.fecha_registro,
  };
}

export function movimientoDesdeFila(fila) {
  if (!fila) return null;
  return {
    id: fila.id_movimiento,
    idExistencia: fila.id_existencia,
    tipo: fila.tipo,
    cantidad: fila.cantidad,
    motivo: fila.motivo,
    idPedido: fila.id_pedido,
    idUsuario: fila.id_usuario,
    fechaHora: fila.fecha_hora,
  };
}

export function sumarDias(fecha, dias) {
  const dia = new Date(fecha + 'T00:00:00Z');
  dia.setUTCDate(dia.getUTCDate() + dias);
  return dia.toISOString().slice(0, 10);
}

export function esVendible(existencia, { tipoControl, hoy, diasMinimos = 15, fechaReferencia = null }) {
  const { fechaVencimiento } = existencia;
  if (fechaVencimiento == null) return tipoControl === 'STOCK';
  const referencia = fechaReferencia && fechaReferencia > hoy ? fechaReferencia : hoy;
  return fechaVencimiento >= sumarDias(referencia, diasMinimos);
}

export function repartirFefo(cantidad, existencias) {
  const reparto = [];
  let pendiente = cantidad;
  for (const existencia of existencias) {
    if (!pendiente) break;
    const tomar = Math.min(existencia.cantidad, pendiente);
    if (tomar > 0) reparto.push({ idExistencia: existencia.id, cantidad: tomar });
    pendiente -= tomar;
  }
  return pendiente ? null : reparto;
}
