import { Router } from 'express';
import { validarCambioLote, validarFiltroLotes, validarIdLote, validarNuevoLote } from '../dto/LoteDTO.js';

export function crearLoteAnimalController({ loteService, auth }) {
  const router = Router();
  router.get('/', auth.opcional, async (req, res) => {
    res.json({ ok: true, lotes: await loteService.listar(validarFiltroLotes(req.query), req.usuario) });
  });
  router.post('/', auth.requerida, auth.requiereRol('ADMIN'), async (req, res) => {
    const lote = await loteService.crear(validarNuevoLote(req.body), req.usuario.id);
    res.status(201).json({ ok: true, lote });
  });
  router.patch('/:id', auth.requerida, auth.requiereRol('ADMIN'), async (req, res) => {
    const lote = await loteService.actualizar(validarIdLote(req.params.id), validarCambioLote(req.body));
    res.json({ ok: true, lote });
  });
  return router;
}
