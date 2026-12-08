export const MAX_LINEAS_PEDIDO = 20;
export const claveBorrador = (idUsuario) => `tienda-agro:pedido:${idUsuario}`;
const esId = (valor) => Number.isSafeInteger(valor) && valor > 0;

export function borradorVacio() {
  return { idPedido: null, idCliente: null, lineas: [] };
}

function datosLinea({ idProducto, idLoteAnimal, cantidad }) {
  return { idProducto, idLoteAnimal: idLoteAnimal ?? null, cantidad };
}

export function leerBorrador(idUsuario) {
  try {
    const guardado = JSON.parse(window.sessionStorage.getItem(claveBorrador(idUsuario)));
    if (!Array.isArray(guardado?.lineas)) return borradorVacio();
    return {
      idPedido: esId(guardado.idPedido) ? guardado.idPedido : null,
      idCliente: esId(guardado.idCliente) ? guardado.idCliente : null,
      lineas: guardado.lineas.filter((linea) => (
        esId(linea?.idProducto) && (linea.idLoteAnimal == null || esId(linea.idLoteAnimal)) &&
        (linea.cantidad === null || Number.isFinite(linea.cantidad))
      )).map(datosLinea),
    };
  } catch {
    return borradorVacio();
  }
}

export function guardarBorrador(idUsuario, borrador) {
  try {
    window.sessionStorage.setItem(claveBorrador(idUsuario), JSON.stringify(borrador));
    return true;
  } catch {
    return false;
  }
}

export function borrarBorrador(idUsuario) {
  try {
    window.sessionStorage.removeItem(claveBorrador(idUsuario));
  } catch {
    // El almacenamiento puede estar deshabilitado.
  }
}

export function agregarReserva(borrador, lote) {
  if (borrador.lineas.some((linea) => linea.idLoteAnimal === lote.id)) return borrador;
  const linea = {
    idProducto: lote.producto.id,
    idLoteAnimal: lote.id,
    cantidad: lote.producto.cantidadMinimaPedido,
  };
  return { ...borrador, lineas: [...borrador.lineas, linea] };
}

export function agregarProducto(borrador, producto) {
  if (borrador.lineas.some((linea) => linea.idProducto === producto.id && linea.idLoteAnimal === null)) {
    return borrador;
  }
  const linea = { idProducto: producto.id, idLoteAnimal: null, cantidad: 1 };
  return { ...borrador, lineas: [...borrador.lineas, linea] };
}

export function borradorDesdePedido(pedido) {
  return {
    idPedido: pedido.id,
    idCliente: pedido.cliente.id,
    lineas: pedido.lineas.map(datosLinea),
  };
}

// Venta de mostrador rechazada (p. ej. RN09): el borrador queda ligado a un pedido PENDIENTE y a su
// cliente. «Otro cliente» conserva las líneas para un pedido nuevo; el PENDIENTE anterior no reserva
// cupos ni stock y sigue en la bandeja.
export function borradorParaOtroCliente(borrador) {
  return { idPedido: null, idCliente: null, lineas: borrador.lineas.map(datosLinea) };
}

export function mensajeDescarte(codigoPendiente) {
  return codigoPendiente
    ? `Borrador descartado. El pedido ${codigoPendiente} sigue pendiente en la bandeja; no reserva cupos ni descuenta stock.`
    : 'Borrador descartado.';
}

export function cuerpoPedido(borrador, esPersonal) {
  return {
    ...(esPersonal && borrador.idPedido === null ? { idCliente: borrador.idCliente } : {}),
    lineas: borrador.lineas.map(datosLinea),
  };
}
