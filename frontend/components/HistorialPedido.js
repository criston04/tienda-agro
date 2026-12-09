import { fechaHora } from '@/lib/formato';
import { describirEvento } from '@/lib/pedidos';

// Trazabilidad del pedido: cambios de estado y reprogramaciones (RN08, HU009).
export default function HistorialPedido({ eventos, fechasLote }) {
  if (!eventos?.length) return null;
  return (
    <section className="tarjeta historial-pedido">
      <h2>Historial del pedido</h2>
      <ul>
        {eventos.map((evento, indice) => (
          <li key={indice}>
            {fechaHora(evento.fechaHora)} · {evento.usuario} · {describirEvento(evento, fechasLote)}
            {evento.observacion && <small className="ayuda"> · {evento.observacion}</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}
