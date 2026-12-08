import { fichaDesdeFila, productoDesdeFila } from '../model/Producto.js';
import { marcadores, patronLike } from './consultas.js';
import { predicadoVendible } from './ExistenciaRepository.js';

const COLUMNAS = 'p.*, c.nombre AS nombre_categoria, c.tipo_control';
const TABLAS = 'FROM producto p JOIN categoria c ON c.id_categoria = p.id_categoria';
const ACTIVOS = 'p.activo = 1 AND c.activo = 1';
const LOTES_VIGENTES = "l.id_producto = p.id_producto AND l.estado = 'ABIERTO' AND l.fecha_entrega > CURRENT_DATE";
const DISPONIBILIDAD = `
  CASE WHEN c.tipo_control = 'LOTE_ANIMAL' THEN
    COALESCE((SELECT SUM(l.cupo_disponible) FROM lote_animal l WHERE ${LOTES_VIGENTES}), 0)
  ELSE
    COALESCE((SELECT SUM(e.cantidad) FROM existencia e WHERE e.id_producto = p.id_producto
               AND ${predicadoVendible('CURRENT_DATE')}), 0)
  END AS cantidad_disponible,
  CASE WHEN c.tipo_control = 'LOTE_ANIMAL' THEN
    (SELECT MIN(l.fecha_entrega) FROM lote_animal l WHERE ${LOTES_VIGENTES}
       AND l.cupo_disponible >= p.cantidad_minima_pedido)
  END AS proxima_entrega`;

// Lista blanca de columnas editables desde el panel (RF04): los valores siempre van como parámetros.
const EDITABLES = {
  idCategoria: 'id_categoria', nombre: 'nombre', descripcion: 'descripcion', imagenUrl: 'imagen_url',
  precioUnitario: 'precio_unitario', unidadMedida: 'unidad_medida', cantidadMinimaPedido: 'cantidad_minima_pedido',
  stockMinimo: 'stock_minimo', activo: 'activo',
};

export function crearProductoRepository(ejecutor) {
  return {
    async listar({ idCategoria, buscar, limite, desplazamiento, diasMinimosVencimiento = 15, incluirInactivos = false }) {
      const filtros = [incluirInactivos ? '1 = 1' : ACTIVOS];
      const valores = [];
      if (idCategoria != null) {
        filtros.push('p.id_categoria = ?');
        valores.push(idCategoria);
      }
      if (buscar) {
        filtros.push("(p.nombre LIKE ? ESCAPE '!' OR p.descripcion LIKE ? ESCAPE '!')");
        valores.push(patronLike(buscar), patronLike(buscar));
      }
      const origen = `${TABLAS} WHERE ${filtros.join(' AND ')}`;
      const [filas] = await ejecutor.query(
        `SELECT ${COLUMNAS}, ${DISPONIBILIDAD} ${origen}
          ORDER BY c.orden, p.nombre, p.id_producto LIMIT ? OFFSET ?`,
        [diasMinimosVencimiento, ...valores, limite, desplazamiento],
      );
      const [[{ total }]] = await ejecutor.execute(`SELECT COUNT(*) AS total ${origen}`, valores);
      return { productos: filas.map(productoDesdeFila), total: Number(total) };
    },
    async buscarPorId(id, { diasMinimosVencimiento = 15, incluirInactivos = false } = {}) {
      const [[fila]] = await ejecutor.execute(
        `SELECT ${COLUMNAS}, ${DISPONIBILIDAD} ${TABLAS} WHERE ${incluirInactivos ? '1 = 1' : ACTIVOS} AND p.id_producto = ?`,
        [diasMinimosVencimiento, id],
      );
      return productoDesdeFila(fila);
    },
    // Producto con su tipo de control, activo o no: FOR UPDATE al editarlo, FOR SHARE al registrar una entrada.
    async bloquear(id, { compartido = false } = {}) {
      const [[fila]] = await ejecutor.execute(
        `SELECT ${COLUMNAS} ${TABLAS} WHERE p.id_producto = ? ${compartido ? 'FOR SHARE OF p' : 'FOR UPDATE OF p'}`, [id],
      );
      return productoDesdeFila(fila);
    },
    async crear({ idCategoria, nombre, descripcion, imagenUrl = null, precioUnitario, unidadMedida,
      cantidadMinimaPedido = 1, stockMinimo = 0 }) {
      const [resultado] = await ejecutor.execute(
        `INSERT INTO producto (id_categoria, nombre, descripcion, imagen_url, precio_unitario, unidad_medida,
                               cantidad_minima_pedido, stock_minimo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [idCategoria, nombre, descripcion, imagenUrl, precioUnitario, unidadMedida, cantidadMinimaPedido, stockMinimo],
      );
      return resultado.insertId;
    },
    async actualizar(id, cambios) {
      const pares = Object.entries(cambios).filter(([clave, valor]) => Object.hasOwn(EDITABLES, clave) && valor !== undefined);
      if (!pares.length) return;
      await ejecutor.execute(
        `UPDATE producto SET ${pares.map(([clave]) => `${EDITABLES[clave]} = ?`).join(', ')} WHERE id_producto = ?`,
        [...pares.map(([clave, valor]) => (clave === 'activo' ? Number(valor) : valor)), id],
      );
    },
    // RF05: la ficha es una composición del producto y se reemplaza completa (misma transacción).
    async reemplazarFicha(id, ficha) {
      await ejecutor.execute('DELETE FROM ficha_tecnica WHERE id_producto = ?', [id]);
      if (!ficha.length) return;
      await ejecutor.execute(
        `INSERT INTO ficha_tecnica (id_producto, atributo, valor, orden) VALUES ${ficha.map(() => '(?, ?, ?, ?)').join(', ')}`,
        ficha.flatMap(({ atributo, valor }, i) => [id, atributo, valor, i + 1]),
      );
    },
    async listarFicha(id) {
      const [filas] = await ejecutor.execute(
        'SELECT atributo, valor FROM ficha_tecnica WHERE id_producto = ? ORDER BY orden, id_ficha_tecnica', [id],
      );
      return filas.map(fichaDesdeFila);
    },
    async buscarParaPedido(ids, { bloquear = false } = {}) {
      if (!ids.length) return [];
      const [filas] = await ejecutor.execute(
        `SELECT ${COLUMNAS} ${TABLAS} WHERE ${ACTIVOS} AND p.id_producto IN (${marcadores(ids)})
          ORDER BY p.id_producto ${bloquear ? 'FOR SHARE' : ''}`, ids,
      );
      return filas.map(productoDesdeFila);
    },
  };
}
