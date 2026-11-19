import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { ErrorAplicacion } from '../middleware/errores.js';
import { ROLES, usuarioPublico } from '../model/Usuario.js';

/**
 * AuthService: inicio de sesión (RF02) y autorregistro del cliente (RF01, HU01).
 * Contraseñas con bcrypt y sesiones con JWT firmados con HS256 (RNF01).
 */
export function crearAuthService({ repos, clienteService, jwtSecreto, jwtExpiraEn = '8h', rondasBcrypt = 10 }) {
  if (!jwtSecreto) throw new Error('AuthService requiere un secreto JWT.');

  // Hash de referencia: se compara aunque el correo no exista, para que el tiempo de
  // respuesta no revele qué correos están registrados.
  const hashFicticio = bcrypt.hashSync('usuario-inexistente', rondasBcrypt);
  const credencialesInvalidas = () => new ErrorAplicacion(401, 'CREDENCIALES', 'Correo o contraseña incorrectos.');

  const firmar = (usuario) =>
    jwt.sign({ rol: usuario.rol, nombre: usuario.nombre }, jwtSecreto, {
      subject: String(usuario.id),
      expiresIn: jwtExpiraEn,
      algorithm: 'HS256',
    });

  async function login({ email, password }) {
    const usuario = await repos.usuarios.buscarPorEmail(email);
    const coincide = await bcrypt.compare(password, usuario?.passwordHash ?? hashFicticio);
    if (!usuario || !coincide) throw credencialesInvalidas();
    if (!usuario.activo) throw new ErrorAplicacion(403, 'CUENTA_INACTIVA', 'Su cuenta está desactivada. Comuníquese con la tienda.');
    return { token: firmar(usuario), usuario: usuarioPublico(usuario) };
  }

  async function registrarCliente({ email, password, cliente }) {
    const passwordHash = await bcrypt.hash(password, rondasBcrypt);
    const creado = await clienteService.registrar(cliente, { cuenta: { email, passwordHash } });
    const usuario = await repos.usuarios.buscarPorId(creado.idUsuario);
    return { token: firmar(usuario), usuario: usuarioPublico(usuario), cliente: creado };
  }

  function verificarToken(token) {
    try {
      const datos = jwt.verify(token, jwtSecreto, { algorithms: ['HS256'] });
      const id = Number(datos.sub);
      if (!Number.isInteger(id) || !ROLES.includes(datos.rol)) throw new Error('contenido inválido');
      return { id, rol: datos.rol, nombre: datos.nombre };
    } catch {
      throw new ErrorAplicacion(401, 'NO_AUTENTICADO', 'La sesión expiró o no es válida. Inicie sesión nuevamente.');
    }
  }

  async function perfil(id) {
    const usuario = await repos.usuarios.buscarPorId(id);
    if (!usuario || !usuario.activo) throw new ErrorAplicacion(401, 'NO_AUTENTICADO', 'La sesión ya no es válida.');
    return usuarioPublico(usuario);
  }

  async function sesionVigente(token) {
    const identidad = verificarToken(token);
    const usuario = await repos.usuarios.buscarPorId(identidad.id);
    if (!usuario || !usuario.activo) {
      throw new ErrorAplicacion(401, 'NO_AUTENTICADO', 'La sesión ya no es válida. Inicie sesión nuevamente.');
    }
    return usuarioPublico(usuario);
  }

  return { login, registrarCliente, verificarToken, sesionVigente, perfil, hashearPassword: (p) => bcrypt.hash(p, rondasBcrypt) };
}
