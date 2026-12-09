import { TIPOS_CONTROL, normalizarNombre } from '../model/Categoria.js';
import {
  MENSAJE_IMPORTE, enteroEnRango, enteroPositivo, exigirCamposValidos, importeValido, paginacion, textoAcotado,
  textoOpcional, validarAlcance, validarId,
} from './validacion.js';

const CATEGORIA_INVALIDA = 'Seleccione una categoría válida.';
const SIN_CAMBIOS = 'Indique al menos un cambio.';
const MAX_PARES_FICHA = 30;
// SVG: ilustraciones referenciales del proyecto (cierre). Solo rutas locales: el archivo lo publica el
// despliegue y el navegador lo muestra en <img>, donde un SVG no ejecuta scripts.
const IMAGEN_LOCAL = /^\/img\/productos\/[a-z0-9-]+\.(jpg|png|webp|svg)$/;
const IMAGEN_HTTPS = /^https:\/\/\S+$/;

export function validarFiltroProductos(consulta = {}, catalogoPorPagina = 12) {
  const idCategoria = enteroPositivo(consulta.categoria);
  const campos = {};
  if (consulta.categoria !== undefined && idCategoria === null) campos.categoria = CATEGORIA_INVALIDA;
  // D8 del plan: alcance=todos (solo ADMIN) incluye productos y categorías inactivos.
  const alcance = validarAlcance(consulta.alcance, 'activos', campos);
  exigirCamposValidos(campos, 'Revise los filtros del catálogo.');
  return { ...paginacion(consulta, catalogoPorPagina, 48), idCategoria, alcance };
}

export function validarConsultaProducto(consulta = {}) {
  const campos = {};
  const alcance = validarAlcance(consulta.alcance, 'activos', campos);
  exigirCamposValidos(campos);
  return { alcance };
}

export function validarFiltroCategorias(consulta = {}) {
  const campos = {};
  const alcance = validarAlcance(consulta.alcance, 'activas', campos);
  exigirCamposValidos(campos);
  return { alcance };
}

const booleanoEstricto = (valor, campos) => {
  if (valor !== undefined && typeof valor !== 'boolean') campos.activo = 'Indique true o false.';
  return valor;
};

// RNF05: alta o edición de una familia de productos desde el panel, sin cambiar el esquema.
export function validarCategoria(cuerpo, { parcial = false } = {}) {
  const { nombre, descripcion, tipoControl, orden, activo } = cuerpo ?? {};
  const campos = {};
  const datos = {};
  if (!parcial || nombre !== undefined) {
    datos.nombre = textoAcotado(nombre, 'nombre', 'Ingrese un nombre de 3 a 80 caracteres.', campos, { minimo: 3, maximo: 80 });
  }
  if (!parcial || descripcion !== undefined) datos.descripcion = textoOpcional(descripcion, 'descripcion', 'la descripción', campos);
  if (!parcial || tipoControl !== undefined) {
    if (!TIPOS_CONTROL.includes(tipoControl)) campos.tipoControl = 'Elija un tipo de control válido.';
    datos.tipoControl = tipoControl;
  }
  if (!parcial || orden !== undefined) {
    if (!enteroEnRango(orden ?? 0, 0, 999)) campos.orden = 'El orden debe ser un número entero entre 0 y 999.';
    datos.orden = orden ?? 0;
  }
  if (parcial) {
    datos.activo = booleanoEstricto(activo, campos);
    if (Object.values(datos).every((dato) => dato === undefined) && !Object.keys(campos).length) campos.general = SIN_CAMBIOS;
  }
  exigirCamposValidos(campos);
  return Object.fromEntries(Object.entries(datos).filter(([, valor]) => valor !== undefined));
}

// RF05, HU004: pares atributo/valor; los atributos no se repiten ni con otra tilde o mayúscula (uq_ficha_atributo).
function recogerFicha(fichaTecnica, campos) {
  if (!Array.isArray(fichaTecnica) || fichaTecnica.length > MAX_PARES_FICHA) {
    campos.fichaTecnica = `Envíe la ficha como una lista de hasta ${MAX_PARES_FICHA} pares atributo y valor.`;
    return [];
  }
  const vistos = new Set();
  return fichaTecnica.map((par, i) => {
    const prefijo = `fichaTecnica.${i}`;
    const atributo = textoAcotado(par?.atributo, `${prefijo}.atributo`, 'El atributo debe tener de 2 a 60 caracteres.',
      campos, { minimo: 2, maximo: 60 });
    const valor = textoAcotado(par?.valor, `${prefijo}.valor`, 'El valor debe tener de 1 a 255 caracteres.',
      campos, { maximo: 255 });
    if (atributo !== undefined) {
      const clave = normalizarNombre(atributo);
      if (vistos.has(clave)) campos[`${prefijo}.atributo`] = 'Este atributo ya está en la ficha.';
      vistos.add(clave);
    }
    return { atributo, valor };
  });
}

