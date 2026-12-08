/**
 * Ayudantes puros de P15 /panel/catalogo/ (RF04, RF05, HU011, RNF05). Igual que en el resto del panel, la
 * interfaz avisa y arma cuerpos; las reglas las aplica el backend (409 DUPLICADO, 409 CATEGORIA_NO_COMPATIBLE…).
 */

// RN03: el tipo de control de la categoría decide cómo se vende y se controla cada producto.
export const TIPOS_CONTROL = {
  LOTE_ANIMAL: 'Lotes de animales (cupos y fecha de entrega)',
  STOCK: 'Stock sin vencimiento',
  STOCK_CON_VENCIMIENTO: 'Stock con fecha de vencimiento',
};

export const etiquetaTipoControl = (tipo) => TIPOS_CONTROL[tipo] ?? tipo ?? '—';

export const MAX_PARES_FICHA = 30;

// Misma comparación que la colación utf8mb4_spanish_ci y que normalizarNombre del backend: sin tildes ni
// mayúsculas, ancho completo y ligaduras igualados (NFKD), pero la ñ se conserva («Año» ≠ «Ano»).
export const normalizar = (texto) => String(texto ?? '').normalize('NFKD')
  .replace(/([nN])̃|[̀-ͯ]/g, (_, n) => (n ? `${n}̃` : ''))
  .normalize('NFC').trim().toLowerCase();

const recortar = (texto) => String(texto ?? '').trim();

// Propuesta de P15 (HU004): atributos que ya usa otro producto de la categoría y aún no están en la ficha, con valor vacío.
export function fichaSugerida(fichaDeReferencia, fichaActual = []) {
  const presentes = new Set(fichaActual.map(({ atributo }) => normalizar(atributo)).filter(Boolean));
  const sugeridos = [];
  for (const { atributo } of fichaDeReferencia ?? []) {
    const clave = normalizar(atributo);
    if (!clave || presentes.has(clave)) continue;
    presentes.add(clave);
    sugeridos.push({ atributo: recortar(atributo), valor: '' });
  }
  return sugeridos;
}

// Advertencia que no bloquea: atributos escritos sin valor (no se guardan).
export const atributosVacios = (ficha) => (ficha ?? [])
  .filter(({ atributo, valor }) => recortar(atributo) && !recortar(valor))
  .map(({ atributo }) => recortar(atributo));

// Índices de las filas que repiten un atributo anterior (uq_ficha_atributo), con el mensaje del backend.
export function atributosRepetidos(ficha) {
  const vistos = new Set();
  const errores = {};
  (ficha ?? []).forEach(({ atributo }, indice) => {
    const clave = normalizar(atributo);
    if (!clave) return;
    if (vistos.has(clave)) errores[indice] = 'Este atributo ya está en la ficha.';
    vistos.add(clave);
  });
  return errores;
}

// Filas que se envían: recortadas y sin las que no tienen valor (las vacías solo se advierten).
export const fichaParaEnviar = (ficha) => (ficha ?? [])
  .map(({ atributo, valor }) => ({ atributo: recortar(atributo), valor: recortar(valor) }))
  .filter(({ atributo, valor }) => atributo && valor);

// Texto del formulario → número si lo parece; si no, se envía el texto para que el backend responda con su mensaje.
function numero(texto) {
  const limpio = recortar(texto);
  return /^\d+(\.\d+)?$/.test(limpio) ? Number(limpio) : limpio;
}

export const VALORES_PRODUCTO = {
  idCategoria: '', nombre: '', descripcion: '', imagenUrl: '', precioUnitario: '', unidadMedida: '',
  cantidadMinimaPedido: '1', stockMinimo: '0',
};

export function valoresDeProducto(producto) {
  if (!producto) return { ...VALORES_PRODUCTO };
  return {
    idCategoria: String(producto.categoria?.id ?? ''),
    nombre: producto.nombre ?? '',
    descripcion: producto.descripcion ?? '',
    imagenUrl: producto.imagenUrl ?? '',
    precioUnitario: producto.precioUnitario == null ? '' : producto.precioUnitario.toFixed(2),
    unidadMedida: producto.unidadMedida ?? '',
    cantidadMinimaPedido: String(producto.cantidadMinimaPedido ?? 1),
    stockMinimo: String(producto.stockMinimo ?? 0),
  };
}

