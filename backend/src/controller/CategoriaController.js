import { Router } from 'express';
import { validarCategoria, validarFiltroCategorias, validarIdCategoria } from '../dto/ProductoDTO.js';

/**
 * GET   /api/categorias[?alcance=todos]   público; alcance=todos solo ADMIN (incluye inactivas)
 * POST  /api/categorias                   alta desde el panel (ADMIN, RNF05)
 * PATCH /api/categorias/:id               edición, activación o baja lógica (ADMIN)
 */
export function crearCategoriaController({ productoService, auth }) {
  const router = Router();
  const admin = [auth.requerida, auth.requiereRol('ADMIN')];
  router.get('/', auth.siPideTodo, async (req, res) => {
    res.json({ ok: true, categorias: await productoService.listarCategorias(validarFiltroCategorias(req.query), req.usuario) });
  });
  router.post('/', ...admin, async (req, res) => {
    const categoria = await productoService.crearCategoria(validarCategoria(req.body));
    res.status(201).json({ ok: true, categoria });
  });
  router.patch('/:id', ...admin, async (req, res) => {
    const id = validarIdCategoria(req.params.id);
    res.json({ ok: true, categoria: await productoService.actualizarCategoria(id, validarCategoria(req.body, { parcial: true })) });
  });
  return router;
}
