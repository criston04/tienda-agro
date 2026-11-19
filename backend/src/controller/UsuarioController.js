import { Router } from 'express';
import { validarCambioUsuario, validarFiltroUsuarios, validarIdUsuario, validarNuevoUsuario } from '../dto/UsuarioDTO.js';

export function crearUsuarioController({ usuarioService, auth }) {
  const router = Router();
  router.use(auth.requerida, auth.requiereRol('ADMIN'));
  router.get('/', async (req, res) => {
    res.json({ ok: true, ...await usuarioService.listar(validarFiltroUsuarios(req.query)) });
  });
  router.post('/', async (req, res) => {
    const usuario = await usuarioService.crear(validarNuevoUsuario(req.body));
    res.status(201).json({ ok: true, usuario });
  });
  router.patch('/:id', async (req, res) => {
    const usuario = await usuarioService.actualizar(validarIdUsuario(req.params.id), validarCambioUsuario(req.body), req.usuario.id);
    res.json({ ok: true, usuario });
  });
  return router;
}
