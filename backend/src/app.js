import express from 'express';
import { crearAutenticacion } from './middleware/autenticacion.js';
import { manejadorErrores, rutaNoEncontrada } from './middleware/errores.js';
import { cabecerasSeguridad, cors } from './middleware/seguridad.js';
import { crearConsultaDocumentoService } from './service/ConsultaDocumentoService.js';
import { crearClienteService } from './service/ClienteService.js';
import { crearAuthService } from './service/AuthService.js';
import { crearAuthController } from './controller/AuthController.js';
import { crearClienteController } from './controller/ClienteController.js';
import { crearConsultaDocumentoController } from './controller/ConsultaDocumentoController.js';
import { crearProductoService } from './service/ProductoService.js';
import { crearUsuarioService } from './service/UsuarioService.js';
import { crearLoteService } from './service/LoteService.js';
import { crearInventarioService } from './service/InventarioService.js';
import { crearPedidoService } from './service/PedidoService.js';
import { crearCategoriaController } from './controller/CategoriaController.js';
import { crearProductoController } from './controller/ProductoController.js';
import { crearUsuarioController } from './controller/UsuarioController.js';
import { crearLoteAnimalController } from './controller/LoteAnimalController.js';
import { crearPedidoController } from './controller/PedidoController.js';

/**
 * Ensambla las capas: controller -> service -> repository.
 * Recibe los repositorios desde fuera, de modo que las pruebas pueden usar repositorios
 * en memoria sin una base de datos real (sección 1.11 del informe).
 */
export function crearServicios({ config, repos, fetchImpl, rondasBcrypt }) {
  const consultaService = crearConsultaDocumentoService({
    ...config.jsonPe,
    repoConsultas: repos.consultas,
    fetchImpl,
  });
  const clienteService = crearClienteService({
    repos, consultaService, diasVigencia: config.diasVigenciaVerificacion,
  });
  const authService = crearAuthService({
    repos, clienteService, jwtSecreto: config.jwt.secreto, jwtExpiraEn: config.jwt.expiraEn, rondasBcrypt,
  });
  const { diasMinimosVencimiento } = config.negocio ?? {};
  const productoService = crearProductoService({ repos, diasMinimosVencimiento });
  const usuarioService = crearUsuarioService({ repos, rondasBcrypt });
  const loteService = crearLoteService({ repos });
  const inventarioService = crearInventarioService({ diasMinimosVencimiento });
  const pedidoService = crearPedidoService({ repos, inventarioService, diasMinimosVencimiento });
  return { consultaService, clienteService, authService, productoService, usuarioService, loteService,
    inventarioService, pedidoService };
}

export function crearApp({ config, repos, fetchImpl, rondasBcrypt }) {
  const { consultaService, clienteService, authService, productoService, usuarioService, loteService, pedidoService }
    = crearServicios({ config, repos, fetchImpl, rondasBcrypt });
  const { catalogoPorPagina, maxLineasPedido } = config.negocio ?? {};
  const auth = crearAutenticacion(authService);

  const app = express();
  app.disable('x-powered-by');
  app.use(cabecerasSeguridad);
  app.use(cors(config.origenFrontend));
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/salud', (req, res) => res.json({ ok: true }));
  app.use('/api/auth', crearAuthController({ authService, auth, limites: config.limites }));
  app.use('/api/consultas', crearConsultaDocumentoController({
    consultaService, auth, limites: config.limites, repoConsultas: repos.consultas,
  }));
  app.use('/api/clientes', crearClienteController({ clienteService, auth }));
  app.use('/api/categorias', crearCategoriaController({ productoService }));
  app.use('/api/productos', crearProductoController({ productoService, catalogoPorPagina }));
  app.use('/api/usuarios', crearUsuarioController({ usuarioService, auth }));
  app.use('/api/lotes', crearLoteAnimalController({ loteService, auth }));
  app.use('/api/pedidos', crearPedidoController({ pedidoService, auth, maxLineas: maxLineasPedido }));

  app.use(rutaNoEncontrada);
  app.use(manejadorErrores);
  return app;
}
