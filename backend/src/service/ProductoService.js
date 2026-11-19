import { ErrorAplicacion } from '../middleware/errores.js';
import { productoPublico } from '../model/Producto.js';

export function crearProductoService({ repos, diasMinimosVencimiento = 15 }) {
  return {
    listarCategorias: () => repos.categorias.listarActivas(),
    async listarProductos({ pagina, porPagina, ...filtros }) {
      const { productos, total } = await repos.productos.listar({
        ...filtros, limite: porPagina, desplazamiento: (pagina - 1) * porPagina, diasMinimosVencimiento,
      });
      return { productos: productos.map(productoPublico), total, pagina, porPagina };
    },
    async obtenerProducto(id) {
      const producto = await repos.productos.buscarPorId(id, { diasMinimosVencimiento });
      if (!producto) throw new ErrorAplicacion(404, 'NO_ENCONTRADO', 'No existe el producto solicitado.');
      return { ...productoPublico(producto), fichaTecnica: await repos.productos.listarFicha(id) };
    },
  };
}
