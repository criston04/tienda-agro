import { Router } from 'express';
import { validarFiltroProductos, validarIdProducto } from '../dto/ProductoDTO.js';

export function crearProductoController({ productoService, catalogoPorPagina }) {
  const router = Router();
  router.get('/', async (req, res) => {
    res.json({ ok: true, ...await productoService.listarProductos(validarFiltroProductos(req.query, catalogoPorPagina)) });
  });
  router.get('/:id', async (req, res) => {
    res.json({ ok: true, producto: await productoService.obtenerProducto(validarIdProducto(req.params.id)) });
  });
  return router;
}
