/**
 * CORS restringido al origen del frontend y cabeceras de seguridad básicas.
 * Se implementa sin dependencias para que el comportamiento sea explícito y auditable.
 */
export function cors(origenPermitido) {
  return (req, res, next) => {
    if (req.get('origin') === origenPermitido) {
      res.set('Access-Control-Allow-Origin', origenPermitido);
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
      res.set('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  };
}

export function cabecerasSeguridad(req, res, next) {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'no-referrer');
  res.set('Cache-Control', 'no-store'); // las respuestas contienen datos personales
  next();
}
