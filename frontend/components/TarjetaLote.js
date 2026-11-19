import Link from 'next/link';
import { fechaCorta, soles } from '@/lib/formato';

export default function TarjetaLote({ lote, conSesion }) {
  const { fechaEntrega, cupoTotal, cupoDisponible, precioUnitario, producto } = lote;
  const admiteMinimo = cupoDisponible >= producto.cantidadMinimaPedido;
  return (
    <article className="tarjeta">
      <h3>Entrega el <time dateTime={fechaEntrega}>{fechaCorta(fechaEntrega)}</time></h3>
      <p>{soles(precioUnitario)} por {producto.unidadMedida} · Mínimo {producto.cantidadMinimaPedido}</p>
      <p><strong>{cupoDisponible}</strong> de {cupoTotal} cupos disponibles</p>
      <progress className="barra-cupos" aria-label="Cupos disponibles" value={cupoDisponible} max={cupoTotal} />
      {admiteMinimo ? (
        <Link className="boton principal" href={conSesion ? `/pedido/?lote=${lote.id}` : '/ingresar/'}>Reservar</Link>
      ) : <p className="ayuda">El cupo restante es menor que el mínimo de reserva.</p>}
    </article>
  );
}
