import { MENSAJE_FORMULARIO } from '../dto/validacion.js';
import { ErrorAplicacion } from '../middleware/errores.js';
import { puedeConfirmarPedido } from '../model/Cliente.js';
import { errorDeLote } from '../model/LoteAnimal.js';
import { centimos, IMPORTE_MAXIMO } from '../model/Pedido.js';

const FORMATO = (fecha) => fecha.split('-').reverse().join('/');
const MAX_CENTIMOS = centimos(IMPORTE_MAXIMO);
const SIN_PERMISO = 'Su usuario no tiene permiso para realizar esta acción.';
const NO_ENCONTRADO = () => new ErrorAplicacion(404, 'NO_ENCONTRADO', 'No existe el pedido solicitado.');
const estadoInvalido = (operacion) => new ErrorAplicacion(409, 'ESTADO_INVALIDO',
  `El pedido ya no está pendiente: no se puede ${operacion}.`);
const lineaInvalida = (campo) => ({
  tipo: 'LINEA_INVALIDA', mensaje: 'Revise los productos del pedido: hay líneas que no se pueden registrar.', campo,
});
const importeInvalido = () => ({
  status: 400, tipo: 'ENTRADA', mensaje: MENSAJE_FORMULARIO,
  campo: 'El importe de esta línea supera el máximo de S/ 99 999 999.99: reduzca la cantidad.',
});
const errorPrecio = (anterior, actual) => ({
  tipo: 'PRECIO_CAMBIADO',
  mensaje: 'El precio de algunos productos cambió desde que guardó el pedido. Revise el pedido y guárdelo de nuevo para aceptar los precios actuales.',
  campo: `El precio cambió de S/ ${anterior.toFixed(2)} a S/ ${actual.toFixed(2)}.`,
});

function errorVigencia(lote) {
  const tipo = errorDeLote(lote);
  if (tipo === 'LOTE_NO_DISPONIBLE') return {
    tipo, mensaje: 'El lote elegido ya no admite reservas. Elija otro lote.',
    campo: lote ? `Lote del ${FORMATO(lote.fechaEntrega)}: cerrado para reservas.` : 'El lote elegido ya no admite reservas.',
  };
  if (tipo === 'LOTE_VENCIDO') return {
    tipo, mensaje: 'La fecha de entrega del lote elegido ya pasó. Elija otro lote.',
    campo: `Lote del ${FORMATO(lote.fechaEntrega)}: su fecha ya pasó.`,
  };
  return null;
}

function errorCupo(lote) {
  const fecha = FORMATO(lote.fechaEntrega);
  const quedan = lote.cupoDisponible;
  return {
    tipo: 'SIN_CUPO',
    mensaje: `El lote del ${fecha} ya no tiene cupo suficiente: quedan ${quedan}. Elija otro lote o reduzca la cantidad.`,
    campo: `Quedan ${quedan} cupos en el lote del ${fecha}.`,
  };
}

function errorStock(linea, stock, diasMinimosVencimiento) {
  const { nombre, unidadMedida } = linea.producto;
  const { stockNoVencido = 0, stockVendible = 0 } = stock ?? {};
  if (stockNoVencido < linea.cantidad) return {
    tipo: 'SIN_STOCK',
    mensaje: `No hay stock suficiente de ${nombre}: quedan ${stockNoVencido} ${unidadMedida}.`,
    campo: `Quedan ${stockNoVencido} ${unidadMedida} de ${nombre}.`,
  };
  if (stockVendible < linea.cantidad) return {
    tipo: 'PRODUCTO_POR_VENCER',
    mensaje: `Parte del stock de ${nombre} vence en menos de ${diasMinimosVencimiento} días desde la fecha de recojo y no se puede vender: hay ${stockVendible} unidades vendibles.`,
    campo: `Hay ${stockVendible} unidades vendibles de ${nombre}.`,
  };
  return null;
}

function lanzarErroresLineas(errores) {
  if (!errores.length) return;
  const [, primero] = errores[0];
  const campos = Object.fromEntries(errores.map(([indice, error]) => [`lineas.${indice}`, error.campo]));
  throw new ErrorAplicacion(primero.status ?? 409, primero.tipo, primero.mensaje, { campos });
}

