import { Router } from 'express';
import { limitePorMinuto } from '../middleware/limite.js';

/**
 * POST /api/consultas/ruc   { "ruc": "20552103816" }
 * POST /api/consultas/dni   { "dni": "12345678" }
 * GET  /api/consultas/bitacora          (solo ADMIN)
 *
 * Es la única puerta hacia json.pe: el navegador nunca conoce el token.
 * Se permite sin sesión para el autorregistro (HU01), con un límite por IP más estricto.
 */

// "PEREZ QUISPE, JUAN CARLOS" -> "P**** Q*****, J*** C*****"
export function enmascararNombre(nombre) {
  return nombre.replace(/\p{L}+/gu, (palabra) => palabra[0] + '*'.repeat(palabra.length - 1));
}

export function crearConsultaDocumentoController({ consultaService, auth, limites, repoConsultas }) {
  const router = Router();

  const limite = limitePorMinuto({
    maximo: (req) => (req.usuario ? limites.consultasPersonalPorMinuto : limites.consultasAnonimasPorMinuto),
    clave: (req) => (req.usuario ? `u:${req.usuario.id}` : `ip:${req.ip}`),
  });

  for (const tipo of ['RUC', 'DNI']) {
    const campo = tipo.toLowerCase();
    router.post(`/${campo}`, auth.opcional, limite, async (req, res) => {
      const resultado = await consultaService.consultar(tipo, req.body?.[campo], { idUsuario: req.usuario?.id ?? null });

      // Un visitante anónimo no debe poder convertir el endpoint en un buscador de nombres por DNI
      // (Ley N.° 29733). Ve el nombre enmascarado para confirmar que es el suyo; el registro usa
      // el dato completo que el servidor ya tiene en caché.
      const datos = tipo === 'DNI' && !req.usuario
        ? { ...resultado.datos, nombreORazonSocial: enmascararNombre(resultado.datos.nombreORazonSocial) }
        : resultado.datos;

      res.json({
        ok: true,
        tipoDocumento: resultado.tipoDocumento,
        datos,
        verificadoEn: resultado.verificadoEn,
        duracionMs: resultado.duracionMs,
      });
    });
  }

  router.get('/bitacora', auth.requerida, auth.requiereRol('ADMIN'), async (req, res) => {
    const [resumen, consultas] = await Promise.all([repoConsultas.resumen(), repoConsultas.listarRecientes(50)]);
    res.json({ ok: true, resumen, consultas });
  });

  return router;
}
