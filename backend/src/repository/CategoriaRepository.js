import { categoriaDesdeFila } from '../model/Categoria.js';

export function crearCategoriaRepository(ejecutor) {
  return {
    async listarActivas() {
      const [filas] = await ejecutor.execute(
        `SELECT c.id_categoria, c.nombre, c.descripcion, c.tipo_control, c.orden,
                COUNT(p.id_producto) AS total_productos
           FROM categoria c
           LEFT JOIN producto p ON p.id_categoria = c.id_categoria AND p.activo = 1
          WHERE c.activo = 1
          GROUP BY c.id_categoria
          ORDER BY c.orden, c.nombre, c.id_categoria`,
      );
      return filas.map(categoriaDesdeFila);
    },
  };
}
