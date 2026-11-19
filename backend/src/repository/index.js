import { crearClienteRepository } from './ClienteRepository.js';
import { crearUsuarioRepository } from './UsuarioRepository.js';
import { crearConsultaApiRepository } from './ConsultaApiRepository.js';

/**
 * Agrupa los repositorios y ofrece transacciones ACID (RNF08): dentro de transaccion(trabajo)
 * todos los repositorios comparten la misma conexión, y cualquier error revierte los cambios.
 */
export function crearRepositorios(pool) {
  const construir = (ejecutor) => ({
    clientes: crearClienteRepository(ejecutor),
    usuarios: crearUsuarioRepository(ejecutor),
    consultas: crearConsultaApiRepository(ejecutor),
  });

  return {
    ...construir(pool),
    async transaccion(trabajo) {
      const conexion = await pool.getConnection();
      try {
        await conexion.beginTransaction();
        const resultado = await trabajo(construir(conexion));
        await conexion.commit();
        return resultado;
      } catch (err) {
        await conexion.rollback();
        throw err;
      } finally {
        conexion.release();
      }
    },
  };
}
