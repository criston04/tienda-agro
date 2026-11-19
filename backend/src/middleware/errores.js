/**
 * Error de la aplicación: lleva el código HTTP que verá el navegador, un TIPO estable
 * que el frontend puede interpretar y un mensaje pensado para el usuario final (RNF04).
 * El detalle técnico (mensajeTecnico) se guarda en la bitácora; nunca se envía al navegador.
 */
export class ErrorAplicacion extends Error {
  constructor(status, tipo, mensaje, extra = {}) {
    super(mensaje);
    this.name = 'ErrorAplicacion';
    this.status = status;
    this.tipo = tipo;
    Object.assign(this, extra); // mensajeTecnico, codigoHttp, permiteRegistroManual, campos
  }
}

export function rutaNoEncontrada(req, res) {
  res.status(404).json({ ok: false, tipo: 'NO_ENCONTRADO', mensaje: `No existe la ruta ${req.method} ${req.path}.` });
}

// Express reconoce un manejador de errores por sus cuatro parámetros.
// eslint-disable-next-line no-unused-vars
export function manejadorErrores(err, req, res, next) {
  if (err instanceof ErrorAplicacion) {
    const cuerpo = { ok: false, tipo: err.tipo, mensaje: err.message };
    if (err.permiteRegistroManual !== undefined) cuerpo.permiteRegistroManual = err.permiteRegistroManual;
    if (err.campos) cuerpo.campos = err.campos;
    return res.status(err.status).json(cuerpo);
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ ok: false, tipo: 'ENTRADA', mensaje: 'El cuerpo de la petición debe ser JSON válido.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ ok: false, tipo: 'ENTRADA', mensaje: 'La petición es demasiado grande.' });
  }
  console.error('[error inesperado]', err);
  res.status(500).json({ ok: false, tipo: 'INESPERADO', mensaje: 'Ocurrió un error inesperado en el servidor.' });
}
