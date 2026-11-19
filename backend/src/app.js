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
  return { consultaService, clienteService, authService };
}

export function crearApp({ config, repos, fetchImpl, rondasBcrypt }) {
  const { consultaService, clienteService, authService } = crearServicios({ config, repos, fetchImpl, rondasBcrypt });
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

  app.use(rutaNoEncontrada);
  app.use(manejadorErrores);
  return app;
}
