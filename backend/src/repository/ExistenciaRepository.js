import { afectaUnaFila, marcadores } from './consultas.js';

const TABLAS = `FROM existencia e JOIN producto p ON p.id_producto = e.id_producto
  JOIN categoria c ON c.id_categoria = p.id_categoria`;
const SIN_FECHA_VENDIBLE = "(c.tipo_control = 'STOCK' AND e.fecha_vencimiento IS NULL)";
const REFERENCIA = 'GREATEST(CURRENT_DATE, COALESCE(CAST(? AS DATE), CURRENT_DATE))';
const ORDEN_FEFO = 'e.fecha_vencimiento IS NULL, e.fecha_vencimiento, e.id_existencia';

export function predicadoVendible(referencia) {
  return `(${SIN_FECHA_VENDIBLE} OR e.fecha_vencimiento >= ${referencia} + INTERVAL ? DAY)`;
}

export function crearExistenciaRepository(ejecutor) {
  return {
    async stockPorProducto(ids, diasMinimosVencimiento, { bloquear = false, fechaReferencia = null } = {}) {
      if (!ids.length) return [];
      // Se leen filas de existencia para que FOR SHARE sea una lectura actual en InnoDB.
      const [filas] = await ejecutor.execute(
        `SELECT e.id_producto, e.cantidad,
                (${SIN_FECHA_VENDIBLE} OR e.fecha_vencimiento >= CURRENT_DATE) AS no_vencido,
                ${predicadoVendible(REFERENCIA)} AS vendible
           ${TABLAS}
          WHERE e.id_producto IN (${marcadores(ids)}) AND e.cantidad > 0
          ORDER BY e.id_producto, ${ORDEN_FEFO}
          ${bloquear ? 'FOR SHARE OF e' : ''}`,
        [fechaReferencia, diasMinimosVencimiento, ...ids],
      );
      const totales = new Map(ids.map(id => [id, { idProducto: id, stockNoVencido: 0, stockVendible: 0 }]));
      for (const fila of filas) {
        const stock = totales.get(fila.id_producto);
        if (fila.no_vencido) stock.stockNoVencido += fila.cantidad;
        if (fila.vendible) stock.stockVendible += fila.cantidad;
      }
      return [...totales.values()];
    },
    async bloquearVendibles(idProducto, fechaReferencia, diasMinimosVencimiento) {
      const [filas] = await ejecutor.execute(
        `SELECT e.id_existencia AS id, e.cantidad ${TABLAS}
          WHERE e.id_producto = ? AND e.cantidad > 0 AND ${predicadoVendible(REFERENCIA)}
          ORDER BY ${ORDEN_FEFO} FOR UPDATE OF e`,
        [idProducto, fechaReferencia, diasMinimosVencimiento],
      );
      return filas;
    },
    async descontar(id, cantidad) {
      return afectaUnaFila(await ejecutor.execute(
        'UPDATE existencia SET cantidad = cantidad - ? WHERE id_existencia = ? AND cantidad >= ?',
        [cantidad, id, cantidad],
      ));
    },
    async registrarMovimiento({ idExistencia, tipo, cantidad, motivo = null, idPedido = null, idUsuario = null }) {
      await ejecutor.execute(
        `INSERT INTO movimiento_inventario (id_existencia, tipo, cantidad, motivo, id_pedido, id_usuario)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [idExistencia, tipo, cantidad, motivo, idPedido, idUsuario],
      );
    },
  };
}
