import { ESTADOS_LOTE } from '../model/LoteAnimal.js';
import { enteroPositivo, exigirCamposValidos, validarId } from './validacion.js';

const PRODUCTO_INVALIDO = 'Seleccione un producto válido.';

export function esFechaValida(texto) {
  if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [anio, mes, dia] = texto.split('-').map(Number);
  const bisiesto = anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);
  const dias = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return anio > 0 && dia > 0 && dia <= dias[mes - 1];
}

function validarDatos({ fechaEntrega, cupoTotal, precioUnitario }, campos, obligatorio) {
  if ((obligatorio || fechaEntrega !== undefined) && !esFechaValida(fechaEntrega)) {
    campos.fechaEntrega = 'Ingrese una fecha válida (AAAA-MM-DD).';
  }
  if ((obligatorio || cupoTotal !== undefined)
    && (!Number.isInteger(cupoTotal) || cupoTotal < 1 || cupoTotal > 100000)) {
    campos.cupoTotal = 'El cupo debe ser un número entero entre 1 y 100000.';
  }
  if (obligatorio || precioUnitario !== undefined) {
    const enCentimos = typeof precioUnitario === 'number' ? precioUnitario * 100 : NaN;
    const centimos = Math.round(enCentimos);
    if (!(Math.abs(centimos - enCentimos) < 1e-6 && centimos >= 1 && centimos <= 9999999)) {
      campos.precioUnitario = 'Ingrese un precio mayor que 0 con hasta dos decimales.';
    }
  }
}

export function validarNuevoLote(cuerpo) {
  const { idProducto, fechaEntrega, cupoTotal, precioUnitario } = cuerpo ?? {};
  const datos = { fechaEntrega, cupoTotal, precioUnitario };
  const campos = {};
  const producto = enteroPositivo(idProducto);
  if (!producto) campos.idProducto = PRODUCTO_INVALIDO;
  validarDatos(datos, campos, true);
  exigirCamposValidos(campos);
  return { idProducto: producto, ...datos };
}

export function validarCambioLote(cuerpo) {
  const { fechaEntrega, cupoTotal, precioUnitario, estado } = cuerpo ?? {};
  const datos = { fechaEntrega, cupoTotal, precioUnitario };
  const campos = {};
  const hayDatos = Object.values(datos).some((dato) => dato !== undefined);
  validarDatos(datos, campos, false);
  if (estado !== undefined) {
    if (!ESTADOS_LOTE.includes(estado)) campos.estado = 'Estado no válido.';
    else if (hayDatos) campos.estado = 'Cambie el estado por separado.';
  } else if (!hayDatos) {
    campos.general = 'Indique al menos un cambio.';
  }
  exigirCamposValidos(campos);
  return { ...datos, estado };
}

export function validarFiltroLotes({ producto, alcance = 'abiertos' } = {}) {
  const campos = {};
  const idProducto = enteroPositivo(producto);
  if (producto !== undefined && !idProducto) campos.producto = PRODUCTO_INVALIDO;
  if (!['abiertos', 'todos'].includes(alcance)) campos.alcance = 'Indique abiertos o todos.';
  exigirCamposValidos(campos);
  return { idProducto, alcance };
}

export const validarIdLote = (id) => validarId(id, 'lote');
