import { clienteDesdeFila } from '../model/Cliente.js';

const COLUMNAS = `id_cliente, id_usuario, tipo_documento, numero_documento, nombre_o_razon_social,
  estado_sunat, condicion_sunat, direccion, ubigeo, telefono, rubro_pecuario, origen_datos,
  fecha_registro, fecha_ultima_verif`;

/**
 * Acceso a la tabla cliente. "ejecutor" es el pool o una conexión dentro de una transacción.
 */
export function crearClienteRepository(ejecutor) {
  return {
    async buscarPorId(id, { bloquear = false } = {}) {
      const [filas] = await ejecutor.execute(
        `SELECT ${COLUMNAS} FROM cliente WHERE id_cliente = ? ${bloquear ? 'FOR SHARE' : ''}`, [id],
      );
      return clienteDesdeFila(filas[0]);
    },

    async buscarPorIdUsuario(idUsuario) {
      const [filas] = await ejecutor.execute(`SELECT ${COLUMNAS} FROM cliente WHERE id_usuario = ?`, [idUsuario]);
      return clienteDesdeFila(filas[0]);
    },

    async buscarPorDocumento(numeroDocumento) {
      const [filas] = await ejecutor.execute(`SELECT ${COLUMNAS} FROM cliente WHERE numero_documento = ?`, [numeroDocumento]);
      return clienteDesdeFila(filas[0]);
    },

    async listar({ buscar = null, limite = 20, desplazamiento = 0 } = {}) {
      const filtro = buscar ? 'WHERE numero_documento LIKE ? OR nombre_o_razon_social LIKE ?' : '';
      const patron = buscar ? `%${buscar.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
      const parametros = buscar ? [patron, patron] : [];
      // query() en lugar de execute(): MySQL 8 no acepta LIMIT ? como parámetro preparado.
      // limite y desplazamiento ya llegan como enteros validados.
      const [filas] = await ejecutor.query(
        `SELECT ${COLUMNAS} FROM cliente ${filtro} ORDER BY fecha_registro DESC LIMIT ? OFFSET ?`,
        [...parametros, limite, desplazamiento]
      );
      const [[{ total }]] = await ejecutor.query(`SELECT COUNT(*) AS total FROM cliente ${filtro}`, parametros);
      return { clientes: filas.map(clienteDesdeFila), total: Number(total) };
    },

    async crear(c) {
      const [resultado] = await ejecutor.execute(
        `INSERT INTO cliente (id_usuario, tipo_documento, numero_documento, nombre_o_razon_social,
           estado_sunat, condicion_sunat, direccion, ubigeo, telefono, rubro_pecuario, origen_datos, fecha_ultima_verif)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          c.idUsuario ?? null, c.tipoDocumento, c.numeroDocumento, c.nombreORazonSocial,
          c.estadoSunat ?? null, c.condicionSunat ?? null, c.direccion, c.ubigeo ?? null,
          c.telefono ?? null, c.rubroPecuario, c.origenDatos, c.fechaUltimaVerificacion ?? null,
        ]
      );
      return resultado.insertId;
    },

    async actualizarContacto(id, { direccion, telefono, rubroPecuario }) {
      await ejecutor.execute(
        `UPDATE cliente SET direccion = COALESCE(?, direccion), telefono = COALESCE(?, telefono),
           rubro_pecuario = COALESCE(?, rubro_pecuario) WHERE id_cliente = ?`,
        [direccion ?? null, telefono ?? null, rubroPecuario ?? null, id]
      );
    },

    async actualizarVerificacion(id, v) {
      await ejecutor.execute(
        `UPDATE cliente SET nombre_o_razon_social = ?, estado_sunat = ?, condicion_sunat = ?,
           ubigeo = COALESCE(?, ubigeo), origen_datos = 'API', fecha_ultima_verif = ? WHERE id_cliente = ?`,
        [v.nombreORazonSocial, v.estadoSunat ?? null, v.condicionSunat ?? null, v.ubigeo ?? null, v.fechaUltimaVerificacion, id]
      );
    },
  };
}
