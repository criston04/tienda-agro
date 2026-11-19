export function soles(valor) {
  return Number.isFinite(valor) ? `S/ ${valor.toFixed(2)}` : '—';
}

export function fechaCorta(valor) {
  const partes = typeof valor === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!partes) return '—';

  const [, anio, mes, dia] = partes;
  const bisiesto = anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);
  const diasPorMes = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const maximo = diasPorMes[Number(mes) - 1];
  if (!maximo || Number(dia) < 1 || Number(dia) > maximo || Number(anio) === 0) return '—';
  return `${dia}/${mes}/${anio}`;
}

export function fechaHora(valor) {
  if (typeof valor !== 'string' || !valor.trim()) return '—';
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? '—' : fecha.toLocaleString('es-PE');
}

export function idPositivo(valor) {
  const id = Number(valor);
  return /^\d+$/.test(valor) && Number.isSafeInteger(id) && id > 0 ? id : null;
}
