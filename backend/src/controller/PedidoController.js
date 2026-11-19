import { Router } from 'express';
import { validarIdPedido, validarLineas, validarNuevoPedido } from '../dto/PedidoDTO.js';

export function crearPedidoController({ pedidoService, auth, maxLineas }) {
  const router = Router();
  router.use(auth.requerida);
  router.post('/', async (req, res) => {
    const entrada = validarNuevoPedido(req.body, { maxLineas, rol: req.usuario.rol });
    const pedido = await pedidoService.crear(entrada, req.usuario);
    res.status(201).json({ ok: true, pedido });
  });
  router.get('/:id', async (req, res) => {
    res.json({ ok: true, pedido: await pedidoService.obtener(validarIdPedido(req.params.id), req.usuario) });
  });
  router.put('/:id/lineas', async (req, res) => {
    const id = validarIdPedido(req.params.id);
    const { lineas } = validarLineas(req.body, { maxLineas });
    res.json({ ok: true, pedido: await pedidoService.reemplazarLineas(id, lineas, req.usuario) });
  });
  router.post('/:id/confirmar', async (req, res) => {
    res.json({ ok: true, pedido: await pedidoService.confirmar(validarIdPedido(req.params.id), req.usuario) });
  });
  return router;
}
