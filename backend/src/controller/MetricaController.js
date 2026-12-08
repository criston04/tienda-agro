import { Router } from 'express';
import { validarPeriodo } from '../dto/MetricaDTO.js';

// GET /api/metricas/resumen?desde=&hasta=   panel de métricas del administrador (RF14, HU015)
export function crearMetricaController({ metricaService, auth }) {
  const router = Router();
  router.use(auth.requerida, auth.requiereRol('ADMIN'));
  router.get('/resumen', async (req, res) => {
    res.json({ ok: true, ...await metricaService.resumen(validarPeriodo(req.query)) });
  });
  return router;
}
