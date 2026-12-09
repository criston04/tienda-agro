export function disponibilidadDe(tipoControl, cantidad, cantidadMinimaPedido, proximaEntrega = null) {
  return {
    tipoControl,
    cantidad,
    disponible: tipoControl === 'LOTE_ANIMAL' ? proximaEntrega !== null : cantidad >= cantidadMinimaPedido,
    proximaEntrega: tipoControl === 'LOTE_ANIMAL' ? proximaEntrega : null,
  };
}

export function productoDesdeFila(fila) {
  if (!fila) return null;
  return {
    id: fila.id_producto,
    nombre: fila.nombre,
    descripcion: fila.descripcion,
    imagenUrl: fila.imagen_url ?? null,
    precioUnitario: Math.round(Number(fila.precio_unitario) * 100) / 100,
    unidadMedida: fila.unidad_medida,
    cantidadMinimaPedido: fila.cantidad_minima_pedido,
    stockMinimo: fila.stock_minimo,
    activo: Boolean(fila.activo),
    categoria: { id: fila.id_categoria, nombre: fila.nombre_categoria, tipoControl: fila.tipo_control },
    disponibilidad: fila.cantidad_disponible === undefined ? null : disponibilidadDe(
      fila.tipo_control, Number(fila.cantidad_disponible), fila.cantidad_minima_pedido, fila.proxima_entrega,
    ),
  };
}

export function productoPublico({ id, nombre, descripcion, imagenUrl, precioUnitario, unidadMedida,
  cantidadMinimaPedido, categoria, disponibilidad }) {
  return { id, nombre, descripcion, imagenUrl, precioUnitario, unidadMedida, cantidadMinimaPedido, categoria, disponibilidad };
}

// Vista del panel de catálogo (ADMIN): agrega lo que el público no ve (RF04, HU015).
export function productoAdministrable(producto) {
  return { ...productoPublico(producto), stockMinimo: producto.stockMinimo, activo: producto.activo };
}

export const fichaDesdeFila = ({ atributo, valor }) => ({ atributo, valor });
