import { ROLES } from '../model/Usuario.js';
import { normalizarEmail, validarPassword } from './AuthDTO.js';
import { exigirCamposValidos, paginacion, validarId } from './validacion.js';

const ROL_PERSONAL = 'Seleccione VENDEDOR o ADMIN.';
const BOOLEANO = 'Indique true o false.';
const esPersonal = (rol) => rol === 'VENDEDOR' || rol === 'ADMIN';

export function validarNuevoUsuario(cuerpo) {
  const { nombre: nombreOriginal, email: correo, password: clave, rol } = cuerpo ?? {};
  const campos = {};
  const nombre = typeof nombreOriginal === 'string' ? nombreOriginal.trim() : '';
  if (nombre.length < 3 || nombre.length > 200) campos.nombre = 'El nombre debe tener entre 3 y 200 caracteres.';
  const email = normalizarEmail(correo, campos);
  const password = validarPassword(clave, campos);
  if (!esPersonal(rol)) campos.rol = ROL_PERSONAL;
  exigirCamposValidos(campos);
  return { nombre, email, password, rol };
}

export function validarCambioUsuario(cuerpo) {
  const { rol, activo } = cuerpo ?? {};
  const campos = {};
  if (rol !== undefined && !esPersonal(rol)) campos.rol = ROL_PERSONAL;
  if (activo !== undefined && typeof activo !== 'boolean') campos.activo = BOOLEANO;
  if (rol === undefined && activo === undefined) campos.general = 'Indique el rol o el estado de la cuenta.';
  exigirCamposValidos(campos);
  return { rol, activo };
}

export function validarFiltroUsuarios(consulta = {}) {
  const { rol, activo } = consulta;
  const campos = {};
  if (rol !== undefined && !ROLES.includes(rol)) campos.rol = 'Rol no válido.';
  if (activo !== undefined && activo !== 'true' && activo !== 'false') campos.activo = BOOLEANO;
  exigirCamposValidos(campos);
  return { ...paginacion(consulta, 20, 100), rol, activo: activo === undefined ? undefined : activo === 'true' };
}

export const validarIdUsuario = (id) => validarId(id, 'usuario');
