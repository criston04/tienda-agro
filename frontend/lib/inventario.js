import { fechaCorta } from './formato.js';

/**
 * Ayudantes puros de P14 /panel/inventario/ (RF12, HU011; RN02, RN03). La interfaz solo avisa y arma
 * los cuerpos: quien decide es el backend (400 ENTRADA, 403 SIN_PERMISO, 409 SIN_STOCK, 409 PRODUCTO_NO_VALIDO).
 */

// Tipos del kárdex (movimiento_inventario.tipo), con el signo que suele llevar cada uno.
export const TIPOS_MOVIMIENTO = {
  ENTRADA: 'Entrada',
  SALIDA: 'Salida',
  AJUSTE: 'Ajuste',
  DEVOLUCION: 'Devolución',
};

// RN03: días mínimos de vigencia para vender (DIAS_MINIMOS_VENCIMIENTO); el servidor envía el valor real en /alertas.
export const DIAS_MINIMOS_VENCIMIENTO = 15;

export const etiquetaMovimiento = (tipo) => TIPOS_MOVIMIENTO[tipo] ?? tipo ?? '—';

// HU011: 'vencido' (ya pasó), 'por-vencer' (menos de los días mínimos), 'ok' o 'sin-vencimiento' (granos, balanceados).
export function nivelVencimiento(dias, diasMinimos = DIAS_MINIMOS_VENCIMIENTO) {
  if (dias === null || dias === undefined || !Number.isFinite(dias)) return 'sin-vencimiento';
  if (dias < 0) return 'vencido';
  if (dias < diasMinimos) return 'por-vencer';
  return 'ok';
}

export function textoVencimiento(dias) {
  if (dias === null || dias === undefined || !Number.isFinite(dias)) return 'Sin vencimiento';
  if (dias < -1) return `Venció hace ${-dias} días`;
  if (dias === -1) return 'Venció ayer';
  if (dias === 0) return 'Vence hoy';
  if (dias === 1) return 'Vence mañana';
  return `Vence en ${dias} días`;
}

export const ETIQUETAS_NIVEL = {
  vencido: 'Vencido',
  'por-vencer': 'Por vencer',
  ok: 'Vigente',
  'sin-vencimiento': 'Sin vencimiento',
};

// Texto entero → número; cualquier otra cosa se envía tal cual para que el backend la rechace con su mensaje.
function entero(texto) {
  const limpio = String(texto ?? '').trim();
  return /^[+-]?\d+$/.test(limpio) ? Number(limpio) : limpio;
}

const opcional = (texto) => {
  const limpio = String(texto ?? '').trim();
  return limpio ? limpio : undefined;
};

// POST /api/inventario/entradas: omite lo vacío (el backend pone SIN-LOTE y fecha nula por defecto).
export function cuerpoEntrada({ idProducto, loteFabricante, fechaVencimiento, cantidad, motivo } = {}) {
  const cuerpo = { idProducto: entero(idProducto), cantidad: entero(cantidad) };
  const lote = opcional(loteFabricante);
  if (lote) cuerpo.loteFabricante = lote.toUpperCase();
  const fecha = opcional(fechaVencimiento);
  if (fecha) cuerpo.fechaVencimiento = fecha;
  const texto = opcional(motivo);
  if (texto) cuerpo.motivo = texto;
  return cuerpo;
}

// POST /api/inventario/ajustes (solo ADMIN): el motivo es obligatorio (5 a 255 caracteres, lo valida el backend).
export function cuerpoAjuste({ idExistencia, cantidad, motivo } = {}) {
  return { idExistencia: entero(idExistencia), cantidad: entero(cantidad), motivo: String(motivo ?? '').trim() };
}

// RN02: saldo que dejaría el ajuste; null si la cantidad aún no es un entero. Solo sirve para avisar.
export function saldoTrasAjuste(existencia, cantidad) {
  const valor = entero(cantidad);
  if (!existencia || typeof valor !== 'number') return null;
  return existencia.cantidad + valor;
}

// RN03: los productos con vencimiento exigen la fecha en cada entrada.
export const requiereVencimiento = (producto) => producto?.categoria?.tipoControl === 'STOCK_CON_VENCIMIENTO';

// Solo los productos que se controlan por stock reciben entradas (los animales van por lotes y cupos).
export function productosDeStock(productos) {
  return (productos ?? [])
    .filter((producto) => producto?.categoria?.tipoControl && producto.categoria.tipoControl !== 'LOTE_ANIMAL')
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

// Ruta del kárdex con filtros, sin parámetros vacíos; la página 1 no se envía.
export function rutaMovimientos({ producto, existencia, tipo, desde, hasta, pagina } = {}) {
  const params = new URLSearchParams();
  if (producto) params.set('producto', String(producto));
  if (existencia) params.set('existencia', String(existencia));
  if (tipo) params.set('tipo', tipo);
  if (desde) params.set('desde', desde);
  if (hasta) params.set('hasta', hasta);
  if (Number.isInteger(pagina) && pagina > 1) params.set('pagina', String(pagina));
  const consulta = params.toString();
  return `/inventario/movimientos${consulta ? `?${consulta}` : ''}`;
}

export function rutaExistencias({ producto, conSinSaldo } = {}) {
  const params = new URLSearchParams();
  if (producto) params.set('producto', String(producto));
  if (conSinSaldo) params.set('soloConSaldo', 'false');
  const consulta = params.toString();
  return `/inventario/existencias${consulta ? `?${consulta}` : ''}`;
}

// Cantidad con signo, como se lee en un kárdex: +10, -2.
export const cantidadConSigno = (cantidad) => (cantidad > 0 ? `+${cantidad}` : String(cantidad));

// Nombre corto de una existencia para formularios y avisos.
export function describirExistencia(existencia) {
  if (!existencia) return '—';
  const vencimiento = existencia.fechaVencimiento ? `, vence ${fechaCorta(existencia.fechaVencimiento)}` : '';
  return `lote ${existencia.loteFabricante}${vencimiento}`;
}
