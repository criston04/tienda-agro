import { categoriaDesdeFila } from '../model/Categoria.js';
import { afectaUnaFila } from './consultas.js';

const COLUMNAS = 'c.id_categoria, c.nombre, c.descripcion, c.tipo_control, c.orden, c.activo';
// Lista blanca de columnas editables: los valores siempre van como parámetros.
const EDITABLES = { nombre: 'nombre', descripcion: 'descripcion', tipoControl: 'tipo_control', orden: 'orden', activo: 'activo' };

export function crearCategoriaRepository(ejecutor) {
  return {
    // El público ve las activas y cuenta los productos a la venta; el panel (ADMIN) ve todas y todos sus productos.
    async listar({ incluirInactivas = false } = {}) {
      const [filas] = await ejecutor.execute(
        `SELECT ${COLUMNAS}, COUNT(p.id_producto) AS total_productos
           FROM categoria c
           LEFT JOIN producto p ON p.id_categoria = c.id_categoria ${incluirInactivas ? '' : 'AND p.activo = 1'}
          ${incluirInactivas ? '' : 'WHERE c.activo = 1'}
          GROUP BY c.id_categoria
          ORDER BY c.orden, c.nombre, c.id_categoria`,
      );
      return filas.map((fila) => {
        const categoria = categoriaDesdeFila(fila);
        if (!incluirInactivas) delete categoria.activo;
        return categoria;
      });
    },
    listarActivas() {
      return this.listar();
    },
    async buscarPorId(id) {
      const [[fila]] = await ejecutor.execute(
        `SELECT ${COLUMNAS}, (SELECT COUNT(*) FROM producto p WHERE p.id_categoria = c.id_categoria) AS total_productos
           FROM categoria c WHERE c.id_categoria = ?`, [id],
      );
      return categoriaDesdeFila(fila);
    },
    // FOR UPDATE al cambiar la categoría; FOR SHARE al crear o mover un producto hacia ella.
    async bloquear(id, { compartido = false } = {}) {
      const [[fila]] = await ejecutor.execute(
        `SELECT ${COLUMNAS} FROM categoria c WHERE c.id_categoria = ? ${compartido ? 'FOR SHARE' : 'FOR UPDATE'}`, [id],
      );
      return categoriaDesdeFila(fila);
    },
    async crear({ nombre, descripcion = null, tipoControl, orden = 0 }) {
      const [resultado] = await ejecutor.execute(
        'INSERT INTO categoria (nombre, descripcion, tipo_control, orden) VALUES (?, ?, ?, ?)',
        [nombre, descripcion, tipoControl, orden],
      );
      return resultado.insertId;
    },
    async actualizar(id, cambios) {
      const pares = Object.entries(cambios).filter(([clave, valor]) => Object.hasOwn(EDITABLES, clave) && valor !== undefined);
      if (!pares.length) return false;
      return afectaUnaFila(await ejecutor.execute(
        `UPDATE categoria SET ${pares.map(([clave]) => `${EDITABLES[clave]} = ?`).join(', ')} WHERE id_categoria = ?`,
        [...pares.map(([clave, valor]) => (clave === 'activo' ? Number(valor) : valor)), id],
      ));
    },
    // RN03: con la categoría bloqueada, cuenta sus productos (activos o no) con lectura actual.
    async contarProductos(id) {
      const [[{ total }]] = await ejecutor.execute(
        'SELECT COUNT(*) AS total FROM producto WHERE id_categoria = ? FOR SHARE', [id],
      );
      return Number(total);
    },
  };
}
