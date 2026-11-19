/**
 * Bitácora de consultas a json.pe (auditoría y medición del servicio, RF14 / RNF02).
 * Nunca guarda el token ni el cuerpo completo de la respuesta.
 */
export function crearConsultaApiRepository(ejecutor) {
  return {
    async registrar({ idUsuario, endpoint, documento, codigoHttp, exito, tipoError, mensaje, duracionMs }) {
      await ejecutor.execute(
        `INSERT INTO consulta_api (id_usuario, endpoint, documento_consultado, codigo_http, exito, tipo_error, mensaje, duracion_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [idUsuario ?? null, endpoint, documento, codigoHttp ?? null, exito ? 1 : 0, tipoError, mensaje ?? null, duracionMs ?? null]
      );
    },

    async listarRecientes(limite = 50) {
      const [filas] = await ejecutor.query(
        `SELECT id_consulta, id_usuario, endpoint, documento_consultado, fecha_hora, codigo_http,
                exito, tipo_error, mensaje, duracion_ms
           FROM consulta_api ORDER BY id_consulta DESC LIMIT ?`,
        [limite]
      );
      return filas.map((f) => ({
        id: f.id_consulta,
        idUsuario: f.id_usuario,
        endpoint: f.endpoint,
        documento: f.documento_consultado,
        fechaHora: f.fecha_hora,
        codigoHttp: f.codigo_http,
        exito: Boolean(f.exito),
        tipoError: f.tipo_error,
        mensaje: f.mensaje,
        duracionMs: f.duracion_ms,
      }));
    },

    // Resumen de las últimas 24 horas para vigilar el cumplimiento de RNF02
    async resumen() {
      const [[fila]] = await ejecutor.query(
        `SELECT COUNT(*) AS total, COALESCE(SUM(exito), 0) AS exitosas,
                ROUND(AVG(CASE WHEN exito = 1 THEN duracion_ms END)) AS promedio_ms,
                MAX(duracion_ms) AS maximo_ms
           FROM consulta_api WHERE fecha_hora >= NOW() - INTERVAL 1 DAY`
      );
      return {
        total: Number(fila.total),
        exitosas: Number(fila.exitosas),
        promedioMs: fila.promedio_ms === null ? null : Number(fila.promedio_ms),
        maximoMs: fila.maximo_ms === null ? null : Number(fila.maximo_ms),
      };
    },
  };
}
