// Valores compartidos con el backend (dto/ClienteDTO.js)
export const RUBROS_PECUARIOS = [
  { valor: 'AVICULTURA', etiqueta: 'Avicultura (pollos de carne o postura)' },
  { valor: 'CUNICULTURA', etiqueta: 'Cunicultura (conejos)' },
  { valor: 'CRIANZA_FAMILIAR', etiqueta: 'Crianza familiar' },
  { valor: 'MIXTO', etiqueta: 'Mixto' },
  { valor: 'OTRO', etiqueta: 'Otro' },
];

export const etiquetaRubro = (valor) => RUBROS_PECUARIOS.find((r) => r.valor === valor)?.etiqueta ?? valor;

// Propuesta RN09: con RUC, solo ACTIVO y HABIDO pueden confirmar pedidos
export const rucHabilitado = (estado, condicion) => estado === 'ACTIVO' && condicion === 'HABIDO';
