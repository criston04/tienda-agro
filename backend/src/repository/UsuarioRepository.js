import { usuarioDesdeFila } from '../model/Usuario.js';

const COLUMNAS = 'id_usuario, nombre, email, password_hash, rol, activo, fecha_registro';

export function crearUsuarioRepository(ejecutor) {
  return {
    async buscarPorId(id) {
      const [filas] = await ejecutor.execute(`SELECT ${COLUMNAS} FROM usuario WHERE id_usuario = ?`, [id]);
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
  };
}
