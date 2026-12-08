import { Router } from 'express';
import {
  validarCancelacion, validarFiltroPedidos, validarIdPedido, validarLineas, validarNuevoPedido, validarObservacion,
  validarReprogramacion,
} from '../dto/PedidoDTO.js';

export function crearPedidoController({ pedidoService, auth, maxLineas }) {
  const router = Router();
  const personal = auth.requiereRol('VENDEDOR', 'ADMIN');
  router.use(auth.requerida);
  // RF08, HU007: va antes de /:id.
  router.get('/', async (req, res) => {
    res.json({ ok: true, ...await pedidoService.listar(validarFiltroPedidos(req.query), req.usuario) });
  });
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
  // RF09, HU008: el VENDEDOR no cancela (403).
  router.post('/:id/cancelar', auth.requiereRol('CLIENTE', 'ADMIN'), async (req, res) => {
    const id = validarIdPedido(req.params.id);
    res.json({ ok: true, pedido: await pedidoService.cancelar(id, validarCancelacion(req.body), req.usuario) });
  });
  // RF10, HU009.
  router.post('/:id/reprogramar', async (req, res) => {
    const id = validarIdPedido(req.params.id);
    res.json({ ok: true, pedido: await pedidoService.reprogramar(id, validarReprogramacion(req.body), req.usuario) });
  });
  // RN08: despacho y entrega, solo el personal.
  router.post('/:id/despachar', personal, async (req, res) => {
    const id = validarIdPedido(req.params.id);
    res.json({ ok: true, pedido: await pedidoService.despachar(id, validarObservacion(req.body), req.usuario) });
  });
  router.post('/:id/entregar', personal, async (req, res) => {
    const id = validarIdPedido(req.params.id);
    res.json({ ok: true, pedido: await pedidoService.entregar(id, validarObservacion(req.body), req.usuario) });
  });
  return router;
}
