import { fechaCorta } from './formato.js';

/**
 * Ayudantes puros de P16 /panel/metricas/ (RF14, HU015). Los gráficos son barras de CSS: sin librerías nuevas.
 */

// Porcentaje del ancho (o alto) de una barra respecto del máximo; un valor positivo nunca queda invisible.
export function anchoBarra(valor, maximo) {
  if (!Number.isFinite(valor) || !Number.isFinite(maximo) || maximo <= 0 || valor <= 0) return 0;
  const porcentaje = Math.min(100, (valor / maximo) * 100);
  return Math.max(2, Math.round(porcentaje * 10) / 10);
}

// HU015: parte del cupo ya reservada en un lote (0 a 100, entero).
export function porcentajeReservado({ reservado, cupoTotal } = {}) {
  if (!Number.isFinite(reservado) || !Number.isFinite(cupoTotal) || cupoTotal <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((reservado / cupoTotal) * 100)));
}

// Ruta del resumen sin parámetros vacíos: sin fechas, el backend usa del primer día del mes a hoy.
export function rutaMetricas({ desde, hasta } = {}) {
  const params = new URLSearchParams();
  if (desde) params.set('desde', desde);
  if (hasta) params.set('hasta', hasta);
  const consulta = params.toString();
  return `/metricas/resumen${consulta ? `?${consulta}` : ''}`;
}

function siguienteDia(fecha) {
  const dia = new Date(`${fecha}T00:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() + 1);
  return dia.toISOString().slice(0, 10);
}

// Serie diaria completa del periodo (los días sin ventas valen 0), para que el gráfico no salte días.
export function serieDiaria({ desde, hasta } = {}, porDia = []) {
  const valido = (fecha) => typeof fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fecha);
  if (!valido(desde) || !valido(hasta) || desde > hasta) return [];
  const mapa = new Map(porDia.map((dia) => [dia.fecha, dia]));
  const serie = [];
  for (let fecha = desde; fecha <= hasta && serie.length < 400; fecha = siguienteDia(fecha)) {
    const dia = mapa.get(fecha);
    serie.push({ fecha, pedidos: dia?.pedidos ?? 0, importe: dia?.importe ?? 0 });
  }
  return serie;
}

// Ticket promedio en soles (dos decimales) o null si no hubo ventas.
export function ticketPromedio({ pedidos, importe } = {}) {
  if (!Number.isFinite(pedidos) || pedidos <= 0 || !Number.isFinite(importe)) return null;
  return Math.round((importe / pedidos) * 100) / 100;
}

export const textoPeriodo = ({ desde, hasta } = {}) => `del ${fechaCorta(desde)} al ${fechaCorta(hasta)}`;

// Etiqueta corta de un día para el eje del gráfico (dd/mm).
export const diaCorto = (fecha) => fechaCorta(fecha).slice(0, 5);
