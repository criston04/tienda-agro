import { ErrorAplicacion } from '../middleware/errores.js';
import { validarRegistroCliente } from './ClienteDTO.js';

/**
 * DTO de inicio de sesión (RF02) y de autorregistro del cliente (RF01, HU01).
 */
const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizarEmail(valor, campos) {
  const email = typeof valor === 'string' ? valor.trim().toLowerCase() : '';
  if (!REGEX_EMAIL.test(email) || email.length > 120) {
    campos.email = 'Ingrese un correo electrónico válido.';
    return null;
  }
  return email;
}

export function validarLogin(cuerpo = {}) {
  const campos = {};
  const email = normalizarEmail(cuerpo.email, campos);
  if (typeof cuerpo.password !== 'string' || cuerpo.password === '') campos.password = 'Ingrese su contraseña.';
  if (Object.keys(campos).length > 0) {
    throw new ErrorAplicacion(400, 'ENTRADA', 'Revise los datos del formulario.', { campos });
  }
  return { email, password: cuerpo.password };
}

export function validarPassword(valor, campos) {
  const password = typeof valor === 'string' ? valor : '';
  // bcrypt solo considera los primeros 72 bytes
  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    campos.password = 'La contraseña debe tener entre 8 y 72 caracteres.';
  } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    campos.password = 'La contraseña debe combinar letras y números.';
  }
  return password;
}

export function validarRegistroCuenta(cuerpo = {}) {
  const campos = {};
  const email = normalizarEmail(cuerpo.email, campos);
  const password = validarPassword(cuerpo.password, campos);

  let cliente = null;
  try {
    cliente = validarRegistroCliente(cuerpo);
  } catch (err) {
    if (!err.campos) throw err;
    Object.assign(campos, err.campos);
  }

  if (Object.keys(campos).length > 0) {
    throw new ErrorAplicacion(400, 'ENTRADA', 'Revise los datos del formulario.', { campos });
  }
  return { email, password, cliente };
}
