export const TIPOS_CONTROL = ['LOTE_ANIMAL', 'STOCK', 'STOCK_CON_VENCIMIENTO'];

// La colación utf8mb4_spanish_ci compara sin tildes ni mayúsculas: «Presentación» = «presentacion».
// También iguala letras de ancho completo y ligaduras («Ｐｅｓｏ» = «Peso», «Perﬁl» = «Perfil»), que NFKD
// descompone, pero distingue la ñ («Año» ≠ «Ano»): se conserva la virgulilla (U+0303) que sigue a n/N.
// Los DTO y los repositorios en memoria usan esta misma normalización para detectar duplicados.
export const normalizarNombre = (texto) => String(texto ?? '').normalize('NFKD')
  .replace(/([nN])̃|[̀-ͯ]/g, (_, n) => (n ? `${n}̃` : ''))
  .normalize('NFC').trim().toLowerCase();

export function categoriaDesdeFila(fila) {
  if (!fila) return null;
  return {
    id: fila.id_categoria,
    nombre: fila.nombre,
    descripcion: fila.descripcion ?? null,
    tipoControl: fila.tipo_control,
    orden: fila.orden,
    ...(fila.activo !== undefined && { activo: Boolean(fila.activo) }),
    ...(fila.total_productos !== undefined && { totalProductos: Number(fila.total_productos) }),
  };
}
