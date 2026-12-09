import { centimos } from '../model/Pedido.js';

// RF14, HU015: consultas del panel de métricas sobre las tablas existentes (sin tablas de resumen).
export function crearMetricaRepository(ejecutor) {
  return {
    // Por defecto: del primer día del mes a hoy, con el reloj de MySQL (zona -05:00).
    async periodo(desde, hasta) {
      const [[fila]] = await ejecutor.execute(
        `SELECT DATE_FORMAT(COALESCE(CAST(? AS DATE), CURRENT_DATE - INTERVAL (DAYOFMONTH(CURRENT_DATE) - 1) DAY), '%Y-%m-%d') AS desde,
                DATE_FORMAT(COALESCE(CAST(? AS DATE), CURRENT_DATE), '%Y-%m-%d') AS hasta`,
        [desde, hasta],
      );
      return { desde: fila.desde, hasta: fila.hasta };
    },
    // Venta = pedido confirmado en el periodo que no se canceló después (idx_pedido_confirmacion).
    async ventasPorDia(desde, hasta) {
      const [filas] = await ejecutor.execute(
        `SELECT DATE_FORMAT(fecha_confirmacion, '%Y-%m-%d') AS fecha, COUNT(*) AS pedidos, SUM(total) AS importe
           FROM pedido
          WHERE estado <> 'CANCELADO' AND fecha_confirmacion >= CAST(? AS DATE)
            AND fecha_confirmacion < CAST(? AS DATE) + INTERVAL 1 DAY
          GROUP BY fecha ORDER BY fecha`,
        [desde, hasta],
      );
      return filas.map(({ fecha, pedidos, importe }) => ({
        fecha, pedidos: Number(pedidos), importe: centimos(Number(importe)) / 100,
      }));
    },
    // D15 del plan: lotes no cancelados con reservas y entrega desde el inicio del periodo.
    async lotesMasDemandados(desde, limite) {
      const [filas] = await ejecutor.query(
        `SELECT l.id_lote_animal, l.id_producto, p.nombre AS nombre_producto, l.fecha_entrega, l.cupo_total,
                l.cupo_total - l.cupo_disponible AS reservado
           FROM lote_animal l JOIN producto p ON p.id_producto = l.id_producto
          WHERE l.estado <> 'CANCELADO' AND l.cupo_disponible < l.cupo_total AND l.fecha_entrega >= CAST(? AS DATE)
          ORDER BY reservado DESC, l.fecha_entrega, l.id_lote_animal LIMIT ?`,
        [desde, limite],
      );
      return filas.map((fila) => ({
        idLote: fila.id_lote_animal,
        producto: { id: fila.id_producto, nombre: fila.nombre_producto },
        fechaEntrega: fila.fecha_entrega,
        reservado: Number(fila.reservado),
        cupoTotal: fila.cupo_total,
      }));
    },
  };
}
