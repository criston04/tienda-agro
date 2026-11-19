'use client';

import Link from 'next/link';
import { fechaCorta, soles } from '@/lib/formato';

const IMAGEN_GENERICA = '/img/productos/generica.svg';

export function ImagenProducto({ producto, prioritaria = false }) {
  function usarIlustracion(evento) {
    const imagen = evento.currentTarget;
    if (imagen.getAttribute('src') !== IMAGEN_GENERICA) imagen.src = IMAGEN_GENERICA;
  }

  return (
    <img
      className="imagen-producto" src={producto.imagenUrl || IMAGEN_GENERICA}
      alt="" width="800" height="600" loading={prioritaria ? 'eager' : 'lazy'}
      onError={usarIlustracion}
    />
  );
}

export function Disponibilidad({ datos }) {
  if (!datos) return null;
  const animal = datos.tipoControl === 'LOTE_ANIMAL';
  const texto = datos.disponible
    ? animal ? `Próximo lote: ${fechaCorta(datos.proximaEntrega)}` : 'Disponible'
    : animal ? 'Sin lotes con cupo para el mínimo' : 'Sin stock vendible';

  return <span className={`insignia ${datos.disponible ? 'ok' : 'aviso-suave'}`}>{texto}</span>;
}

export default function TarjetaProducto({ producto }) {
  return (
    <article className="tarjeta tarjeta-producto">
      <Link className="enlace-producto" href={`/producto/?id=${producto.id}`}>
        <ImagenProducto producto={producto} />
        <h2>{producto.nombre}</h2>
      </Link>
      <p><strong>{soles(producto.precioUnitario)}</strong> por {producto.unidadMedida}</p>
      <Disponibilidad datos={producto.disponibilidad} />
    </article>
  );
}
