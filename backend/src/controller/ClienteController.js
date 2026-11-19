import { Router } from 'express';
import { validarActualizacionCliente, validarIdCliente, validarRegistroCliente } from '../dto/ClienteDTO.js';

/**
 * Gestión de clientes por el personal de la tienda (RF01 en mostrador, RF03).
 *
 * GET   /api/clientes?buscar=&pagina=     listado y búsqueda
 * GET   /api/clientes/:id                  detalle
 * POST  /api/clientes                      registro en mostrador (sin cuenta de acceso)
 * PATCH /api/clientes/:id                  actualizar dirección, teléfono o rubro
 * POST  /api/clientes/:id/reverificar      volver a consultar SUNAT/RENIEC
 */
export function crearClienteController({ clienteService, auth }) {
  const router = Router();
  router.use(auth.requerida, auth.requiereRol('VENDEDOR', 'ADMIN'));

  router.get('/', async (req, res) => {
    const resultado = await clienteService.listar({
      buscar: req.query.buscar, pagina: req.query.pagina, porPagina: req.query.porPagina,
    });
    res.json({ ok: true, ...resultado });
  });

  router.get('/:id', async (req, res) => {
    const cliente = await clienteService.obtener(validarIdCliente(req.params.id));
    res.json({ ok: true, cliente });
  });

  router.post('/', async (req, res) => {
    const entrada = validarRegistroCliente(req.body);
    const cliente = await clienteService.registrar(entrada, { idUsuarioActor: req.usuario.id });
    res.status(201).json({ ok: true, cliente });
  });

  router.patch('/:id', async (req, res) => {
    const id = validarIdCliente(req.params.id);
    const cliente = await clienteService.actualizarContacto(id, validarActualizacionCliente(req.body));
    res.json({ ok: true, cliente });
  });

  router.post('/:id/reverificar', async (req, res) => {
    const cliente = await clienteService.reverificar(validarIdCliente(req.params.id), req.usuario.id);
    res.json({ ok: true, cliente });
  });

  return router;
}
