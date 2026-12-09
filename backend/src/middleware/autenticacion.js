import { ErrorAplicacion } from './errores.js';

/**
 * Middlewares de autenticación JWT (RNF01) construidos sobre AuthService.verificarToken().
 *  - opcional:   si llega un token válido identifica al usuario; si no llega, sigue como anónimo.
 *  - requerida:  exige un token válido.
 *  - requiereRol(...roles): exige además uno de los roles indicados.
 */
export function crearAutenticacion(authService) {
  const extraerToken = (req) => {
    const cabecera = req.get('authorization');
    if (!cabecera) return null;
    const [esquema, token] = cabecera.split(' ');
    if (esquema !== 'Bearer' || !token) {
      throw new ErrorAplicacion(401, 'NO_AUTENTICADO', 'La sesión no es válida. Inicie sesión nuevamente.');
    }
    return token;
  };

  const opcional = async (req, res, next) => {
    const token = extraerToken(req);
    if (token) req.usuario = await authService.sesionVigente(token);
    next();
  };

  const requerida = async (req, res, next) => {
    const token = extraerToken(req);
    if (!token) throw new ErrorAplicacion(401, 'NO_AUTENTICADO', 'Debe iniciar sesión para continuar.');
    req.usuario = await authService.sesionVigente(token);
    next();
  };

  const requiereRol = (...roles) => (req, res, next) => {
    if (!req.usuario) throw new ErrorAplicacion(401, 'NO_AUTENTICADO', 'Debe iniciar sesión para continuar.');
    if (!roles.includes(req.usuario.rol)) {
      throw new ErrorAplicacion(403, 'SIN_PERMISO', 'Su usuario no tiene permiso para realizar esta acción.');
    }
    next();
  };

  // Listados públicos con alcance=todos (D8 del plan): la sesión solo se lee, y se exige, cuando se pide todo.
  const siPideTodo = (req, res, next) => (req.query.alcance === 'todos' ? requerida(req, res, next) : next());

  return { opcional, requerida, requiereRol, siPideTodo };
}
