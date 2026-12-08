import { fechaCorta, idPositivo } from './formato.js';

/**
 * Ayudantes puros de las pantallas de seguimiento de pedidos (P12 /mis-pedidos/, P13 /panel/pedidos/).
 * La interfaz solo usa estas reglas para mostrar u ocultar acciones y avisar: quien decide es el
 * backend (403 SIN_PERMISO, 409 ESTADO_INVALIDO, 409 FUERA_DE_PLAZO…).
 */

// RN08: estados del pedido, en el orden de su ciclo de vida.
export const ESTADOS_PEDIDO = {
  PENDIENTE: 'Pendiente',
  CONFIRMADO: 'Confirmado',
  EN_DESPACHO: 'En despacho',
  ENTREGADO: 'Entregado',
  CANCELADO: 'Cancelado',
};

// RN04, RN05: valor propuesto (por confirmar con la tienda); el backend lo lee de HORAS_PLAZO_CAMBIOS.
export const HORAS_PLAZO_CAMBIOS = 48;

const ROLES_PERSONAL = ['VENDEDOR', 'ADMIN'];
const HORA_MS = 3_600_000;

export const etiquetaEstado = (estado) => ESTADOS_PEDIDO[estado] ?? estado ?? '—';

// Cadena de consulta de los filtros, sin parámetros vacíos; la página 1 no se envía.
export function consultaPedidos({ id, estado, desde, hasta, pagina } = {}) {
  const params = new URLSearchParams();
  if (id) params.set('id', String(id));
  if (estado) params.set('estado', estado);
  if (desde) params.set('desde', desde);
  if (hasta) params.set('hasta', hasta);
  if (Number.isInteger(pagina) && pagina > 1) params.set('pagina', String(pagina));
  const consulta = params.toString();
  return consulta ? `?${consulta}` : '';
}

// Lee la dirección de P12/P13: `id` (texto o null) e `idValido` (número o null) abren el detalle; el resto son filtros.
export function filtrosDesdeUrl(params) {
  const texto = (clave) => params.get(clave) ?? '';
  const id = params.get('id');
  const pagina = idPositivo(texto('pagina'));
  return {
    id,
    idValido: id === null ? null : idPositivo(id),
    filtros: { estado: texto('estado'), desde: texto('desde'), hasta: texto('hasta'), ...(pagina ? { pagina } : {}) },
  };
}

// GET /api/pedidos con los filtros de la bandeja (HU007).
export const rutaPedidos = (filtros = {}) => `/pedidos${consultaPedidos({ ...filtros, id: undefined })}`;

// Momento límite para cancelar o reprogramar una reserva: `horas` antes de las 00:00 de Lima del día de entrega.
export function limiteCambio(fechaEntrega, horas = HORAS_PLAZO_CAMBIOS) {
  const entrega = Date.parse(`${fechaEntrega}T00:00:00-05:00`);
  return Number.isNaN(entrega) ? null : new Date(entrega - horas * HORA_MS);
}

// «12/12/2026 a las 00:00», siempre en hora de Lima (la del plazo), sea cual sea la zona del equipo.
export function textoLimite(limite) {
  if (!(limite instanceof Date) || Number.isNaN(limite.getTime())) return '—';
  const partes = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(limite).map(({ type, value }) => [type, value]));
  return `${partes.day}/${partes.month}/${partes.year} a las ${partes.hour}:${partes.minute}`;
}

export function dentroDelPlazo(fechaEntrega, ahora, horas = HORAS_PLAZO_CAMBIOS) {
  const limite = limiteCambio(fechaEntrega, horas);
  return limite !== null && ahora.getTime() <= limite.getTime();
}

export const lineasConLote = (pedido) => (pedido?.lineas ?? []).filter((linea) => linea.idLoteAnimal != null);

// El plazo del pedido lo marca la entrega más próxima entre sus reservas.
export function limitePedido(pedido, horas = HORAS_PLAZO_CAMBIOS) {
  const limites = lineasConLote(pedido).map((linea) => limiteCambio(linea.fechaEntrega, horas)).filter(Boolean);
  return limites.length ? new Date(Math.min(...limites.map((limite) => limite.getTime()))) : null;
}

