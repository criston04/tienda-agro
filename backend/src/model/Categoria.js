export const TIPOS_CONTROL = ['LOTE_ANIMAL', 'STOCK', 'STOCK_CON_VENCIMIENTO'];

export function categoriaDesdeFila(fila) {
  if (!fila) return null;
  return {
    id: fila.id_categoria,
    nombre: fila.nombre,
    descripcion: fila.descripcion ?? null,
    tipoControl: fila.tipo_control,
    orden: fila.orden,
    totalProductos: Number(fila.total_productos),
  };
}
