import { Router } from 'express';
import { validarAjuste, validarEntrada, validarFiltroExistencias, validarFiltroMovimientos } from '../dto/InventarioDTO.js';

/**
 * Inventario del personal (RF12, HU011; RN02, RN03).
 *
 * GET  /api/inventario/existencias   existencias con stock vendible
 * POST /api/inventario/entradas      ingreso de mercadería (ENTRADA del kárdex)
 * POST /api/inventario/ajustes       corrección con motivo (solo ADMIN)
 * GET  /api/inventario/movimientos   kárdex filtrable
 * GET  /api/inventario/alertas       por vencer y bajo stock mínimo
 */
export function crearInventarioController({ inventarioService, auth }) {
  const router = Router();
  router.use(auth.requerida, auth.requiereRol('VENDEDOR', 'ADMIN'));

  router.get('/existencias', async (req, res) => {
    res.json({ ok: true, existencias: await inventarioService.listarExistencias(validarFiltroExistencias(req.query)) });
  });
  router.post('/entradas', async (req, res) => {
    const resultado = await inventarioService.registrarEntrada(validarEntrada(req.body), req.usuario);
    res.status(201).json({ ok: true, ...resultado });
  });
  router.post('/ajustes', auth.requiereRol('ADMIN'), async (req, res) => {
    const resultado = await inventarioService.ajustar(validarAjuste(req.body), req.usuario);
    res.status(201).json({ ok: true, ...resultado });
  });
  router.get('/movimientos', async (req, res) => {
    res.json({ ok: true, ...await inventarioService.listarMovimientos(validarFiltroMovimientos(req.query)) });
  });
  router.get('/alertas', async (req, res) => {
    res.json({ ok: true, ...await inventarioService.alertas() });
  });
  return router;
}
