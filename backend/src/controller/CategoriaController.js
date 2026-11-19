import { Router } from 'express';

export function crearCategoriaController({ productoService }) {
  const router = Router();
  router.get('/', async (req, res) => {
    res.json({ ok: true, categorias: await productoService.listarCategorias() });
  });
  return router;
}
