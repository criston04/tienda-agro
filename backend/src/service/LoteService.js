import { exigirCamposValidos } from '../dto/validacion.js';
import { ErrorAplicacion } from '../middleware/errores.js';
import { puedeCambiarEstadoLote } from '../model/LoteAnimal.js';
import { duplicadoDe } from '../repository/consultas.js';

const fechaNoFutura = () => exigirCamposValidos({ fechaEntrega: 'La fecha de entrega debe ser posterior a hoy.' });
const conflicto = (tipo, mensaje) => new ErrorAplicacion(409, tipo, mensaje);
const loteVencido = () => conflicto('LOTE_VENCIDO', 'No se puede reabrir un lote cuya fecha de entrega ya pasó.');
const loteConReservas = () => conflicto('LOTE_CON_RESERVAS',
  'El lote tiene reservas: no se puede cambiar su fecha ni cancelarlo. Reprograme o cancele primero esas reservas.');

async function sinDuplicarFecha(operacion) {
  try {
    return await operacion();
  } catch (err) {
    if (duplicadoDe(err, 'uq_lote_producto_fecha')) {
      throw conflicto('LOTE_DUPLICADO', 'Ya existe un lote de ese producto para esa fecha.');
    }
    throw err;
  }
}

export function crearLoteService({ repos }) {
  return {
    async listar({ alcance, idProducto }, actor) {
      if (alcance !== 'todos') return repos.lotes.listarAbiertos({ idProducto });
      if (!actor) throw new ErrorAplicacion(401, 'NO_AUTENTICADO', 'Debe iniciar sesión para continuar.');
      if (actor.rol !== 'VENDEDOR' && actor.rol !== 'ADMIN') {
        throw new ErrorAplicacion(403, 'SIN_PERMISO', 'Su usuario no tiene permiso para realizar esta acción.');
      }
      return repos.lotes.listarTodos({ idProducto });
    },
    async crear(entrada, idActor) {
      return sinDuplicarFecha(() => repos.transaccion(async (tx) => {
        const [producto] = await tx.productos.buscarParaPedido([entrada.idProducto], { bloquear: true });
        if (producto?.categoria.tipoControl !== 'LOTE_ANIMAL') {
          throw conflicto('PRODUCTO_NO_VALIDO', 'El producto elegido no se vende por lotes de animales.');
        }
        const id = await tx.lotes.crear({ ...entrada, idUsuario: idActor });
        if (id === null) fechaNoFutura();
        return tx.lotes.buscarPorId(id);
      }));
    },
    async actualizar(id, { estado, fechaEntrega, cupoTotal, precioUnitario }) {
      return sinDuplicarFecha(() => repos.transaccion(async (tx) => {
        const lote = await tx.lotes.bloquear(id);
        if (!lote) throw new ErrorAplicacion(404, 'NO_ENCONTRADO', 'No existe el lote solicitado.');
        if (lote.estado === 'CANCELADO') {
          throw conflicto('LOTE_CANCELADO', 'El lote está cancelado y ya no se puede modificar.');
        }
        if (estado !== undefined) {
          if (!puedeCambiarEstadoLote(lote.estado, estado)) {
            throw conflicto('ESTADO_LOTE_INVALIDO', 'Ese cambio de estado no está permitido para el lote.');
          }
          if (estado === 'CANCELADO' && lote.cupoReservado > 0) throw loteConReservas();
          if (!await tx.lotes.cambiarEstado(id, lote.estado, estado)) throw loteVencido();
        } else {
          if (fechaEntrega !== undefined) {
            if (lote.cupoReservado > 0) throw loteConReservas();
            if (!await tx.lotes.cambiarFecha(id, fechaEntrega)) fechaNoFutura();
          }
          if (cupoTotal !== undefined && !await tx.lotes.cambiarCupoTotal(id, cupoTotal)) {
            throw conflicto('CUPO_MENOR_A_RESERVADO', `El cupo no puede ser menor que las ${lote.cupoReservado} unidades ya reservadas.`);
          }
          if (precioUnitario !== undefined) await tx.lotes.cambiarPrecio(id, precioUnitario);
        }
        return tx.lotes.buscarPorId(id);
      }));
    },
  };
}
