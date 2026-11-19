import { ErrorAplicacion } from '../middleware/errores.js';

/**
 * Validación local de documentos de identidad, ANTES de consumir la API externa
 * (OWASP API4: no gastar cuota ni tiempo con entradas inválidas).
 * No se repite el valor recibido en los mensajes: puede ser un dato personal.
 */
export const TIPOS_DOCUMENTO = ['RUC', 'DNI'];

const PESOS_RUC = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

// Algoritmo módulo 11 de uso extendido para el dígito verificador del RUC.
export function digitoVerificadorRucValido(ruc) {
  const suma = PESOS_RUC.reduce((acum, peso, i) => acum + peso * Number(ruc[i]), 0);
  const resto = 11 - (suma % 11);
  const esperado = resto === 10 ? 0 : resto === 11 ? 1 : resto;
  return esperado === Number(ruc[10]);
}

const errorEntrada = (mensaje) => new ErrorAplicacion(400, 'ENTRADA', mensaje);

function comoTexto(entrada, nombre) {
  if (entrada === undefined || entrada === null || String(entrada).trim() === '') {
    throw errorEntrada(`Debe indicar el número de ${nombre}.`);
  }
  return String(entrada).trim();
}

export function validarRuc(entrada) {
  const ruc = comoTexto(entrada, 'RUC');
  if (!/^\d{11}$/.test(ruc)) {
    throw errorEntrada(`El RUC debe tener exactamente 11 dígitos numéricos (se recibieron ${ruc.length} caracteres).`);
  }
  if (!/^(10|15|16|17|20)/.test(ruc)) {
    throw errorEntrada('El RUC debe iniciar con 10, 15, 16, 17 o 20.');
  }
  if (!digitoVerificadorRucValido(ruc)) {
    throw errorEntrada('El número de RUC no es válido: revise el último dígito.');
  }
  return ruc;
}

export function validarDni(entrada) {
  const dni = comoTexto(entrada, 'DNI');
  if (!/^\d{8}$/.test(dni)) {
    throw errorEntrada(`El DNI debe tener exactamente 8 dígitos numéricos (se recibieron ${dni.length} caracteres).`);
  }
  return dni;
}

export function validarDocumento(tipo, numero) {
  if (tipo === 'RUC') return validarRuc(numero);
  if (tipo === 'DNI') return validarDni(numero);
  throw errorEntrada('El tipo de documento debe ser RUC o DNI.');
}
