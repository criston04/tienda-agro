import { exigirCamposValidos } from '../dto/validacion.js';
import { ErrorAplicacion } from '../middleware/errores.js';
import { repartirFefo } from '../model/Inventario.js';

// Los métodos de pedidos (S3, S4) reciben la transacción `tx`; los del inventario (S5) usan `repos`.
export function crearInventarioService({ repos, diasMinimosVencimiento = 15 } = {}) {
  async function stockDe(repos, idsProducto, opciones = {}) {
    const filas = await repos.existencias.stockPorProducto(idsProducto, diasMinimosVencimiento, opciones);
    return new Map(filas.map(({ idProducto, ...stock }) => [idProducto, stock]));
  }

  async function resultado(tx, idExistencia, idMovimiento) {
    return {
      existencia: await tx.existencias.buscarPorId(idExistencia, { diasMinimos: diasMinimosVencimiento }),
      movimiento: await tx.existencias.buscarMovimiento(idMovimiento),
    };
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
    // RN04, HU008: la cancelación devuelve al stock todo lo que salió con el pedido.
    async devolverPedido(tx, { idPedido, idUsuario, motivo }) {
      return tx.existencias.devolverSalidas({ idPedido, idUsuario, motivo });
    },
    // RN03, HU009: partidas ya retiradas que dejarían de ser vendibles con la nueva fecha de recojo.
    async revalidarSalidas(tx, { idPedido, fechaReferencia }) {
      return tx.existencias.salidasPorVencer(idPedido, fechaReferencia, diasMinimosVencimiento);
    },

    // RF12, HU011: existencias con su stock vendible medido desde hoy.
    listarExistencias({ idProducto, soloConSaldo }) {
      return repos.existencias.listar({ idProducto, soloConSaldo, diasMinimos: diasMinimosVencimiento });
    },
    // RF12, HU011: ingreso de mercadería; suma a la existencia del mismo lote y vencimiento o la crea.
    async registrarEntrada({ idProducto, loteFabricante, fechaVencimiento, cantidad, motivo }, actor) {
      return repos.transaccion(async (tx) => {
        // FOR SHARE: el tipo de control del producto no cambia mientras se registra la entrada.
        const producto = await tx.productos.bloquear(idProducto, { compartido: true });
        if (!producto) exigirCamposValidos({ idProducto: 'Seleccione un producto válido.' });
        const { tipoControl } = producto.categoria;
        if (tipoControl === 'LOTE_ANIMAL') {
          throw new ErrorAplicacion(409, 'PRODUCTO_NO_VALIDO', 'El producto no se controla por stock.');
        }
        // RN03: los productos con vencimiento exigen la fecha en cada existencia.
        if (tipoControl === 'STOCK_CON_VENCIMIENTO' && !fechaVencimiento) {
          exigirCamposValidos({ fechaVencimiento: 'Indique la fecha de vencimiento.' });
        }
        const idExistencia = await tx.existencias.sumarOCrear({ idProducto, loteFabricante, fechaVencimiento, cantidad });
        const idMovimiento = await tx.existencias.registrarMovimiento({
          idExistencia, tipo: 'ENTRADA', cantidad, motivo, idUsuario: actor.id,
        });
        return resultado(tx, idExistencia, idMovimiento);
      });
    },
    // RF12, HU011: ajuste manual con motivo (solo ADMIN); RN02: nunca deja stock negativo.
    async ajustar({ idExistencia, cantidad, motivo }, actor) {
      return repos.transaccion(async (tx) => {
        const existencia = await tx.existencias.buscarPorId(idExistencia, { bloquear: true });
        if (!existencia) throw new ErrorAplicacion(404, 'NO_ENCONTRADO', 'No existe la existencia indicada.');
        if (!await tx.existencias.ajustar(idExistencia, cantidad)) {
          throw new ErrorAplicacion(409, 'SIN_STOCK', 'El ajuste dejaría el stock en negativo.');
        }
        const idMovimiento = await tx.existencias.registrarMovimiento({
          idExistencia, tipo: 'AJUSTE', cantidad, motivo, idUsuario: actor.id,
        });
        return resultado(tx, idExistencia, idMovimiento);
      });
    },
    async listarMovimientos({ pagina, porPagina, ...filtro }) {
      const { movimientos, total } = await repos.existencias.listarMovimientos({
        ...filtro, limite: porPagina, desplazamiento: (pagina - 1) * porPagina,
      });
      return { movimientos, total, pagina, porPagina };
    },
    // HU011, RN03, HU015: una sola fuente para las alertas del inventario y el inventario crítico de las métricas.
    async alertas() {
      const [porVencer, bajoMinimo] = await Promise.all([
        repos.existencias.porVencer(diasMinimosVencimiento),
        repos.existencias.bajoMinimo(diasMinimosVencimiento),
      ]);
      return { diasMinimos: diasMinimosVencimiento, porVencer, bajoMinimo };
    },
  };
}
