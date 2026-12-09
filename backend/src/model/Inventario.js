import { codigoPedido } from './Pedido.js';

export const TIPOS_MOVIMIENTO = ['ENTRADA', 'SALIDA', 'AJUSTE', 'DEVOLUCION'];
export const LOTE_POR_DEFECTO = 'SIN-LOTE';

const enteroONulo = (valor) => (valor == null ? null : Number(valor));

// Las columnas de producto, días y vendible solo llegan en las consultas del inventario (RF12, HU011).
export function existenciaDesdeFila(fila) {
  if (!fila) return null;
  return {
    id: fila.id_existencia,
    idProducto: fila.id_producto,
    loteFabricante: fila.lote_fabricante,
    fechaVencimiento: fila.fecha_vencimiento,
    cantidad: fila.cantidad,
    fechaRegistro: fila.fecha_registro,
    ...(fila.nombre_producto !== undefined && {
      producto: {
        id: fila.id_producto, nombre: fila.nombre_producto, unidadMedida: fila.unidad_medida,
        tipoControl: fila.tipo_control,
      },
    }),
    ...(fila.dias_para_vencer !== undefined && { diasParaVencer: enteroONulo(fila.dias_para_vencer) }),
    ...(fila.vendible !== undefined && { vendible: Boolean(Number(fila.vendible)) }),
  };
}

export function movimientoDesdeFila(fila) {
  if (!fila) return null;
  return {
    id: Number(fila.id_movimiento),
    idExistencia: fila.id_existencia,
    tipo: fila.tipo,
    cantidad: fila.cantidad,
    motivo: fila.motivo ?? null,
    idPedido: fila.id_pedido ?? null,
    idUsuario: fila.id_usuario ?? null,
    fechaHora: fila.fecha_hora,
    ...(fila.nombre_producto !== undefined && {
      existencia: { id: fila.id_existencia, loteFabricante: fila.lote_fabricante, fechaVencimiento: fila.fecha_vencimiento },
      producto: { id: fila.id_producto, nombre: fila.nombre_producto },
      codigoPedido: fila.id_pedido == null ? null : codigoPedido(fila.id_pedido),
      usuario: fila.usuario ?? null,
    }),
  };
}

// HU011, RN03: existencia vencida o que vence antes del límite de días.
export function alertaVencimientoDesdeFila(fila) {
  return {
    idExistencia: fila.id_existencia,
    producto: { id: fila.id_producto, nombre: fila.nombre_producto },
    loteFabricante: fila.lote_fabricante,
    fechaVencimiento: fila.fecha_vencimiento,
    diasParaVencer: enteroONulo(fila.dias_para_vencer),
    cantidad: fila.cantidad,
  };
}

// HU015: producto cuyo stock vendible no alcanza su stock mínimo.
export function alertaStockDesdeFila(fila) {
  return {
    idProducto: fila.id_producto,
    nombre: fila.nombre,
    unidadMedida: fila.unidad_medida,
    stockVendible: Number(fila.stock_vendible),
    stockMinimo: fila.stock_minimo,
  };
}

// Días enteros entre dos fechas AAAA-MM-DD (como DATEDIFF de MySQL).
export const diasEntre = (desde, hasta) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000);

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
