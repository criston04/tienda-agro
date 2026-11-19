import { enteroPositivo, exigirCamposValidos, validarId } from './validacion.js';

export const MAX_CANTIDAD_LINEA = 99999;

function recogerLineas(cuerpo, maxLineas, campos) {
  const { lineas } = cuerpo ?? {};
  if (!Array.isArray(lineas) || lineas.length < 1 || lineas.length > maxLineas) {
    campos.lineas = `Agregue entre 1 y ${maxLineas} productos al pedido.`;
    return [];
  }
  const vistas = new Set();
  return lineas.map((linea, i) => {
    const { idProducto: producto, cantidad, idLoteAnimal: lote } = linea ?? {};
    const prefijo = `lineas.${i}`;
    const idProducto = enteroPositivo(producto);
    const idLoteAnimal = enteroPositivo(lote);
    if (!idProducto) campos[`${prefijo}.idProducto`] = 'Seleccione un producto válido.';
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CANTIDAD_LINEA) {
      campos[`${prefijo}.cantidad`] = 'La cantidad debe ser un número entero entre 1 y 99999.';
    }
    if (lote != null && !idLoteAnimal) campos[`${prefijo}.idLoteAnimal`] = 'Seleccione un lote válido.';
    if (idProducto && (lote == null || idLoteAnimal)) {
      const clave = `${idProducto}:${idLoteAnimal}`;
      if (vistas.has(clave)) {
        campos[prefijo] = 'Este producto ya está en el pedido: cambie la cantidad de la línea anterior.';
      }
      vistas.add(clave);
    }
    return { idProducto, cantidad, idLoteAnimal };
  });
}

export function validarNuevoPedido(cuerpo, { maxLineas = 20, rol } = {}) {
  const campos = {};
  const idCliente = enteroPositivo(cuerpo?.idCliente);
  if ((rol !== 'CLIENTE' || cuerpo?.idCliente !== undefined) && !idCliente) {
    campos.idCliente = 'Seleccione el cliente del pedido.';
  }
  const lineas = recogerLineas(cuerpo, maxLineas, campos);
  exigirCamposValidos(campos);
  return { idCliente, lineas };
}

export function validarLineas(cuerpo, { maxLineas = 20 } = {}) {
  const campos = {};
  const lineas = recogerLineas(cuerpo, maxLineas, campos);
  exigirCamposValidos(campos);
  return { lineas };
}

export const validarIdPedido = (id) => validarId(id, 'pedido');
