import { detalleDesdeFila, historialDesdeFila, pedidoDesdeFila } from '../model/Pedido.js';
import { afectaUnaFila } from './consultas.js';

export function crearPedidoRepository(ejecutor) {
  return {
    async crear({ idCliente, idUsuarioRegistro }) {
      const [resultado] = await ejecutor.execute(
        'INSERT INTO pedido (id_cliente, id_usuario_registro) VALUES (?, ?)', [idCliente, idUsuarioRegistro],
      );
      return resultado.insertId;
    },
    async insertarLineas(idPedido, lineas) {
      const grupos = lineas.map(() => '(?, ?, ?, ?, ?)').join(', ');
      await ejecutor.execute(
        `INSERT INTO detalle_pedido (id_pedido, id_producto, id_lote_animal, cantidad, precio_unitario)
         VALUES ${grupos}`,
        lineas.flatMap(l => [idPedido, l.idProducto, l.idLoteAnimal, l.cantidad, l.precioUnitario]),
      );
    },
    async borrarLineas(idPedido) {
      await ejecutor.execute('DELETE FROM detalle_pedido WHERE id_pedido = ?', [idPedido]);
    },
    async recalcularTotal(idPedido) {
      await ejecutor.execute(
        `UPDATE pedido SET total =
          (SELECT COALESCE(SUM(subtotal), 0) FROM detalle_pedido WHERE id_pedido = ?)
          WHERE id_pedido = ?`,
        [idPedido, idPedido],
      );
    },
    async bloquear(id) {
      const [[fila]] = await ejecutor.execute(
        'SELECT id_pedido, id_cliente, estado, total FROM pedido WHERE id_pedido = ? FOR UPDATE', [id],
      );
      if (!fila) return null;
      return { id: fila.id_pedido, idCliente: fila.id_cliente, estado: fila.estado, total: Number(fila.total) };
    },
    async buscarPorId(id) {
      const [[fila]] = await ejecutor.execute(
        `SELECT p.*, c.tipo_documento, c.numero_documento, c.nombre_o_razon_social,
            (SELECT MIN(l.fecha_entrega) FROM detalle_pedido d
              JOIN lote_animal l ON l.id_lote_animal = d.id_lote_animal
              WHERE d.id_pedido = p.id_pedido) AS fecha_recojo
           FROM pedido p JOIN cliente c ON c.id_cliente = p.id_cliente WHERE p.id_pedido = ?`,
        [id],
      );
      return pedidoDesdeFila(fila);
    },
    async listarLineas(idPedido) {
      const [filas] = await ejecutor.execute(
        `SELECT d.*, p.nombre AS nombre_producto, p.unidad_medida, c.tipo_control, l.fecha_entrega
           FROM detalle_pedido d
           JOIN producto p ON p.id_producto = d.id_producto
           JOIN categoria c ON c.id_categoria = p.id_categoria
           LEFT JOIN lote_animal l ON l.id_lote_animal = d.id_lote_animal
          WHERE d.id_pedido = ? ORDER BY d.id_detalle_pedido`,
        [idPedido],
      );
      return filas.map(detalleDesdeFila);
    },
    async listarHistorial(idPedido) {
      const [filas] = await ejecutor.execute(
        `SELECT h.*, u.nombre AS usuario FROM historial_pedido h JOIN usuario u ON u.id_usuario = h.id_usuario
          WHERE h.id_pedido = ? ORDER BY h.id_historial_pedido`,
        [idPedido],
      );
      return filas.map(historialDesdeFila);
    },
    async cambiarEstado(id, de, a) {
      return afectaUnaFila(await ejecutor.execute(
        `UPDATE pedido SET estado = ?, fecha_confirmacion = IF(? = 'CONFIRMADO', NOW(), fecha_confirmacion)
          WHERE id_pedido = ? AND estado = ?`,
        [a, a, id, de],
      ));
    },
    async registrarHistorial({ idPedido, evento, estadoAnterior = null, estadoNuevo, idUsuario,
      observacion = null, idLoteOrigen = null, idLoteDestino = null }) {
      await ejecutor.execute(
        `INSERT INTO historial_pedido
          (id_pedido, evento, estado_anterior, estado_nuevo, id_usuario, observacion, id_lote_origen, id_lote_destino)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [idPedido, evento, estadoAnterior, estadoNuevo, idUsuario, observacion, idLoteOrigen, idLoteDestino],
      );
    },
  };
}