function revisarLinea({ producto, lote, idLoteAnimal, cantidad, precioAnterior, precioUnitario }, confirmar) {
  if (!producto) return lineaInvalida('Este producto ya no está a la venta.');
  if (producto.categoria.tipoControl === 'LOTE_ANIMAL') {
    if (idLoteAnimal == null) return lineaInvalida('Elija la fecha de entrega (lote) de esta reserva.');
    if (lote?.producto.id !== producto.id) return lineaInvalida('El lote elegido no corresponde a este producto.');
  } else if (idLoteAnimal != null) {
    return lineaInvalida('Este producto no se reserva por lotes.');
  }
  const minimo = producto.cantidadMinimaPedido;
  if (cantidad < minimo) return {
    tipo: 'MINIMO_NO_ALCANZADO',
    mensaje: `Las reservas de ${producto.nombre} exigen un mínimo de ${minimo} unidades.`,
    campo: `Mínimo ${minimo} unidades por reserva.`,
  };
  const vigencia = lote && errorVigencia(lote);
  if (vigencia) return vigencia;
  if (confirmar && centimos(precioAnterior) !== centimos(precioUnitario)) return errorPrecio(precioAnterior, precioUnitario);
  return null;
}

export function crearPedidoService({ repos, inventarioService, diasMinimosVencimiento = 15 }) {
  async function prepararLineas(ejecutor, lineas, { modo }) {
    const confirmar = modo === 'confirmar';
    const idsProducto = [...new Set(lineas.map(l => l.idProducto))].sort((a, b) => a - b);
    const idsLote = [...new Set(lineas.map(l => l.idLoteAnimal).filter(id => id != null))];
    const productos = new Map((await ejecutor.productos.buscarParaPedido(idsProducto, { bloquear: confirmar }))
      .map(producto => [producto.id, producto]));
    const lotes = await ejecutor.lotes.buscarVarios(idsLote);
    const preparadas = lineas.map((linea, indice) => {
      const producto = productos.get(linea.idProducto);
      const lote = lotes.get(linea.idLoteAnimal);
      return { ...linea, indice, producto, lote, precioAnterior: linea.precioUnitario,
        precioUnitario: lote?.precioUnitario ?? producto?.precioUnitario };
    });
    let stock = new Map();
    if (!confirmar) {
      const fechas = [...lotes.values()].filter(l => l.vigente).map(l => l.fechaEntrega).sort();
      const insumos = [...productos.values()].filter(p => p.categoria.tipoControl !== 'LOTE_ANIMAL').map(p => p.id);
      stock = await inventarioService.stockDe(ejecutor, insumos, { fechaReferencia: fechas[0] ?? null });
    }

    const errores = [];
    let total = 0;
    for (const linea of preparadas) {
      let error = revisarLinea(linea, confirmar);
      if (!error && !confirmar) {
        if (linea.lote) {
          if (linea.lote.cupoDisponible < linea.cantidad) error = errorCupo(linea.lote);
        } else {
          error = errorStock(linea, stock.get(linea.idProducto), diasMinimosVencimiento);
        }
        const importe = linea.cantidad * centimos(linea.precioUnitario);
        if (!error && importe > MAX_CENTIMOS) error = importeInvalido();
        total += importe;
      }
      if (error) errores.push([linea.indice, error]);
    }
    lanzarErroresLineas(errores);
    if (!confirmar && total > MAX_CENTIMOS) {
      throw new ErrorAplicacion(400, 'ENTRADA', MENSAJE_FORMULARIO, {
        campos: { lineas: 'El total del pedido supera el máximo de S/ 99 999 999.99.' },
      });
    }
    return preparadas;
  }

  async function clienteParaCrear(tx, idCliente, actor) {
    if (actor.rol === 'CLIENTE') {
      const cliente = await tx.clientes.buscarPorIdUsuario(actor.id);
      if (!cliente || (idCliente != null && idCliente !== cliente.id)) throw new ErrorAplicacion(403, 'SIN_PERMISO', SIN_PERMISO);
      return cliente;
    }
    const cliente = await tx.clientes.buscarPorId(idCliente);
    if (!cliente) throw new ErrorAplicacion(404, 'NO_ENCONTRADO', 'No existe el cliente indicado.');
    return cliente;
  }

  async function exigirAcceso(tx, idCliente, actor) {
    if (idCliente == null) throw NO_ENCONTRADO();
    if (actor.rol === 'CLIENTE') {
      const cliente = await tx.clientes.buscarPorIdUsuario(actor.id);
      if (cliente?.id !== idCliente) throw NO_ENCONTRADO();
    }
  }

  async function vista(tx, pedido) {
    const lineas = await tx.pedidos.listarLineas(pedido.id);
    const historial = await tx.pedidos.listarHistorial(pedido.id);
    return { ...pedido, lineas, historial };
  }

  async function bloquearPendiente(tx, id, actor, operacion) {
    const pedido = await tx.pedidos.bloquear(id);
    await exigirAcceso(tx, pedido?.idCliente, actor);
    if (pedido.estado !== 'PENDIENTE') throw estadoInvalido(operacion);
    return pedido;
  }

  async function registrarLineas(tx, id, preparadas) {
    await tx.pedidos.insertarLineas(id, preparadas);
    await tx.pedidos.recalcularTotal(id);
  }

  return {
    async crear({ idCliente, lineas }, actor) {
      return repos.transaccion(async (tx) => {
        const cliente = await clienteParaCrear(tx, idCliente, actor);
        const preparadas = await prepararLineas(tx, lineas, { modo: 'guardar' });
        const id = await tx.pedidos.crear({ idCliente: cliente.id, idUsuarioRegistro: actor.id });
        await registrarLineas(tx, id, preparadas);
        await tx.pedidos.registrarHistorial({ idPedido: id, evento: 'CREACION', estadoNuevo: 'PENDIENTE', idUsuario: actor.id });
        return vista(tx, await tx.pedidos.buscarPorId(id));
      });
    },
    async obtener(id, actor) {
      return repos.transaccion(async (tx) => {
        const pedido = await tx.pedidos.buscarPorId(id);
        await exigirAcceso(tx, pedido?.cliente.id, actor);
        return vista(tx, pedido);
      });
    },
    async reemplazarLineas(id, lineas, actor) {
      return repos.transaccion(async (tx) => {
        await bloquearPendiente(tx, id, actor, 'cambiar sus productos');
        const preparadas = await prepararLineas(tx, lineas, { modo: 'guardar' });
        await tx.pedidos.borrarLineas(id);
        await registrarLineas(tx, id, preparadas);
        return vista(tx, await tx.pedidos.buscarPorId(id));
      });
    },
    async confirmar(id, actor) {
      return repos.transaccion(async (tx) => {
        const operacion = 'confirmar';
        const pedido = await bloquearPendiente(tx, id, actor, operacion);
        const lineas = await tx.pedidos.listarLineas(id);
        if (!lineas.length) throw new ErrorAplicacion(409, 'PEDIDO_VACIO', 'Agregue al menos un producto antes de confirmar.');
        const cliente = await tx.clientes.buscarPorId(pedido.idCliente, { bloquear: true });
        if (!puedeConfirmarPedido(cliente)) {
          throw new ErrorAplicacion(409, 'CLIENTE_NO_HABILITADO',
            'El RUC del cliente no figura como ACTIVO y HABIDO en SUNAT: no se puede confirmar el pedido. Pida al personal que reverifique sus datos.');
        }
        const preparadas = await prepararLineas(tx, lineas, { modo: 'confirmar' });
        const animales = preparadas.filter(l => l.idLoteAnimal != null).sort((a, b) => a.idLoteAnimal - b.idLoteAnimal);
        const insumos = preparadas.filter(l => l.idLoteAnimal == null).sort((a, b) => a.idProducto - b.idProducto);
        for (const linea of animales) {
          const { idLoteAnimal, cantidad, precioAnterior, indice } = linea;
          if (!await tx.lotes.descontarCupo(idLoteAnimal, cantidad, { precioUnitario: precioAnterior })) {
            const lote = await tx.lotes.bloquear(idLoteAnimal);
            let error = errorVigencia(lote);
            if (!error && centimos(precioAnterior) !== centimos(lote.precioUnitario)) {
              error = errorPrecio(precioAnterior, lote.precioUnitario);
            }
            lanzarErroresLineas([[indice, error ?? errorCupo(lote)]]);
          }
        }
        const fechaReferencia = await tx.lotes.fechaRecojo(animales.map(l => l.idLoteAnimal));
        for (const linea of insumos) {
          const stock = await inventarioService.descontarFefo(tx, {
            idProducto: linea.idProducto, cantidad: linea.cantidad, idPedido: id, idUsuario: actor.id, fechaReferencia,
          });
          if (stock) {
            const error = errorStock(linea, stock, diasMinimosVencimiento);
            lanzarErroresLineas([[linea.indice, error ?? errorStock(linea, { ...stock, stockNoVencido: 0 }, diasMinimosVencimiento)]]);
          }
        }
        if (!await tx.pedidos.cambiarEstado(id, 'PENDIENTE', 'CONFIRMADO')) throw estadoInvalido(operacion);
        await tx.pedidos.registrarHistorial({
          idPedido: id, evento: 'CAMBIO_ESTADO', estadoAnterior: 'PENDIENTE', estadoNuevo: 'CONFIRMADO', idUsuario: actor.id,
        });
        const actualizado = await tx.pedidos.buscarPorId(id);
        return vista(tx, { ...actualizado, fechaRecojo: fechaReferencia });
      });
    },
  };
}
