import { validarRangoPeriodo } from '../dto/MetricaDTO.js';
import { centimos } from '../model/Pedido.js';

export const LOTES_EN_PANEL = 5;

// RF14, HU015: ventas del periodo, inventario crítico (las mismas alertas del inventario) y lotes más demandados.
export function crearMetricaService({ repos, inventarioService }) {
  return {
    async resumen({ desde, hasta }) {
      const periodo = await repos.metricas.periodo(desde, hasta);
      validarRangoPeriodo(periodo);
      const [porDia, { porVencer, bajoMinimo }, lotesMasDemandados] = await Promise.all([
        repos.metricas.ventasPorDia(periodo.desde, periodo.hasta),
        inventarioService.alertas(),
        repos.metricas.lotesMasDemandados(periodo.desde, LOTES_EN_PANEL),
      ]);
      // El importe se suma en céntimos para no arrastrar errores de coma flotante.
      const ventas = {
        pedidos: porDia.reduce((suma, dia) => suma + dia.pedidos, 0),
        importe: porDia.reduce((suma, dia) => suma + centimos(dia.importe), 0) / 100,
        porDia,
      };
      return { periodo, ventas, inventarioCritico: { bajoMinimo, porVencer }, lotesMasDemandados };
    },
  };
}
