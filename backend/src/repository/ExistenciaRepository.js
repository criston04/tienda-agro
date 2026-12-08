import {
  alertaStockDesdeFila, alertaVencimientoDesdeFila, existenciaDesdeFila, movimientoDesdeFila,
} from '../model/Inventario.js';
import { afectaUnaFila, marcadores } from './consultas.js';

const TABLAS = `FROM existencia e JOIN producto p ON p.id_producto = e.id_producto
  JOIN categoria c ON c.id_categoria = p.id_categoria`;
const SIN_FECHA_VENDIBLE = "(c.tipo_control = 'STOCK' AND e.fecha_vencimiento IS NULL)";
const REFERENCIA = 'GREATEST(CURRENT_DATE, COALESCE(CAST(? AS DATE), CURRENT_DATE))';
const ORDEN_FEFO = 'e.fecha_vencimiento IS NULL, e.fecha_vencimiento, e.id_existencia';

export function predicadoVendible(referencia) {
  return `(${SIN_FECHA_VENDIBLE} OR e.fecha_vencimiento >= ${referencia} + INTERVAL ? DAY)`;
}

// Vista del inventario (RF12, HU011): vendible se mide desde hoy, con el mismo predicado que el catálogo.
const SELECT_EXISTENCIA = `SELECT e.*, p.nombre AS nombre_producto, p.unidad_medida, c.tipo_control,
       DATEDIFF(e.fecha_vencimiento, CURRENT_DATE) AS dias_para_vencer,
       ${predicadoVendible('CURRENT_DATE')} AS vendible
  ${TABLAS}`;
const SELECT_MOVIMIENTO = `SELECT m.*, e.id_producto, e.lote_fabricante, e.fecha_vencimiento,
       p.nombre AS nombre_producto, u.nombre AS usuario
  FROM movimiento_inventario m JOIN existencia e ON e.id_existencia = m.id_existencia
  JOIN producto p ON p.id_producto = e.id_producto LEFT JOIN usuario u ON u.id_usuario = m.id_usuario`;

function filtrosMovimientos({ idProducto, idExistencia, tipo, desde, hasta }) {
  const filtros = [];
  const valores = [];
  const agregar = (condicion, valor) => { filtros.push(condicion); valores.push(valor); };
  if (idProducto != null) agregar('e.id_producto = ?', idProducto);
  if (idExistencia != null) agregar('m.id_existencia = ?', idExistencia);
  if (tipo != null) agregar('m.tipo = ?', tipo);
  if (desde != null) agregar('m.fecha_hora >= CAST(? AS DATE)', desde);
  if (hasta != null) agregar('m.fecha_hora < CAST(? AS DATE) + INTERVAL 1 DAY', hasta);
  return { donde: filtros.length ? `WHERE ${filtros.join(' AND ')}` : '', valores };
}

