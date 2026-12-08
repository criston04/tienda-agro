import { usuarioDesdeFila } from '../model/Usuario.js';
import { patronLike } from './consultas.js';

const COLUMNAS = 'id_usuario, nombre, email, password_hash, rol, activo, fecha_registro';

export function crearUsuarioRepository(ejecutor) {
  return {
    async buscarPorId(id, { bloquear = false } = {}) {
      const [filas] = await ejecutor.execute(
        `SELECT ${COLUMNAS} FROM usuario WHERE id_usuario = ? ${bloquear ? 'FOR UPDATE' : ''}`, [id],
      );
      return usuarioDesdeFila(filas[0]);
    },

    async buscarPorEmail(email) {
      const [filas] = await ejecutor.execute(`SELECT ${COLUMNAS} FROM usuario WHERE email = ?`, [email]);
      return usuarioDesdeFila(filas[0]);
    },

    async crear({ nombre, email, passwordHash, rol }) {
      const [resultado] = await ejecutor.execute(
        'INSERT INTO usuario (nombre, email, password_hash, rol) VALUES (?, ?, ?, ?)',
        [nombre, email, passwordHash, rol]
      );
      return resultado.insertId;
    },

    async listar({ buscar, rol, activo, limite, desplazamiento }) {
      const condiciones = [];
      const valores = [];
      if (buscar) {
        condiciones.push("(nombre LIKE ? ESCAPE '!' OR email LIKE ? ESCAPE '!')");
        valores.push(patronLike(buscar), patronLike(buscar));
      }
      if (rol !== undefined) {
        condiciones.push('rol = ?');
        valores.push(rol);
      }
      if (activo !== undefined) {
        condiciones.push('activo = ?');
        valores.push(activo);
      }
      const filtro = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
      const columnasPublicas = 'id_usuario, nombre, email, rol, activo, fecha_registro';
      const [filas] = await ejecutor.query(
        `SELECT ${columnasPublicas} FROM usuario ${filtro}
          ORDER BY fecha_registro DESC, id_usuario DESC LIMIT ? OFFSET ?`,
        [...valores, limite, desplazamiento],
      );
      const [[{ total }]] = await ejecutor.execute(`SELECT COUNT(*) AS total FROM usuario ${filtro}`, valores);
      return { usuarios: filas.map(usuarioDesdeFila), total: Number(total) };
    },

    async actualizar(id, { rol, activo }) {
      await ejecutor.execute(
        'UPDATE usuario SET rol = COALESCE(?, rol), activo = COALESCE(?, activo) WHERE id_usuario = ?',
        [rol ?? null, activo ?? null, id],
      );
    },

    // Solo la usan los guiones de administración (scripts/cuentas-demo.js); la API no cambia claves.
    async cambiarPassword(id, passwordHash) {
      await ejecutor.execute('UPDATE usuario SET password_hash = ? WHERE id_usuario = ?', [passwordHash, id]);
    },

    async bloquearAdminsActivos() {
      const [filas] = await ejecutor.execute(
        "SELECT id_usuario FROM usuario WHERE rol = 'ADMIN' AND activo = 1 ORDER BY id_usuario FOR UPDATE",
      );
      return filas.map(({ id_usuario }) => id_usuario);
    },
  };
}
