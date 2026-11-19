import bcrypt from 'bcryptjs';
import { ErrorAplicacion } from '../middleware/errores.js';
import { usuarioAdministrable } from '../model/Usuario.js';
import { duplicadoDe } from '../repository/consultas.js';

export function crearUsuarioService({ repos, rondasBcrypt = 10 }) {
  const correoDuplicado = () => new ErrorAplicacion(409, 'DUPLICADO', 'Ya existe una cuenta con ese correo electrónico.');
  return {
    async listar({ pagina, porPagina, ...filtros }) {
      const { usuarios, total } = await repos.usuarios.listar({
        ...filtros, limite: porPagina, desplazamiento: (pagina - 1) * porPagina,
      });
      return { usuarios: usuarios.map(usuarioAdministrable), total, pagina, porPagina };
    },
    async crear({ password, ...entrada }) {
      if (await repos.usuarios.buscarPorEmail(entrada.email)) throw correoDuplicado();
      const passwordHash = await bcrypt.hash(password, rondasBcrypt);
      let id;
      try {
        id = await repos.usuarios.crear({ ...entrada, passwordHash });
      } catch (err) {
        if (duplicadoDe(err, 'uq_usuario_email')) throw correoDuplicado();
        throw err;
      }
      return usuarioAdministrable(await repos.usuarios.buscarPorId(id));
    },
    async actualizar(id, cambios, idActor) {
      return repos.transaccion(async (tx) => {
        const admins = await tx.usuarios.bloquearAdminsActivos();
        const usuario = await tx.usuarios.buscarPorId(id, { bloquear: true });
        if (!usuario) throw new ErrorAplicacion(404, 'NO_ENCONTRADO', 'No existe el usuario solicitado.');
        if (id === idActor && cambios.activo === false) {
          throw new ErrorAplicacion(409, 'AUTO_DESACTIVACION', 'No puede desactivar su propia cuenta.');
        }
        if (usuario.activo && usuario.rol === 'ADMIN' && admins.length === 1
          && (cambios.activo === false || cambios.rol === 'VENDEDOR')) {
          throw new ErrorAplicacion(409, 'ULTIMO_ADMIN', 'Debe quedar al menos un administrador activo.');
        }
        if (usuario.rol === 'CLIENTE' && cambios.rol !== undefined) {
          throw new ErrorAplicacion(409, 'ROL_NO_MODIFICABLE', 'El rol de una cuenta de cliente no se puede cambiar.');
        }
        await tx.usuarios.actualizar(id, cambios);
        return usuarioAdministrable(await tx.usuarios.buscarPorId(id));
      });
    },
  };
}
