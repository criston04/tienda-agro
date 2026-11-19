import { enteroPositivo, exigirCamposValidos, paginacion, validarId } from './validacion.js';

export function validarFiltroProductos(consulta = {}, catalogoPorPagina = 12) {
  const idCategoria = enteroPositivo(consulta.categoria);
  if (consulta.categoria !== undefined && idCategoria === null) {
    exigirCamposValidos({ categoria: 'Seleccione una categoría válida.' }, 'Revise los filtros del catálogo.');
  }
  return { ...paginacion(consulta, catalogoPorPagina, 48), idCategoria };
}

export const validarIdProducto = (id) => validarId(id, 'producto');