export function crearExistenciaRepository(ejecutor) {
  return {
    async listar({ idProducto = null, soloConSaldo = true, diasMinimos = 15 } = {}) {
      const filtros = ['1 = 1'];
      const valores = [diasMinimos];
      if (idProducto != null) {
        filtros.push('e.id_producto = ?');
        valores.push(idProducto);
      }
      if (soloConSaldo) filtros.push('e.cantidad > 0');
      const [filas] = await ejecutor.execute(
        `${SELECT_EXISTENCIA} WHERE ${filtros.join(' AND ')} ORDER BY p.nombre, e.id_producto, ${ORDEN_FEFO}`, valores,
      );
      return filas.map(existenciaDesdeFila);
    },
    async buscarPorId(id, { bloquear = false, diasMinimos = 15 } = {}) {
      const [[fila]] = await ejecutor.execute(
        `${SELECT_EXISTENCIA} WHERE e.id_existencia = ? ${bloquear ? 'FOR UPDATE OF e' : ''}`, [diasMinimos, id],
      );
      return existenciaDesdeFila(fila);
    },
    // HU011 (validacion_nucleo 14.4): un ingreso del mismo lote y vencimiento suma a su fila; si no, la crea.
    // LAST_INSERT_ID(expr) hace que insertId sea el id de la fila sumada. Requiere MySQL 8.0.19+ (alias de fila).
    async sumarOCrear({ idProducto, loteFabricante, fechaVencimiento, cantidad }) {
      const [resultado] = await ejecutor.execute(
        `INSERT INTO existencia (id_producto, lote_fabricante, fecha_vencimiento, cantidad) VALUES (?, ?, ?, ?) AS nueva
           ON DUPLICATE KEY UPDATE id_existencia = LAST_INSERT_ID(existencia.id_existencia),
                                   cantidad = existencia.cantidad + nueva.cantidad`,
        [idProducto, loteFabricante, fechaVencimiento, cantidad],
      );
      return resultado.insertId;
    },
    // RN02: el ajuste nunca deja el saldo en negativo (chk_existencia_cantidad es la red de seguridad).
    async ajustar(id, cantidad) {
      return afectaUnaFila(await ejecutor.execute(
        'UPDATE existencia SET cantidad = cantidad + ? WHERE id_existencia = ? AND cantidad + ? >= 0',
        [cantidad, id, cantidad],
      ));
    },
    async buscarMovimiento(id) {
      const [[fila]] = await ejecutor.execute(`${SELECT_MOVIMIENTO} WHERE m.id_movimiento = ?`, [id]);
      return movimientoDesdeFila(fila);
    },
    async listarMovimientos({ limite, desplazamiento, ...filtro }) {
      const { donde, valores } = filtrosMovimientos(filtro);
      const [filas] = await ejecutor.query(
        `${SELECT_MOVIMIENTO} ${donde} ORDER BY m.id_movimiento DESC LIMIT ? OFFSET ?`, [...valores, limite, desplazamiento],
      );
      const [[{ total }]] = await ejecutor.execute(
        `SELECT COUNT(*) AS total FROM movimiento_inventario m JOIN existencia e ON e.id_existencia = m.id_existencia ${donde}`,
        valores,
      );
      return { movimientos: filas.map(movimientoDesdeFila), total: Number(total) };
    },
    // HU011, RN03: existencias con saldo vencidas o que vencen antes de hoy + dias.
    async porVencer(dias) {
      const [filas] = await ejecutor.execute(
        `SELECT e.id_existencia, e.id_producto, p.nombre AS nombre_producto, e.lote_fabricante, e.fecha_vencimiento,
                DATEDIFF(e.fecha_vencimiento, CURRENT_DATE) AS dias_para_vencer, e.cantidad
           FROM existencia e JOIN producto p ON p.id_producto = e.id_producto
          WHERE e.cantidad > 0 AND e.fecha_vencimiento IS NOT NULL
            AND e.fecha_vencimiento < CURRENT_DATE + INTERVAL ? DAY
          ORDER BY e.fecha_vencimiento, e.id_existencia`, [dias],
      );
      return filas.map(alertaVencimientoDesdeFila);
    },
    // HU015: productos a la venta (de stock) cuyo stock vendible no llega a su stock mínimo.
    async bajoMinimo(dias) {
      const [filas] = await ejecutor.execute(
        `SELECT p.id_producto, p.nombre, p.unidad_medida, p.stock_minimo,
                COALESCE(SUM(CASE WHEN ${predicadoVendible('CURRENT_DATE')} THEN e.cantidad END), 0) AS stock_vendible
           FROM producto p JOIN categoria c ON c.id_categoria = p.id_categoria
           LEFT JOIN existencia e ON e.id_producto = p.id_producto AND e.cantidad > 0
          WHERE c.tipo_control <> 'LOTE_ANIMAL' AND p.activo = 1 AND c.activo = 1
          GROUP BY p.id_producto, p.nombre, p.unidad_medida, p.stock_minimo
         HAVING stock_vendible < p.stock_minimo
          ORDER BY p.nombre, p.id_producto`, [dias],
      );
      return filas.map(alertaStockDesdeFila);
    },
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
      const [resultado] = await ejecutor.execute(
        `INSERT INTO movimiento_inventario (id_existencia, tipo, cantidad, motivo, id_pedido, id_usuario)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [idExistencia, tipo, cantidad, motivo, idPedido, idUsuario],
      );
      return resultado.insertId;
    },
    // RN04: reintegra cada partida que salió con el pedido; primero el saldo y luego el kárdex
    // (DEVOLUCION +), de modo que SUM(movimientos) sigue igual al saldo de cada existencia.
    // RNF08: las salidas se leen con lectura consistente (sin bloqueos sobre movimiento_inventario).
    // Es seguro porque el pedido ya está bloqueado y CONFIRMADO: sus SALIDA están confirmadas y no cambian.
    // Un UPDATE ... JOIN (subconsulta) tomaba bloqueos S de rango en fk_movimiento_pedido y provocaba
    // interbloqueos entre cancelaciones simultáneas de pedidos distintos con el mismo insumo.
    async devolverSalidas({ idPedido, idUsuario, motivo }) {
      const [salidas] = await ejecutor.execute(
        `SELECT id_existencia, -SUM(cantidad) AS salio FROM movimiento_inventario
          WHERE id_pedido = ? AND tipo = 'SALIDA' GROUP BY id_existencia ORDER BY id_existencia`,
        [idPedido],
      );
      for (const { id_existencia: idExistencia, salio } of salidas) {
        const cantidad = Number(salio);
        await ejecutor.execute('UPDATE existencia SET cantidad = cantidad + ? WHERE id_existencia = ?', [cantidad, idExistencia]);
        await ejecutor.execute(
          `INSERT INTO movimiento_inventario (id_existencia, tipo, cantidad, motivo, id_pedido, id_usuario)
           VALUES (?, 'DEVOLUCION', ?, ?, ?, ?)`,
          [idExistencia, cantidad, motivo, idPedido, idUsuario],
        );
      }
      return salidas.length;
    },
    // RN03 al reprogramar: partidas ya retiradas por el pedido que vencerían antes de
    // fechaReferencia + dias (mismo límite que predicadoVendible).
    async salidasPorVencer(idPedido, fechaReferencia, dias) {
      const [filas] = await ejecutor.execute(
        `SELECT e.id_producto, e.id_existencia, e.lote_fabricante, e.fecha_vencimiento, -SUM(m.cantidad) AS cantidad
           FROM movimiento_inventario m JOIN existencia e ON e.id_existencia = m.id_existencia
          WHERE m.id_pedido = ? AND m.tipo IN ('SALIDA', 'DEVOLUCION')
          GROUP BY e.id_existencia, e.id_producto, e.lote_fabricante, e.fecha_vencimiento
         HAVING SUM(m.cantidad) < 0 AND e.fecha_vencimiento IS NOT NULL
            AND e.fecha_vencimiento < GREATEST(CURRENT_DATE, CAST(? AS DATE)) + INTERVAL ? DAY
          ORDER BY e.id_existencia
            FOR SHARE`,
        [idPedido, fechaReferencia, dias],
      );
      return filas.map(fila => ({
        idProducto: fila.id_producto, idExistencia: fila.id_existencia, loteFabricante: fila.lote_fabricante,
        fechaVencimiento: fila.fecha_vencimiento, cantidad: Number(fila.cantidad),
      }));
    },
  };
}
