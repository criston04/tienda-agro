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

export function crearProductoRepository(ejecutor) {
  return {
    async listar({ idCategoria, buscar, limite, desplazamiento, diasMinimosVencimiento = 15 }) {
      const filtros = [ACTIVOS];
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
    async buscarPorId(id, { diasMinimosVencimiento = 15 } = {}) {
      const [[fila]] = await ejecutor.execute(
        `SELECT ${COLUMNAS}, ${DISPONIBILIDAD} ${TABLAS} WHERE ${ACTIVOS} AND p.id_producto = ?`,
        [diasMinimosVencimiento, id],
      );
      return productoDesdeFila(fila);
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