export function validarFicha(cuerpo) {
  const campos = {};
  const fichaTecnica = recogerFicha(cuerpo?.fichaTecnica, campos);
  exigirCamposValidos(campos);
  return { fichaTecnica };
}

// RF04, HU011: alta (todos los datos) o edición parcial (al menos un cambio) de un producto.
export function validarProducto(cuerpo, { parcial = false } = {}) {
  const {
    idCategoria, nombre, descripcion, imagenUrl, precioUnitario, unidadMedida, cantidadMinimaPedido, stockMinimo,
    activo, fichaTecnica,
  } = cuerpo ?? {};
  const campos = {};
  const datos = {};
  const pide = (valor) => !parcial || valor !== undefined;
  if (pide(idCategoria)) {
    datos.idCategoria = enteroPositivo(idCategoria);
    if (!datos.idCategoria) campos.idCategoria = CATEGORIA_INVALIDA;
  }
  if (pide(nombre)) {
    datos.nombre = textoAcotado(nombre, 'nombre', 'Ingrese un nombre de 3 a 120 caracteres.', campos, { minimo: 3, maximo: 120 });
  }
  if (pide(descripcion)) {
    datos.descripcion = textoAcotado(descripcion, 'descripcion', 'Ingrese una descripción de hasta 500 caracteres.',
      campos, { maximo: 500 });
  }
  if (imagenUrl !== undefined) {
    const texto = imagenUrl === null ? null : textoOpcional(imagenUrl, 'imagenUrl', 'la imagen', campos);
    if (texto && (texto.length > 255 || !(IMAGEN_LOCAL.test(texto) || IMAGEN_HTTPS.test(texto)))) {
      campos.imagenUrl = 'Use una ruta /img/productos/<archivo>.jpg, .png, .webp o .svg, o una dirección https.';
    }
    datos.imagenUrl = texto;
  } else if (!parcial) {
    datos.imagenUrl = null;
  }
  if (pide(precioUnitario)) {
    if (!importeValido(precioUnitario)) campos.precioUnitario = MENSAJE_IMPORTE;
    datos.precioUnitario = precioUnitario;
  }
  if (pide(unidadMedida)) {
    datos.unidadMedida = textoAcotado(unidadMedida, 'unidadMedida', 'Ingrese la unidad de venta (hasta 30 caracteres).',
      campos, { maximo: 30 });
  }
  if (pide(cantidadMinimaPedido)) {
    // RN07: la cantidad mínima es un dato del producto (25 en pollitos BB).
    if (!enteroEnRango(cantidadMinimaPedido ?? 1, 1, 99999)) {
      campos.cantidadMinimaPedido = 'La cantidad mínima debe ser un número entero entre 1 y 99999.';
    }
    datos.cantidadMinimaPedido = cantidadMinimaPedido ?? 1;
  }
  if (pide(stockMinimo)) {
    if (!enteroEnRango(stockMinimo ?? 0, 0, 99999)) campos.stockMinimo = 'El stock mínimo debe ser un número entero entre 0 y 99999.';
    datos.stockMinimo = stockMinimo ?? 0;
  }
  if (parcial) {
    datos.activo = booleanoEstricto(activo, campos);
    if (fichaTecnica !== undefined) campos.fichaTecnica = 'La ficha técnica se cambia por separado.';
    if (Object.values(datos).every((dato) => dato === undefined) && !Object.keys(campos).length) campos.general = SIN_CAMBIOS;
  } else {
    datos.fichaTecnica = fichaTecnica === undefined ? [] : recogerFicha(fichaTecnica, campos);
  }
  exigirCamposValidos(campos);
  return Object.fromEntries(Object.entries(datos).filter(([, valor]) => valor !== undefined));
}

export const validarIdProducto = (id) => validarId(id, 'producto');
export const validarIdCategoria = (id) => validarId(id, 'categoría');