/**
 * Qué acciones ofrece la interfaz según el estado y el rol (HU007, HU008, HU009, RN08):
 * cancelar solo CLIENTE o ADMIN en PENDIENTE o CONFIRMADO; reprogramar en CONFIRMADO con alguna reserva;
 * despachar y entregar solo el personal. `fueraDePlazo` solo sirve para avisar.
 */
export function accionesDisponibles(pedido, rol, ahora = new Date(), horas = HORAS_PLAZO_CAMBIOS) {
  const estado = pedido?.estado;
  const personal = ROLES_PERSONAL.includes(rol);
  const reservas = lineasConLote(pedido);
  return {
    cancelar: (rol === 'CLIENTE' || rol === 'ADMIN') && (estado === 'PENDIENTE' || estado === 'CONFIRMADO'),
    reprogramar: estado === 'CONFIRMADO' && reservas.length > 0 && (personal || rol === 'CLIENTE'),
    despachar: personal && estado === 'CONFIRMADO',
    entregar: personal && estado === 'EN_DESPACHO',
    fueraDePlazo: estado === 'CONFIRMADO' && reservas.some((linea) => !dentroDelPlazo(linea.fechaEntrega, ahora, horas)),
  };
}

/**
 * Lotes a los que se puede trasladar una reserva (HU009): mismo producto, vigentes, con cupo para toda
 * la cantidad de la línea y que no estén ya en el pedido (el backend respondería LOTE_YA_EN_PEDIDO).
 */
// HU009: con soloHastaPrecioPactado (CLIENTE) se omiten los lotes más caros que el precio pactado,
// igual que el backend, que los rechaza con 409 PRECIO_DISTINTO; el personal sí puede elegirlos.
export function lotesDestino(lotes, linea, lineasPedido = [], { soloHastaPrecioPactado = false } = {}) {
  const usados = new Set([linea.idLoteAnimal, ...lineasPedido.map((otra) => otra.idLoteAnimal)]);
  const tope = soloHastaPrecioPactado && Number.isFinite(linea.precioUnitario) ? Math.round(linea.precioUnitario * 100) : null;
  return (lotes ?? [])
    .filter((lote) => lote.producto?.id === linea.idProducto && !usados.has(lote.id) &&
      lote.vigente !== false && lote.estado !== 'CERRADO' && lote.cupoDisponible >= linea.cantidad &&
      (tope === null || Math.round(lote.precioUnitario * 100) <= tope))
    .sort((a, b) => a.fechaEntrega.localeCompare(b.fechaEntrega) || a.id - b.id);
}

// HU008, RN04: qué se le confirma al usuario según lo que el pedido había reservado o retirado.
export function textoCancelacion(pedido) {
  const efectos = [];
  if (pedido.estado === 'CONFIRMADO') {
    if (lineasConLote(pedido).length) efectos.push('los cupos volvieron a sus lotes');
    if ((pedido.lineas ?? []).some((linea) => linea.idLoteAnimal == null)) efectos.push('el stock retirado volvió al almacén');
  }
  const detalle = efectos.join(' y ');
  return `Pedido ${pedido.codigo} cancelado.${detalle ? ` ${detalle[0].toUpperCase()}${detalle.slice(1)}.` : ''}`;
}

// Mensajes de `campos` que no se muestran junto a una línea del pedido, sin repetir el mensaje principal.
export function detallesError(error) {
  const vistos = new Set([error?.message]);
  const detalles = [];
  for (const [campo, mensaje] of Object.entries(error?.campos ?? {})) {
    if (/^lineas\.\d+/.test(campo) || !mensaje || vistos.has(mensaje)) continue;
    vistos.add(mensaje);
    detalles.push(mensaje);
  }
  return detalles;
}

// Texto de una fila del historial; `fechasLote` (id → AAAA-MM-DD) permite nombrar los lotes por su fecha.
export function describirEvento(evento, fechasLote = {}) {
  if (evento.evento === 'REPROGRAMACION') {
    const lote = (id) => (fechasLote[id] ? `lote del ${fechaCorta(fechasLote[id])}` : `lote #${id}`);
    return `Reprogramación: ${lote(evento.idLoteOrigen)} → ${lote(evento.idLoteDestino)}`;
  }
  if (!evento.estadoAnterior) return `Registrado como ${etiquetaEstado(evento.estadoNuevo).toLowerCase()}`;
  return `${etiquetaEstado(evento.estadoAnterior)} → ${etiquetaEstado(evento.estadoNuevo)}`;
}
