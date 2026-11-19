import { repartirFefo } from '../model/Inventario.js';

export function crearInventarioService({ diasMinimosVencimiento = 15 } = {}) {
  async function stockDe(repos, idsProducto, opciones = {}) {
    const filas = await repos.existencias.stockPorProducto(idsProducto, diasMinimosVencimiento, opciones);
    return new Map(filas.map(({ idProducto, ...stock }) => [idProducto, stock]));
  }

  return {
    stockDe,
    async descontarFefo(tx, { idProducto, cantidad, idPedido, idUsuario, fechaReferencia }) {
      const existencias = await tx.existencias.bloquearVendibles(idProducto, fechaReferencia, diasMinimosVencimiento);
      const reparto = repartirFefo(cantidad, existencias);
      if (reparto === null) {
        const stock = await stockDe(tx, [idProducto], { bloquear: true, fechaReferencia });
        return stock.get(idProducto) ?? { stockNoVencido: 0, stockVendible: 0 };
      }
      for (const partida of reparto) {
        if (!await tx.existencias.descontar(partida.idExistencia, partida.cantidad)) {
          // Con los bloqueos vigentes esto solo puede indicar una inconsistencia.
          const err = new Error('El saldo de una existencia bloqueada cambió durante el descuento.');
          err.errno = 3819;
          throw err;
        }
        await tx.existencias.registrarMovimiento({
          idExistencia: partida.idExistencia, tipo: 'SALIDA', cantidad: -partida.cantidad, idPedido, idUsuario,
        });
      }
      return null;
    },
  };
}
