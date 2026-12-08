import { crearClienteRepository } from './ClienteRepository.js';
import { crearUsuarioRepository } from './UsuarioRepository.js';
import { crearConsultaApiRepository } from './ConsultaApiRepository.js';
import { crearCategoriaRepository } from './CategoriaRepository.js';
import { crearProductoRepository } from './ProductoRepository.js';
import { crearLoteAnimalRepository } from './LoteAnimalRepository.js';
import { crearPedidoRepository } from './PedidoRepository.js';
import { crearExistenciaRepository } from './ExistenciaRepository.js';
import { crearMetricaRepository } from './MetricaRepository.js';
import { ErrorAplicacion } from '../middleware/errores.js';

/**
 * Agrupa los repositorios y ofrece transacciones ACID (RNF08): dentro de transaccion(trabajo)
 * todos los repositorios comparten la misma conexión, y cualquier error revierte los cambios.
 */
export function crearRepositorios(pool) {
  const construir = (ejecutor) => ({
    clientes: crearClienteRepository(ejecutor),
    usuarios: crearUsuarioRepository(ejecutor),
    consultas: crearConsultaApiRepository(ejecutor),
    categorias: crearCategoriaRepository(ejecutor),
    productos: crearProductoRepository(ejecutor),
    lotes: crearLoteAnimalRepository(ejecutor),
    pedidos: crearPedidoRepository(ejecutor),
    existencias: crearExistenciaRepository(ejecutor),
    metricas: crearMetricaRepository(ejecutor),
  });

  // Una vez una transacción revertida por interbloqueo (1213), MySQL ya deshizo todo su trabajo y es
  // seguro repetirla: el trabajo solo usa la base de datos. Se reintenta hasta REINTENTOS_INTERBLOQUEO veces.
  const REINTENTOS_INTERBLOQUEO = 2;

  async function intentar(trabajo) {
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
  }

  return {
    ...construir(pool),
    async transaccion(trabajo) {
      try {
        for (let intento = 0; ; intento++) {
          try {
            return await intentar(trabajo);
          } catch (err) {
            if (err.errno !== 1213 || intento >= REINTENTOS_INTERBLOQUEO) throw err;
          }
        }
      } catch (err) {
        if (err.errno === 1213 || err.errno === 1205) {
          throw new ErrorAplicacion(409, 'CONFLICTO_CONCURRENCIA', 'Hubo muchas solicitudes a la vez. Intente de nuevo.');
        }
        if (err.errno === 3819 || err.errno === 1264) {
          throw new ErrorAplicacion(409, 'CONFLICTO_INTEGRIDAD',
            'La operación no se pudo completar porque dejaría datos inconsistentes. Actualice la página e intente de nuevo.');
        }
        throw err;
      }
    },
  };
}
