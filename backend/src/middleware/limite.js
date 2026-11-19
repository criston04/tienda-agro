import { ErrorAplicacion } from './errores.js';

/**
 * Límite de solicitudes por ventana deslizante de un minuto, en memoria.
 * Protege la cuota contratada de json.pe y frena el abuso del autorregistro (HU01)
 * y los intentos de adivinar contraseñas (RNF01).
 *
 * maximo: número fijo o función (req) => número, para dar más cupo al personal autenticado.
 * clave:  función (req) => texto que identifica a quien consume (usuario o IP).
 *
 * Nota: al vivir en memoria, el contador se reinicia con el proceso y no se comparte
 * entre varias instancias. Con réplicas debe moverse a Redis o a MySQL.
 */
export function limitePorMinuto({ maximo, clave = (req) => `ip:${req.ip}`, ventanaMs = 60_000, reloj = Date.now }) {
  const registros = new Map();

  return (req, res, next) => {
    const ahora = reloj();
    const llave = clave(req);
    const limite = typeof maximo === 'function' ? maximo(req) : maximo;
    const recientes = (registros.get(llave) || []).filter((t) => t > ahora - ventanaMs);

    if (recientes.length >= limite) {
      const esperaSeg = Math.max(1, Math.ceil((recientes[0] + ventanaMs - ahora) / 1000));
      res.set('Retry-After', String(esperaSeg));
      registros.set(llave, recientes);
      throw new ErrorAplicacion(429, 'LIMITE', `Demasiadas solicitudes. Espere ${esperaSeg} segundos e intente de nuevo.`);
    }

    recientes.push(ahora);
    registros.set(llave, recientes);

    // Limpieza ocasional para que el mapa no crezca sin control
    if (registros.size > 5000) {
      for (const [k, marcas] of registros) {
        if (marcas.every((t) => t <= ahora - ventanaMs)) registros.delete(k);
      }
    }
    next();
  };
}
