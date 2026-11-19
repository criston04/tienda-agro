import { Router } from 'express';
import { validarLogin, validarRegistroCuenta } from '../dto/AuthDTO.js';
import { limitePorMinuto } from '../middleware/limite.js';

/**
 * POST /api/auth/registro   autorregistro del cliente criador (RF01, HU01)
 * POST /api/auth/login      inicio de sesión de cualquier rol (RF02, HU02)
 * GET  /api/auth/yo         datos del usuario de la sesión actual
 */
export function crearAuthController({ authService, auth, limites }) {
  const router = Router();
  const limiteLogin = limitePorMinuto({ maximo: limites.loginPorMinuto });
  const limiteRegistro = limitePorMinuto({ maximo: 5 });

  router.post('/registro', limiteRegistro, async (req, res) => {
    const resultado = await authService.registrarCliente(validarRegistroCuenta(req.body));
    res.status(201).json({ ok: true, ...resultado });
  });

  router.post('/login', limiteLogin, async (req, res) => {
    const resultado = await authService.login(validarLogin(req.body));
    res.json({ ok: true, ...resultado });
  });

  router.get('/yo', auth.requerida, async (req, res) => {
    res.json({ ok: true, usuario: await authService.perfil(req.usuario.id) });
  });

  return router;
}
