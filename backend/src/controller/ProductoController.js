import { Router } from 'express';
import {
  validarConsultaProducto, validarFicha, validarFiltroProductos, validarIdProducto, validarProducto,
} from '../dto/ProductoDTO.js';

/**
 * GET  /api/productos[?alcance=todos]       catálogo público; alcance=todos solo ADMIN
 * GET  /api/productos/:id[?alcance=todos]   detalle con ficha técnica
 * POST /api/productos                       alta con ficha (ADMIN, RF04, RF05)
 * PATCH /api/productos/:id                  edición o baja lógica (ADMIN)
 * PUT  /api/productos/:id/ficha             reemplaza la ficha técnica (ADMIN)
 */
export function crearProductoController({ productoService, catalogoPorPagina, auth }) {
  const router = Router();
  const admin = [auth.requerida, auth.requiereRol('ADMIN')];
  router.get('/', auth.siPideTodo, async (req, res) => {
    const filtro = validarFiltroProductos(req.query, catalogoPorPagina);
    res.json({ ok: true, ...await productoService.listarProductos(filtro, req.usuario) });
  });
  router.get('/:id', auth.siPideTodo, async (req, res) => {
    const id = validarIdProducto(req.params.id);
    res.json({ ok: true, producto: await productoService.obtenerProducto(id, validarConsultaProducto(req.query), req.usuario) });
  });
  router.post('/', ...admin, async (req, res) => {
    const producto = await productoService.crearProducto(validarProducto(req.body));
    res.status(201).json({ ok: true, producto });
  });
  router.patch('/:id', ...admin, async (req, res) => {
    const id = validarIdProducto(req.params.id);
    res.json({ ok: true, producto: await productoService.actualizarProducto(id, validarProducto(req.body, { parcial: true })) });
  });
  router.put('/:id/ficha', ...admin, async (req, res) => {
    const id = validarIdProducto(req.params.id);
    res.json({ ok: true, ...await productoService.reemplazarFicha(id, validarFicha(req.body)) });
  });
  return router;
}