// Cuerpo completo de POST /api/productos (la ficha se agrega aparte).
export function cuerpoProducto(valores) {
  const imagen = recortar(valores.imagenUrl);
  return {
    idCategoria: numero(valores.idCategoria),
    nombre: recortar(valores.nombre),
    descripcion: recortar(valores.descripcion),
    ...(imagen && { imagenUrl: imagen }),
    precioUnitario: numero(valores.precioUnitario),
    unidadMedida: recortar(valores.unidadMedida),
    cantidadMinimaPedido: numero(valores.cantidadMinimaPedido),
    stockMinimo: numero(valores.stockMinimo),
  };
}

// PATCH /api/productos/:id: solo lo que cambió (imagen vacía = quitar la imagen, null).
export function cambiosProducto(original, valores) {
  const completo = cuerpoProducto(valores);
  const actual = {
    idCategoria: original.categoria?.id,
    nombre: original.nombre,
    descripcion: original.descripcion,
    imagenUrl: original.imagenUrl ?? null,
    precioUnitario: original.precioUnitario,
    unidadMedida: original.unidadMedida,
    cantidadMinimaPedido: original.cantidadMinimaPedido,
    stockMinimo: original.stockMinimo,
  };
  const nuevo = { ...completo, imagenUrl: completo.imagenUrl ?? null };
  return Object.fromEntries(Object.entries(nuevo).filter(([campo, valor]) => valor !== actual[campo]));
}

export const VALORES_CATEGORIA = { nombre: '', descripcion: '', tipoControl: 'STOCK', orden: '0' };

export function valoresDeCategoria(categoria) {
  if (!categoria) return { ...VALORES_CATEGORIA };
  return {
    nombre: categoria.nombre ?? '',
    descripcion: categoria.descripcion ?? '',
    tipoControl: categoria.tipoControl,
    orden: String(categoria.orden ?? 0),
  };
}

// POST /api/categorias (descripción vacía = sin descripción) o, con original, PATCH solo con lo cambiado.
export function cuerpoCategoria(valores, original = null) {
  const cuerpo = {
    nombre: recortar(valores.nombre),
    descripcion: recortar(valores.descripcion) || null,
    tipoControl: valores.tipoControl,
    orden: numero(valores.orden),
  };
  if (!original) return cuerpo;
  return Object.fromEntries(Object.entries(cuerpo).filter(([campo, valor]) => valor !== (original[campo] ?? null)));
}

// Categorías a las que el producto puede pasar: activas y del mismo tipo de control (13.1; el backend responde 409 si no).
export const categoriasCompatibles = (categorias, tipoControl) => (categorias ?? [])
  .filter((categoria) => categoria.activo !== false && categoria.tipoControl === tipoControl);

// Fila del editor que corresponde a cada par enviado (las filas sin valor no se envían).
export const filasEnviadas = (ficha) => (ficha ?? [])
  .map(({ atributo, valor }, indice) => (recortar(atributo) && recortar(valor) ? indice : null))
  .filter((indice) => indice !== null);

// Mensajes de error de la ficha del backend (fichaTecnica.N.atributo / .valor) agrupados por fila del editor.
export function erroresFicha(campos, ficha = null) {
  const filas = {};
  const mapa = ficha ? filasEnviadas(ficha) : null;
  for (const [clave, mensaje] of Object.entries(campos ?? {})) {
    const partes = /^fichaTecnica\.(\d+)\.(atributo|valor)$/.exec(clave);
    if (!partes) continue;
    const indice = mapa ? mapa[Number(partes[1])] ?? Number(partes[1]) : Number(partes[1]);
    filas[indice] = { ...filas[indice], [partes[2]]: mensaje };
  }
  return filas;
}
