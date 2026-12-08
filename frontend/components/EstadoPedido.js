import { etiquetaEstado } from '@/lib/pedidos';

// Insignia del estado del pedido (RN08); el color acompaña al texto, nunca lo reemplaza.
export default function EstadoPedido({ estado }) {
  return <span className={`insignia estado-${String(estado).toLowerCase().replace(/_/g, '-')}`}>{etiquetaEstado(estado)}</span>;
}
